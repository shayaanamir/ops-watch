import type { IncidentDto, ServiceSummary, TeamSummary, TimelineEventDto } from '@opswatch/shared';
import { ServiceModel } from '../services/service.model';
import { TeamModel } from '../teams/team.model';
import { loadUserSummaries, unknownUser } from '../users/userSummaries';
import { incidentRef, type IncidentDocument } from './incident.model';
import type { TimelineEventDocument } from './timelineEvent.model';

const iso = (d: Date | null | undefined) => (d ? d.toISOString() : null);

/** Builds response objects for many incidents with one query per related collection. */
export async function toIncidentDtos(incidents: IncidentDocument[]): Promise<IncidentDto[]> {
  const teamIds = new Set(incidents.map((i) => String(i.team)));
  const serviceIds = new Set(incidents.flatMap((i) => i.services.map(String)));
  const userIds = incidents.flatMap((i) => [
    ...i.assignees,
    ...(i.commander ? [i.commander] : []),
    ...(i.createdBy ? [i.createdBy] : []),
  ]);

  const [teams, services, users] = await Promise.all([
    TeamModel.find({ _id: { $in: [...teamIds] } }, { name: 1, slug: 1 }),
    ServiceModel.find({ _id: { $in: [...serviceIds] } }, { name: 1, status: 1 }),
    loadUserSummaries(userIds),
  ]);
  const teamById = new Map<string, TeamSummary>(
    teams.map((t) => [t.id as string, { id: t.id as string, name: t.name, slug: t.slug }]),
  );
  const serviceById = new Map<string, ServiceSummary>(
    services.map((s) => [s.id as string, { id: s.id as string, name: s.name, status: s.status }]),
  );
  const user = (id: unknown) => users.get(String(id)) ?? unknownUser(String(id));

  return incidents.map((i) => ({
    id: i.id as string,
    number: i.number,
    ref: incidentRef(i.number),
    title: i.title,
    description: i.description ?? null,
    severity: i.severity,
    status: i.status,
    source: i.source,
    team: teamById.get(String(i.team)) ?? { id: String(i.team), name: 'Unknown team', slug: '' },
    // Services deleted since are dropped rather than shown as broken links.
    services: i.services.flatMap((s) => serviceById.get(String(s)) ?? []),
    commander: i.commander ? user(i.commander) : null,
    assignees: i.assignees.map(user),
    createdBy: i.createdBy ? user(i.createdBy) : null,
    escalationLevel: i.escalationLevel,
    triggeredAt: i.triggeredAt.toISOString(),
    acknowledgedAt: iso(i.acknowledgedAt),
    resolvedAt: iso(i.resolvedAt),
    createdAt: i.createdAt.toISOString(),
    updatedAt: i.updatedAt.toISOString(),
  }));
}

export async function toIncidentDto(incident: IncidentDocument): Promise<IncidentDto> {
  const [dto] = await toIncidentDtos([incident]);
  return dto!;
}

export async function toTimelineDtos(events: TimelineEventDocument[]): Promise<TimelineEventDto[]> {
  const users = await loadUserSummaries(events.flatMap((e) => (e.actor ? [e.actor] : [])));
  return events.map((e) => ({
    id: e.id as string,
    incident: String(e.incident),
    type: e.type,
    actor: e.actor ? (users.get(String(e.actor)) ?? unknownUser(String(e.actor))) : null,
    message: e.message,
    payload: e.payload ?? {},
    createdAt: e.createdAt.toISOString(),
  }));
}
