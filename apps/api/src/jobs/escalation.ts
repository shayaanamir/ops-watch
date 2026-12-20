import { REALTIME_EVENTS } from '@opswatch/shared';
import type { Types } from 'mongoose';
import { ConflictError, InvalidTransitionError } from '../errors/AppError';
import { incidentRef, IncidentModel, type IncidentDocument } from '../modules/incidents/incident.model';
import { toIncidentDto } from '../modules/incidents/incidents.dto';
import { addTimelineEvent } from '../modules/incidents/timeline.service';
import {
  OnCallScheduleModel,
  type IEscalationStep,
} from '../modules/oncall/onCallSchedule.model';
import { findOnCallUserId } from '../modules/oncall/oncall.service';
import { UserModel } from '../modules/users/user.model';
import { loadUserSummaries } from '../modules/users/userSummaries';
import { broadcast, emitToOrg, emitToUser } from '../realtime/emitter';
import { cancelJobs, scheduleJob } from './scheduler';

export const ESCALATION_JOB = 'escalate-incident';

/** `level` is the index of the policy step to run, i.e. the incident's escalationLevel then. */
export interface EscalationJobData {
  incidentId: string;
  level: number;
}

const MINUTE_MS = 60_000;

async function policyFor(teamId: Types.ObjectId | string): Promise<IEscalationStep[]> {
  const schedule = await OnCallScheduleModel.findOne({ team: teamId }, { escalationPolicy: 1 });
  return schedule?.escalationPolicy ?? [];
}

/** The user a step pages: its named user if still active, else whoever is on call. */
async function targetOf(step: IEscalationStep, teamId: string): Promise<string | null> {
  if (step.targetType === 'user') {
    if (!step.targetUser) return null;
    const active = await UserModel.exists({ _id: step.targetUser, isActive: true });
    return active ? String(step.targetUser) : null;
  }
  return findOnCallUserId(teamId);
}

/**
 * "Pages" a person, which in v1 means a timeline entry and a live notice in their browser
 * (no email or SMS yet). Records that nobody could be paged, too: that is worth knowing.
 */
async function page(
  incident: IncidentDocument,
  userId: string | null,
  message: (name: string) => string,
  nobody: string,
  level: number,
  actorId?: string,
): Promise<void> {
  const name = userId ? ((await loadUserSummaries([userId])).get(userId)?.name ?? 'Unknown user') : null;
  await addTimelineEvent({
    incident: incident._id,
    type: 'escalation',
    actorId,
    message: name ? message(name) : nobody,
    payload: { level, paged: userId },
  });
  if (!userId) return;
  await broadcast(REALTIME_EVENTS.escalationNotice, async () => {
    emitToUser(userId, REALTIME_EVENTS.escalationNotice, {
      incident: await toIncidentDto(incident),
      level,
    });
  });
}

async function scheduleStep(incidentId: string, level: number, delayMinutes: number, from: Date) {
  await scheduleJob(ESCALATION_JOB, new Date(from.getTime() + delayMinutes * MINUTE_MS), {
    incidentId,
    level,
  } satisfies EscalationJobData);
}

/**
 * When an incident opens: pages whoever is on call for its team, and schedules the first
 * escalation step. Does nothing for teams without an on-call schedule.
 */
export async function startEscalation(incident: IncidentDocument, now = new Date()): Promise<void> {
  const schedule = await OnCallScheduleModel.findOne({ team: incident.team });
  if (!schedule) return;
  const onCall = await findOnCallUserId(String(incident.team), now);
  await page(
    incident,
    onCall,
    (name) => `Paged ${name} (on call)`,
    'Nobody is on call to page',
    0,
  );
  const first = schedule.escalationPolicy[0];
  if (first) await scheduleStep(incident.id as string, 0, first.delayMinutes, now);
}

/** Acknowledging or resolving stops escalation; this removes the jobs still waiting. */
export async function cancelEscalation(incidentId: string): Promise<void> {
  await cancelJobs(ESCALATION_JOB, { incidentId });
}

/**
 * Runs one escalation step. Used by the Agenda job and by the Escalate button.
 *
 * The job only acts if the incident is still triggered and still at the level it was
 * scheduled for, so a job that outlived an acknowledgement (or a manual escalation)
 * does nothing. The level is raised with a conditional update, so the job and a person
 * pressing Escalate at the same moment can't both run the same step.
 */
export async function runEscalation(
  { incidentId, level }: EscalationJobData,
  {
    manual = false,
    actorId,
    now = new Date(),
  }: { manual?: boolean; actorId?: string; now?: Date } = {},
): Promise<'escalated' | 'skipped' | 'exhausted'> {
  const incident = await IncidentModel.findById(incidentId);
  if (!incident || incident.escalationLevel !== level) return 'skipped';
  if (manual ? incident.status === 'resolved' : incident.status !== 'triggered') return 'skipped';

  const policy = await policyFor(incident.team);
  const step = policy[level];
  if (!step) return 'exhausted';

  const raised = await IncidentModel.findOneAndUpdate(
    {
      _id: incident._id,
      escalationLevel: level,
      status: manual ? { $ne: 'resolved' } : 'triggered',
    },
    { $set: { escalationLevel: level + 1 } },
    { new: true },
  );
  if (!raised) return 'skipped';

  const target = await targetOf(step, String(raised.team));
  const how = step.targetType === 'user' ? '' : ' (on call)';
  await page(
    raised,
    target,
    (name) =>
      `${manual ? 'Manually escalated' : 'Not acknowledged; escalated'} to level ${level + 1}: paged ${name}${how}`,
    `Escalated to level ${level + 1}, but nobody was available to page`,
    level + 1,
    actorId,
  );
  await broadcast(REALTIME_EVENTS.incidentUpdated, async () => {
    emitToOrg(REALTIME_EVENTS.incidentUpdated, { incident: await toIncidentDto(raised) });
  });

  const next = policy[level + 1];
  if (next && raised.status === 'triggered') {
    await scheduleStep(incidentId, level + 1, next.delayMinutes, now);
  }
  return 'escalated';
}

/**
 * The Escalate button: runs the next step now instead of waiting. Works on any open
 * incident (an acknowledged one may still need more hands).
 */
export async function escalateNow(incident: IncidentDocument, actorId: string): Promise<void> {
  if (incident.status === 'resolved') {
    throw new InvalidTransitionError('A resolved incident cannot be escalated');
  }
  const policy = await policyFor(incident.team);
  if (policy.length === 0) {
    throw new ConflictError("This incident's team has no escalation policy");
  }
  if (incident.escalationLevel >= policy.length) {
    throw new ConflictError(`${incidentRef(incident.number)} has already reached the last escalation step`);
  }
  await cancelEscalation(incident.id as string);
  const result = await runEscalation(
    { incidentId: incident.id as string, level: incident.escalationLevel },
    { manual: true, actorId },
  );
  if (result !== 'escalated') {
    throw new ConflictError('Someone else just escalated this incident. Refresh and try again.');
  }
}
