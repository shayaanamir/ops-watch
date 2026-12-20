import {
  hasTeamRole,
  type CreateOnCallScheduleInput,
  type ListOnCallSchedulesQuery,
  type OnCallNowDto,
  type OnCallScheduleDto,
  type TeamSummary,
  type UpdateOnCallScheduleInput,
} from '@opswatch/shared';
import type { QueryFilter } from 'mongoose';
import { ConflictError, NotFoundError, ValidationError } from '../../errors/AppError';
import { diffFields, recordAudit, type AuditContext } from '../audit/audit.service';
import { TeamModel, type TeamDocument } from '../teams/team.model';
import { assertTeamRole, findTeamOrThrow, teamRoleOf } from '../teams/teams.access';
import { UserModel } from '../users/user.model';
import { loadUserSummaries, unknownUser } from '../users/userSummaries';
import {
  OnCallScheduleModel,
  type IOnCallSchedule,
  type OnCallScheduleDocument,
} from './onCallSchedule.model';
import { whoIsOnCall, type OnCallAt } from './rotation';

type Actor = Express.AuthenticatedUser;

/** Takes a full team or one loaded with just `name` and `slug`. */
const teamSummary = (t: { id?: unknown; name: string; slug: string }): TeamSummary => ({
  id: t.id as string,
  name: t.name,
  slug: t.slug,
});

export async function toScheduleDtos(schedules: OnCallScheduleDocument[]): Promise<OnCallScheduleDto[]> {
  const teams = await TeamModel.find(
    { _id: { $in: schedules.map((s) => s.team) } },
    { name: 1, slug: 1 },
  );
  const teamById = new Map(teams.map((t) => [t.id as string, teamSummary(t)]));
  const users = await loadUserSummaries(
    schedules.flatMap((s) => [
      ...s.rotation.users,
      ...s.overrides.map((o) => o.user),
      ...s.escalationPolicy.flatMap((p) => (p.targetUser ? [p.targetUser] : [])),
    ]),
  );
  const user = (id: unknown) => users.get(String(id)) ?? unknownUser(String(id));

  return schedules.map((s) => ({
    id: s.id as string,
    name: s.name,
    team: teamById.get(String(s.team)) ?? { id: String(s.team), name: 'Unknown team', slug: '' },
    timezone: s.timezone,
    rotation: {
      users: s.rotation.users.map(user),
      shiftLengthHours: s.rotation.shiftLengthHours,
      startsAt: s.rotation.startsAt.toISOString(),
    },
    overrides: s.overrides.map((o) => ({
      user: user(o.user),
      from: o.from.toISOString(),
      to: o.to.toISOString(),
    })),
    escalationPolicy: s.escalationPolicy.map((p) => ({
      delayMinutes: p.delayMinutes,
      targetType: p.targetType,
      targetUser: p.targetUser ? user(p.targetUser) : null,
    })),
    createdAt: s.createdAt.toISOString(),
    updatedAt: s.updatedAt.toISOString(),
  }));
}

export async function toScheduleDto(schedule: OnCallScheduleDocument): Promise<OnCallScheduleDto> {
  const [dto] = await toScheduleDtos([schedule]);
  return dto!;
}

/** Everyone signed in can see schedules: knowing who to call is the point. */
export async function listSchedules(query: ListOnCallSchedulesQuery): Promise<OnCallScheduleDto[]> {
  const filter: QueryFilter<IOnCallSchedule> = {};
  if (query.team) filter.team = query.team;
  const schedules = await OnCallScheduleModel.find(filter).sort({ name: 1 }).limit(500);
  return toScheduleDtos(schedules);
}

export async function getSchedule(id: string): Promise<OnCallScheduleDocument> {
  const schedule = await OnCallScheduleModel.findById(id);
  if (!schedule) throw new NotFoundError('On-call schedule not found');
  return schedule;
}

type PeopleInput = Partial<
  Pick<CreateOnCallScheduleInput, 'rotation' | 'overrides' | 'escalationPolicy'>
>;

/**
 * Everyone a schedule can page must be an active responder (or owner) of its team:
 * viewers can't act on incidents, so paging them would page nobody.
 */
async function assertPageable(team: TeamDocument, input: PeopleInput) {
  const groups: [string, string[]][] = [
    ['rotation.users', input.rotation?.users ?? []],
    ['overrides', (input.overrides ?? []).map((o) => o.user)],
    ['escalationPolicy', (input.escalationPolicy ?? []).flatMap((p) => p.targetUser ?? [])],
  ];
  const all = [...new Set(groups.flatMap(([, ids]) => ids))];
  if (all.length === 0) return;
  const active = new Set(
    (await UserModel.find({ _id: { $in: all }, isActive: true }, { _id: 1 })).map(
      (u) => u.id as string,
    ),
  );
  const details = groups.flatMap(([path, ids]) => {
    const bad = ids.some((id) => {
      const role = teamRoleOf(team, id);
      return !active.has(id) || !role || !hasTeamRole(role, 'responder');
    });
    return bad ? [{ path, message: `Must be active responders of ${team.name}` }] : [];
  });
  if (details.length > 0) {
    throw new ValidationError('Only active responders of the team can be on call', details);
  }
}

/** Store a step's target user only for "user" steps. */
function normalizePolicy(policy: CreateOnCallScheduleInput['escalationPolicy']) {
  return policy.map((p) => ({
    delayMinutes: p.delayMinutes,
    targetType: p.targetType,
    targetUser: p.targetType === 'user' ? p.targetUser : null,
  }));
}

function snapshot(s: OnCallScheduleDocument) {
  return {
    name: s.name,
    timezone: s.timezone,
    rotation: {
      users: s.rotation.users.map(String),
      shiftLengthHours: s.rotation.shiftLengthHours,
      startsAt: s.rotation.startsAt.toISOString(),
    },
    overrides: s.overrides.map((o) => ({
      user: String(o.user),
      from: o.from.toISOString(),
      to: o.to.toISOString(),
    })),
    escalationPolicy: s.escalationPolicy.map((p) => ({
      delayMinutes: p.delayMinutes,
      targetType: p.targetType,
      targetUser: p.targetUser ? String(p.targetUser) : null,
    })),
  };
}

const AUDITED_FIELDS = ['name', 'timezone', 'rotation', 'overrides', 'escalationPolicy'] as const;

/** Team owners (and admins) set up their team's one schedule. */
export async function createSchedule(
  input: CreateOnCallScheduleInput,
  actor: Actor,
  ctx: AuditContext,
): Promise<OnCallScheduleDocument> {
  const team = await findTeamOrThrow(input.team);
  assertTeamRole(team, actor, 'owner');
  if (await OnCallScheduleModel.exists({ team: team._id })) {
    throw new ConflictError(`${team.name} already has an on-call schedule`);
  }
  await assertPageable(team, input);
  const schedule = await OnCallScheduleModel.create({
    ...input,
    escalationPolicy: normalizePolicy(input.escalationPolicy),
  });
  await recordAudit(ctx, {
    action: 'oncall.created',
    entity: 'OnCallSchedule',
    entityId: schedule.id as string,
  });
  return schedule;
}

export async function updateSchedule(
  id: string,
  input: UpdateOnCallScheduleInput,
  actor: Actor,
  ctx: AuditContext,
): Promise<OnCallScheduleDocument> {
  const schedule = await getSchedule(id);
  const team = await findTeamOrThrow(String(schedule.team));
  assertTeamRole(team, actor, 'owner');
  await assertPageable(team, input);

  const before = snapshot(schedule);
  schedule.set({
    ...input,
    ...(input.escalationPolicy ? { escalationPolicy: normalizePolicy(input.escalationPolicy) } : {}),
  });
  await schedule.save();

  const diff = diffFields(before, snapshot(schedule), AUDITED_FIELDS);
  if (diff) {
    await recordAudit(ctx, { action: 'oncall.updated', entity: 'OnCallSchedule', entityId: id, diff });
  }
  return schedule;
}

export async function deleteSchedule(id: string, actor: Actor, ctx: AuditContext): Promise<void> {
  const schedule = await getSchedule(id);
  const team = await findTeamOrThrow(String(schedule.team));
  assertTeamRole(team, actor, 'owner');
  await schedule.deleteOne();
  await recordAudit(ctx, {
    action: 'oncall.deleted',
    entity: 'OnCallSchedule',
    entityId: id,
    diff: { name: { from: schedule.name, to: null } },
  });
}

function onCallAt(schedule: OnCallScheduleDocument, at: Date): OnCallAt | null {
  return whoIsOnCall(
    {
      users: schedule.rotation.users.map(String),
      shiftLengthHours: schedule.rotation.shiftLengthHours,
      startsAt: schedule.rotation.startsAt,
      overrides: schedule.overrides.map((o) => ({ user: String(o.user), from: o.from, to: o.to })),
    },
    at,
  );
}

/**
 * The user to page for a team right now, or null: no schedule, nobody on call, or the
 * person on call has since been deactivated.
 */
export async function findOnCallUserId(teamId: string, at = new Date()): Promise<string | null> {
  const schedule = await OnCallScheduleModel.findOne({ team: teamId });
  const onCall = schedule && onCallAt(schedule, at);
  if (!onCall) return null;
  return (await UserModel.exists({ _id: onCall.userId, isActive: true })) ? onCall.userId : null;
}

export async function currentOnCall(teamId: string, at = new Date()): Promise<OnCallNowDto> {
  const team = await findTeamOrThrow(teamId);
  const schedule = await OnCallScheduleModel.findOne({ team: team._id });
  const onCall = schedule && onCallAt(schedule, at);
  const users = await loadUserSummaries(onCall ? [onCall.userId] : []);
  return {
    team: teamSummary(team),
    scheduleId: schedule ? (schedule.id as string) : null,
    user: onCall ? (users.get(onCall.userId) ?? unknownUser(onCall.userId)) : null,
    override: onCall?.override ?? false,
    until: onCall ? onCall.until.toISOString() : null,
  };
}
