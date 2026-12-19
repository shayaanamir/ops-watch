import { hasTeamRole, type TeamRole } from '@opswatch/shared';
import { ForbiddenError, NotFoundError } from '../../errors/AppError';
import { TeamModel, type TeamDocument } from './team.model';

export async function findTeamOrThrow(id: string): Promise<TeamDocument> {
  const team = await TeamModel.findById(id);
  if (!team) throw new NotFoundError('Team not found');
  return team;
}

export function teamRoleOf(team: TeamDocument, userId: string): TeamRole | null {
  return team.members.find((m) => m.user.equals(userId))?.role ?? null;
}

/** Admins may do anything; everyone else needs at least `minRole` in this team. */
export function assertTeamRole(
  team: TeamDocument,
  user: Express.AuthenticatedUser,
  minRole: TeamRole,
): void {
  if (user.globalRole === 'admin') return;
  const role = teamRoleOf(team, user.id);
  if (!role || !hasTeamRole(role, minRole)) {
    throw new ForbiddenError(`Only team ${minRole}s can do this`);
  }
}
