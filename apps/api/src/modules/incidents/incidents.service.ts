import {
  canTransition,
  INCIDENT_STATUSES,
  REALTIME_EVENTS,
  SEVERITIES,
  type CreateIncidentInput,
  type IncidentDto,
  type IncidentSource,
  type IncidentStatus,
  type IncidentSummaryDto,
  type ListIncidentsQuery,
  type Paginated,
  type UpdateIncidentInput,
} from '@opswatch/shared';
import { Types, type QueryFilter, type SortOrder } from 'mongoose';
import {
  ConflictError,
  InvalidTransitionError,
  NotFoundError,
  ValidationError,
} from '../../errors/AppError';
import { cancelEscalation, escalateNow, startEscalation } from '../../jobs/escalation';
import { broadcast, emitToOrg } from '../../realtime/emitter';
import { escapeRegex } from '../../utils/escapeRegex';
import { pageMeta, skipFor } from '../../utils/pagination';
import { ServiceModel } from '../services/service.model';
import type { TeamDocument } from '../teams/team.model';
import { assertTeamRole, findTeamOrThrow, teamRoleOf } from '../teams/teams.access';
import { UserModel } from '../users/user.model';
import { loadUserSummaries } from '../users/userSummaries';
import { nextSequence } from './counter.model';
import { IncidentModel, type IIncident, type IncidentDocument } from './incident.model';
import { toIncidentDto, toIncidentDtos } from './incidents.dto';
import { addTimelineEvent, type TimelineEntry } from './timeline.service';

type Actor = Express.AuthenticatedUser;

/** Tells every signed-in browser about a new or changed incident, so lists stay current. */
async function announce(
  incident: IncidentDocument,
  event: typeof REALTIME_EVENTS.incidentCreated | typeof REALTIME_EVENTS.incidentUpdated,
): Promise<void> {
  await broadcast(event, async () => {
    emitToOrg(event, { incident: await toIncidentDto(incident) });
  });
}

export async function getIncident(id: string): Promise<IncidentDocument> {
  const incident = await IncidentModel.findById(id);
  if (!incident) throw new NotFoundError('Incident not found');
  return incident;
}

/**
 * Loads an incident for a change: anyone may declare one, but working on it needs a
 * responder (or owner) of its team, or an admin.
 */
export async function getIncidentForChange(
  id: string,
  actor: Actor,
): Promise<{ incident: IncidentDocument; team: TeamDocument }> {
  const incident = await getIncident(id);
  const team = await findTeamOrThrow(String(incident.team));
  assertTeamRole(team, actor, 'responder');
  return { incident, team };
}

/** Commander and assignees must be active members of the incident's team. */
async function assertAssignable(team: TeamDocument, userIds: string[], path: string) {
  const unique = [...new Set(userIds)];
  if (unique.length === 0) return;
  const message = 'Must be active members of the team';
  if (unique.some((id) => !teamRoleOf(team, id))) {
    throw new ValidationError(`Assignees and the commander must belong to ${team.name}`, [
      { path, message },
    ]);
  }
  const active = await UserModel.countDocuments({ _id: { $in: unique }, isActive: true });
  if (active !== unique.length) {
    throw new ValidationError('Assignees and the commander must be active users', [
      { path, message },
    ]);
  }
}

async function assertServicesExist(serviceIds: string[]) {
  const unique = [...new Set(serviceIds)];
  if (unique.length === 0) return;
  const found = await ServiceModel.countDocuments({ _id: { $in: unique } });
  if (found !== unique.length) {
    throw new ValidationError('Some affected services do not exist', [
      { path: 'services', message: 'Unknown service' },
    ]);
  }
}

export interface CreateIncidentOptions {
  source?: IncidentSource;
  /** A second timeline entry saying where the incident came from, e.g. which alert. */
  origin?: Omit<TimelineEntry, 'incident'>;
}

/** Any signed-in user may declare an incident; `actor` is null when an alert raises it. */
export async function createIncident(
  input: CreateIncidentInput,
  actor: Actor | null,
  options: CreateIncidentOptions = {},
): Promise<IncidentDocument> {
  const team = await findTeamOrThrow(input.team);
  await assertAssignable(
    team,
    [...input.assignees, ...(input.commander ? [input.commander] : [])],
    'assignees',
  );
  await assertServicesExist(input.services);

  const incident = await IncidentModel.create({
    ...input,
    number: await nextSequence('incident'),
    status: 'triggered',
    source: options.source ?? 'manual',
    createdBy: actor?.id ?? null,
    triggeredAt: new Date(),
  });
  await addTimelineEvent({
    incident: incident._id,
    type: 'created',
    actorId: actor?.id,
    message: `Declared ${incident.severity}: ${incident.title}`,
    payload: { severity: incident.severity, source: incident.source },
  });
  if (options.origin) {
    await addTimelineEvent({ incident: incident._id, ...options.origin });
  }
  await announce(incident, REALTIME_EVENTS.incidentCreated);
  // Pages whoever is on call, and starts the clock on escalation.
  await startEscalation(incident);
  return incident;
}

/** Any open incident's team responders (or an admin) can escalate it ahead of schedule. */
export async function escalateIncident(id: string, actor: Actor): Promise<IncidentDocument> {
  const { incident } = await getIncidentForChange(id, actor);
  await escalateNow(incident, actor.id);
  return getIncident(id);
}

const ids = (list: readonly unknown[]) => list.map(String).sort();
const sameIds = (a: readonly unknown[], b: readonly unknown[]) =>
  JSON.stringify(ids(a)) === JSON.stringify(ids(b));

export async function updateIncident(
  id: string,
  input: UpdateIncidentInput,
  actor: Actor,
): Promise<IncidentDocument> {
  const { incident, team } = await getIncidentForChange(id, actor);
  if (incident.status === 'resolved') {
    throw new InvalidTransitionError('A resolved incident cannot be edited');
  }

  const people = [...(input.assignees ?? []), ...(input.commander ? [input.commander] : [])];
  await assertAssignable(team, people, input.assignees ? 'assignees' : 'commander');
  if (input.services) await assertServicesExist(input.services);

  const before = {
    title: incident.title,
    description: incident.description ?? null,
    severity: incident.severity,
    commander: incident.commander ? String(incident.commander) : null,
    assignees: incident.assignees.map(String),
    services: incident.services.map(String),
  };
  incident.set(input);
  await incident.save();

  const names = await loadUserSummaries([
    ...incident.assignees,
    ...(incident.commander ? [incident.commander] : []),
  ]);
  const nameOf = (userId: unknown) => names.get(String(userId))?.name ?? 'Unknown user';

  if (incident.severity !== before.severity) {
    await addTimelineEvent({
      incident: incident._id,
      type: 'severity_change',
      actorId: actor.id,
      message: `Severity changed from ${before.severity} to ${incident.severity}`,
      payload: { from: before.severity, to: incident.severity },
    });
  }
  const commander = incident.commander ? String(incident.commander) : null;
  if (commander !== before.commander) {
    await addTimelineEvent({
      incident: incident._id,
      type: 'assignment',
      actorId: actor.id,
      message: commander ? `${nameOf(commander)} is now incident commander` : 'Commander cleared',
      payload: { field: 'commander', from: before.commander, to: commander },
    });
  }
  if (!sameIds(incident.assignees, before.assignees)) {
    const list = incident.assignees.map(nameOf).join(', ');
    await addTimelineEvent({
      incident: incident._id,
      type: 'assignment',
      actorId: actor.id,
      message: list ? `Assigned to ${list}` : 'All assignees removed',
      payload: { field: 'assignees', from: before.assignees, to: incident.assignees.map(String) },
    });
  }
  const changed = [
    incident.title !== before.title && 'title',
    (incident.description ?? null) !== before.description && 'description',
    !sameIds(incident.services, before.services) && 'affected services',
  ].filter((f): f is string => Boolean(f));
  if (changed.length > 0) {
    await addTimelineEvent({
      incident: incident._id,
      type: 'updated',
      actorId: actor.id,
      message: `Updated ${changed.join(', ')}`,
      payload: { fields: changed },
    });
  }
  await announce(incident, REALTIME_EVENTS.incidentUpdated);
  return incident;
}

function transitionError(from: IncidentStatus, to: IncidentStatus): InvalidTransitionError {
  if (from === to) return new InvalidTransitionError(`The incident is already ${to}`);
  if (from === 'resolved') return new InvalidTransitionError('A resolved incident cannot be reopened');
  return new InvalidTransitionError(`Can't move an incident from ${from} back to ${to}`);
}

export async function changeStatus(
  id: string,
  to: IncidentStatus,
  note: string | undefined,
  actor: Actor,
): Promise<IncidentDocument> {
  const { incident } = await getIncidentForChange(id, actor);
  const from = incident.status;
  if (!canTransition(from, to)) throw transitionError(from, to);

  const now = new Date();
  const set: Partial<IIncident> = { status: to };
  if (!incident.acknowledgedAt) set.acknowledgedAt = now;
  if (to === 'resolved') set.resolvedAt = now;

  // Conditional on the status we checked, so two people changing it at once can't both win.
  const updated = await IncidentModel.findOneAndUpdate(
    { _id: incident._id, status: from },
    { $set: set },
    { new: true },
  );
  if (!updated) {
    throw new ConflictError('Someone else just changed this incident. Refresh and try again.');
  }

  await addTimelineEvent({
    incident: updated._id,
    type: 'status_change',
    actorId: actor.id,
    message: `Status changed from ${from} to ${to}${note ? `: ${note}` : ''}`,
    payload: { from, to, ...(note ? { note } : {}) },
  });
  // Someone has it now: stop paging. (A job that slips through checks the status itself.)
  if (from === 'triggered') await cancelEscalation(updated.id as string);
  await announce(updated, REALTIME_EVENTS.incidentUpdated);
  return updated;
}

export async function acknowledge(id: string, note: string | undefined, actor: Actor) {
  const incident = await getIncident(id);
  if (incident.status !== 'triggered') {
    throw new InvalidTransitionError('This incident has already been acknowledged');
  }
  return changeStatus(id, 'acknowledged', note, actor);
}

export async function resolve(id: string, note: string | undefined, actor: Actor) {
  return changeStatus(id, 'resolved', note, actor);
}

const SORTS: Record<string, Record<string, SortOrder>> = {
  createdAt: { createdAt: 1, _id: 1 },
  '-createdAt': { createdAt: -1, _id: -1 },
  number: { number: 1 },
  '-number': { number: -1 },
  // SEV1 sorts before SEV4, so ascending means most severe first.
  severity: { severity: 1, createdAt: -1 },
  '-severity': { severity: -1, createdAt: -1 },
};

export async function listIncidents(query: ListIncidentsQuery): Promise<Paginated<IncidentDto>> {
  const filter: QueryFilter<IIncident> = {};
  if (query.status) filter.status = { $in: query.status };
  if (query.severity) filter.severity = { $in: query.severity };
  if (query.team) filter.team = query.team;
  if (query.service) filter.services = query.service;
  if (query.q) {
    const byTitle = { title: new RegExp(escapeRegex(query.q), 'i') };
    const ref = /^(?:inc-)?(\d+)$/i.exec(query.q);
    filter.$or = ref ? [byTitle, { number: Number(ref[1]) }] : [byTitle];
  }

  const [incidents, total] = await Promise.all([
    IncidentModel.find(filter)
      .sort(SORTS[query.sort] ?? SORTS['-createdAt'])
      .skip(skipFor(query))
      .limit(query.limit),
    IncidentModel.countDocuments(filter),
  ]);
  return { data: await toIncidentDtos(incidents), meta: pageMeta(query, total) };
}

/** Open (unresolved) incident counts by severity and status, optionally for one team. */
export async function summarizeOpenIncidents(team?: string): Promise<IncidentSummaryDto> {
  const match: QueryFilter<IIncident> = { status: { $ne: 'resolved' } };
  if (team) match.team = new Types.ObjectId(team);

  const groups = await IncidentModel.aggregate<{
    _id: { severity: IIncident['severity']; status: IIncident['status'] };
    count: number;
  }>([
    { $match: match },
    { $group: { _id: { severity: '$severity', status: '$status' }, count: { $sum: 1 } } },
  ]);

  const summary: IncidentSummaryDto = {
    open: 0,
    bySeverity: Object.fromEntries(SEVERITIES.map((s) => [s, 0])) as IncidentSummaryDto['bySeverity'],
    byStatus: Object.fromEntries(
      INCIDENT_STATUSES.filter((s) => s !== 'resolved').map((s) => [s, 0]),
    ) as IncidentSummaryDto['byStatus'],
  };
  for (const { _id, count } of groups) {
    summary.open += count;
    summary.bySeverity[_id.severity] += count;
    if (_id.status !== 'resolved') summary.byStatus[_id.status] += count;
  }
  return summary;
}
