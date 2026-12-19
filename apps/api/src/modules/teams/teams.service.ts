import type {
  AddTeamMemberInput,
  CreateTeamInput,
  ListTeamsQuery,
  Paginated,
  TeamDto,
  TeamRole,
  UpdateTeamInput,
} from '@opswatch/shared';
import type { FilterQuery } from 'mongoose';
import { ConflictError, NotFoundError } from '../../errors/AppError';
import { escapeRegex } from '../../utils/escapeRegex';
import { pageMeta, skipFor } from '../../utils/pagination';
import { diffFields, recordAudit, type AuditContext } from '../audit/audit.service';
import { ServiceModel } from '../services/service.model';
import { UserModel } from '../users/user.model';
import { loadUserSummaries, unknownUser } from '../users/userSummaries';
import { TeamModel, type ITeam, type TeamDocument } from './team.model';
import { assertTeamRole, findTeamOrThrow, teamRoleOf } from './teams.access';

export async function toTeamDtos(teams: TeamDocument[]): Promise<TeamDto[]> {
  const users = await loadUserSummaries(teams.flatMap((t) => t.members.map((m) => m.user)));
  return teams.map((team) => ({
    id: team.id as string,
    name: team.name,
    slug: team.slug,
    description: team.description ?? null,
    members: team.members.map((m) => ({
      user: users.get(String(m.user)) ?? unknownUser(String(m.user)),
      role: m.role,
      addedAt: m.addedAt.toISOString(),
    })),
    createdAt: team.createdAt.toISOString(),
    updatedAt: team.updatedAt.toISOString(),
  }));
}

export async function toTeamDto(team: TeamDocument): Promise<TeamDto> {
  const [dto] = await toTeamDtos([team]);
  return dto!;
}

export async function listTeams(
  query: ListTeamsQuery,
  viewer: Express.AuthenticatedUser,
): Promise<Paginated<TeamDto>> {
  const filter: FilterQuery<ITeam> = {};
  if (query.mine) filter['members.user'] = viewer.id;
  if (query.q) {
    const pattern = new RegExp(escapeRegex(query.q), 'i');
    filter.$or = [{ name: pattern }, { slug: pattern }];
  }
  const [teams, total] = await Promise.all([
    TeamModel.find(filter).sort({ name: 1 }).skip(skipFor(query)).limit(query.limit),
    TeamModel.countDocuments(filter),
  ]);
  return { data: await toTeamDtos(teams), meta: pageMeta(query, total) };
}

/** Any signed-in user can create a team and becomes its first owner. */
export async function createTeam(
  input: CreateTeamInput,
  ctx: AuditContext & { actorId: string },
): Promise<TeamDocument> {
  const team = await TeamModel.create({
    ...input,
    members: [{ user: ctx.actorId, role: 'owner' }],
  });
  await recordAudit(ctx, { action: 'team.created', entity: 'Team', entityId: team.id as string });
  return team;
}

const AUDITED_FIELDS = ['name', 'slug', 'description'] as const;

export async function updateTeam(
  id: string,
  input: UpdateTeamInput,
  ctx: AuditContext,
): Promise<TeamDocument> {
  const team = await findTeamOrThrow(id);
  const before = { name: team.name, slug: team.slug, description: team.description ?? null };
  team.set(input);
  await team.save();
  const after = { name: team.name, slug: team.slug, description: team.description ?? null };
  const diff = diffFields(before, after, AUDITED_FIELDS);
  if (diff) await recordAudit(ctx, { action: 'team.updated', entity: 'Team', entityId: id, diff });
  return team;
}

export async function deleteTeam(id: string, ctx: AuditContext): Promise<void> {
  const team = await findTeamOrThrow(id);
  if (await ServiceModel.exists({ team: team._id })) {
    throw new ConflictError("Delete or move this team's services before deleting the team");
  }
  await team.deleteOne();
  await recordAudit(ctx, {
    action: 'team.deleted',
    entity: 'Team',
    entityId: id,
    diff: { name: { from: team.name, to: null } },
  });
}

function ownerCount(team: TeamDocument): number {
  return team.members.filter((m) => m.role === 'owner').length;
}

export async function addMember(
  teamId: string,
  input: AddTeamMemberInput,
  ctx: AuditContext,
): Promise<TeamDocument> {
  const team = await findTeamOrThrow(teamId);
  const user = await UserModel.findOne({ _id: input.user, isActive: true });
  if (!user) throw new NotFoundError('User not found or deactivated');
  if (teamRoleOf(team, input.user)) throw new ConflictError('User is already a member of this team');

  team.members.push({ user: user._id, role: input.role, addedAt: new Date() });
  await team.save();
  await recordAudit(ctx, {
    action: 'team.member_added',
    entity: 'Team',
    entityId: teamId,
    diff: { [`member:${input.user}`]: { from: null, to: input.role } },
  });
  return team;
}

export async function updateMemberRole(
  teamId: string,
  userId: string,
  role: TeamRole,
  ctx: AuditContext,
): Promise<TeamDocument> {
  const team = await findTeamOrThrow(teamId);
  const member = team.members.find((m) => m.user.equals(userId));
  if (!member) throw new NotFoundError('User is not a member of this team');
  if (member.role === role) return team;
  if (member.role === 'owner' && ownerCount(team) === 1) {
    throw new ConflictError('A team needs at least one owner; promote someone else first');
  }

  const previous = member.role;
  member.role = role;
  await team.save();
  await recordAudit(ctx, {
    action: 'team.member_role_changed',
    entity: 'Team',
    entityId: teamId,
    diff: { [`member:${userId}`]: { from: previous, to: role } },
  });
  return team;
}

/** Owners (and admins) can remove anyone; any member can remove themselves (leave). */
export async function removeMember(
  teamId: string,
  userId: string,
  actor: Express.AuthenticatedUser,
  ctx: AuditContext,
): Promise<TeamDocument> {
  const team = await findTeamOrThrow(teamId);
  if (actor.id !== userId) assertTeamRole(team, actor, 'owner');

  const member = team.members.find((m) => m.user.equals(userId));
  if (!member) throw new NotFoundError('User is not a member of this team');
  if (member.role === 'owner' && ownerCount(team) === 1) {
    throw new ConflictError('A team needs at least one owner; promote someone else first');
  }

  team.members = team.members.filter((m) => !m.user.equals(userId));
  await team.save();
  await recordAudit(ctx, {
    action: 'team.member_removed',
    entity: 'Team',
    entityId: teamId,
    diff: { [`member:${userId}`]: { from: member.role, to: null } },
  });
  return team;
}
