import type { NextFunction, Request, Response } from 'express';
import { rateLimit } from 'express-rate-limit';
import { env } from '../config/env';
import { RateLimitError } from '../errors/AppError';

const common = {
  standardHeaders: 'draft-7' as const,
  legacyHeaders: false,
  // Tests exercise the API far faster than a person could; limits are not under test there.
  skip: () => env.NODE_ENV === 'test',
  handler: (_req: Request, _res: Response, next: NextFunction) => next(new RateLimitError()),
};

/** Applies to every /api/v1 route. */
export const apiLimiter = rateLimit({ ...common, windowMs: 60_000, limit: 300 });

/**
 * Alert webhooks, per sending IP. Generous enough for an alert storm from one
 * Alertmanager, low enough to blunt someone hammering the unauthenticated endpoint.
 */
export const webhookLimiter = rateLimit({ ...common, windowMs: 60_000, limit: 120 });

/** Stricter limit for login, registration and token refresh, to slow password guessing. */
export const authLimiter = rateLimit({ ...common, windowMs: 15 * 60_000, limit: 20 });
