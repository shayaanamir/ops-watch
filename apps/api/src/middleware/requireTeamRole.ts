import type { TeamRole } from '@opswatch/shared';
import type { RequestHandler } from 'express';
import { assertTeamRole, findTeamOrThrow } from '../modules/teams/teams.access';
import { currentUser } from './authenticate';

/**
 * For /teams/:id routes: 404 if the team does not exist, 403 unless the caller has at least
 * `minRole` in it (admins always pass). Use after `authenticate` and `validate`.
 */
export function requireTeamRole(minRole: TeamRole, param = 'id'): RequestHandler {
  return async (req, _res, next) => {
    const team = await findTeamOrThrow(String(req.params[param]));
    assertTeamRole(team, currentUser(req), minRole);
    next();
  };
}
