import { createHash, randomBytes, randomUUID } from 'node:crypto';
import type { GlobalRole } from '@opswatch/shared';
import type { CookieOptions } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../../config/env';
import { UnauthorizedError } from '../../errors/AppError';

export const REFRESH_COOKIE = 'ow_refresh';
export const JWT_ISSUER = 'opswatch';
export const JWT_AUDIENCE = 'opswatch-api';

const DAY_MS = 24 * 60 * 60 * 1000;

export function signAccessToken(user: { id: string; globalRole: GlobalRole }): string {
  return jwt.sign({ role: user.globalRole }, env.JWT_ACCESS_SECRET, {
    subject: user.id,
    expiresIn: env.ACCESS_TOKEN_TTL as jwt.SignOptions['expiresIn'],
    issuer: JWT_ISSUER,
    audience: JWT_AUDIENCE,
    algorithm: 'HS256',
  });
}

/** Throws jsonwebtoken's errors (mapped to 401 by the error handler) on a bad or expired token. */
export function verifyAccessToken(token: string): { userId: string; expiresAt: Date } {
  const payload = jwt.verify(token, env.JWT_ACCESS_SECRET, {
    algorithms: ['HS256'],
    issuer: JWT_ISSUER,
    audience: JWT_AUDIENCE,
  });
  if (typeof payload === 'string' || !payload.sub || typeof payload.exp !== 'number') {
    throw new UnauthorizedError('Invalid access token');
  }
  return { userId: payload.sub, expiresAt: new Date(payload.exp * 1000) };
}

export function generateRefreshToken(): string {
  return randomBytes(32).toString('base64url');
}

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function newTokenFamily(): string {
  return randomUUID();
}

export function refreshTokenExpiry(from = Date.now()): Date {
  return new Date(from + env.REFRESH_TOKEN_TTL_DAYS * DAY_MS);
}

/**
 * The refresh cookie is only readable by the server, only sent to the auth routes, and
 * never sent on requests started by other sites.
 */
export function refreshCookieOptions(): CookieOptions {
  return {
    httpOnly: true,
    secure: env.NODE_ENV === 'production',
    sameSite: 'strict',
    path: '/api/v1/auth',
    maxAge: env.REFRESH_TOKEN_TTL_DAYS * DAY_MS,
  };
}

/** Options for clearing the cookie: same scope, no lifetime. */
export function clearRefreshCookieOptions(): CookieOptions {
  const { maxAge: _maxAge, ...rest } = refreshCookieOptions();
  return rest;
}
