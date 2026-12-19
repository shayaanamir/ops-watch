import type { Request, RequestHandler } from 'express';
import { UnauthorizedError } from '../errors/AppError';
import { verifyAccessToken } from '../modules/auth/tokens';
import { UserModel } from '../modules/users/user.model';

/**
 * Requires `Authorization: Bearer <access token>` and sets req.user.
 * The user is re-read on every request so a deactivated account loses access at once,
 * rather than when its access token expires.
 */
export const authenticate: RequestHandler = async (req, _res, next) => {
  const [scheme, token] = req.get('authorization')?.split(' ') ?? [];
  if (scheme !== 'Bearer' || !token) throw new UnauthorizedError();

  const { userId } = verifyAccessToken(token);
  const user = await UserModel.findById(userId);
  if (!user || !user.isActive) throw new UnauthorizedError('Account is not active');

  req.user = {
    id: user.id as string,
    name: user.name,
    email: user.email,
    globalRole: user.globalRole,
  };
  next();
};

/** req.user on a route behind `authenticate`. */
export function currentUser(req: Request): Express.AuthenticatedUser {
  if (!req.user) throw new UnauthorizedError();
  return req.user;
}
