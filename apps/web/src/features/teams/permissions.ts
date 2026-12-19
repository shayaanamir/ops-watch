import { hasTeamRole, type AuthUser, type TeamDto, type TeamRole } from '@opswatch/shared';

export function teamRoleOf(team: TeamDto, userId: string | undefined): TeamRole | null {
  if (!userId) return null;
  return team.members.find((m) => m.user.id === userId)?.role ?? null;
}

/**
 * Mirrors the API's rule: admins can do anything, others need at least `minRole` in the team.
 * Only decides what the UI offers; the API enforces it regardless.
 */
export function canInTeam(team: TeamDto, user: AuthUser | null, minRole: TeamRole): boolean {
  if (!user) return false;
  if (user.globalRole === 'admin') return true;
  const role = teamRoleOf(team, user.id);
  return role !== null && hasTeamRole(role, minRole);
}
