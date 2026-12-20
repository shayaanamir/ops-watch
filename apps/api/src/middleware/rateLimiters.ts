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

/**
 * Stricter limit for login and registration, per client IP, to slow password guessing.
 * Token refresh is not behind it (see auth.routes.ts). The IP is only the real client's
 * when TRUST_PROXY matches the number of proxies in front of the API.
 */
export const authLimiter = rateLimit({ ...common, windowMs: 15 * 60_000, limit: 20 });

/** The email a login attempt is for, normalised as the login schema does, or undefined. */
export function loginEmailKey(req: Request): string | undefined {
  const email: unknown = (req.body as { email?: unknown } | undefined)?.email;
  return typeof email === 'string' && email.trim() ? email.trim().toLowerCase() : undefined;
}

/**
 * Failed logins per account, whatever IP they come from, so guessing one password from
 * many addresses is slowed too. Only failures count. The trade-off: someone can lock an
 * account's logins for the window by failing on purpose; the owner's existing sessions
 * keep working.
 */
export function createLoginEmailLimiter(options: { skip?: () => boolean } = {}) {
  return rateLimit({
    ...common,
    ...options,
    windowMs: 15 * 60_000,
    limit: 10,
    skipSuccessfulRequests: true,
    keyGenerator: (req) => `login:${loginEmailKey(req) ?? ''}`,
  });
}

export const loginEmailLimiter = createLoginEmailLimiter();
