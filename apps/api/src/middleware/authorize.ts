import type { GlobalRole } from '@opswatch/shared';
import type { RequestHandler } from 'express';
import { ForbiddenError } from '../errors/AppError';
import { currentUser } from './authenticate';

/** Allows only users whose global role is one of `roles`. Use after `authenticate`. */
export function authorize(...roles: GlobalRole[]): RequestHandler {
  return (req, _res, next) => {
    if (!roles.includes(currentUser(req).globalRole)) throw new ForbiddenError();
    next();
  };
}
