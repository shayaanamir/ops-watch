import type { LoginInput, RegisterInput } from '@opswatch/shared';
import type { Types } from 'mongoose';
import { env } from '../../config/env';
import { logger } from '../../config/logger';
import { ConflictError, ForbiddenError, UnauthorizedError } from '../../errors/AppError';
import { recordAudit } from '../audit/audit.service';
import { UserModel, type UserDocument } from '../users/user.model';
import { hashPassword, verifyPassword } from './password';
import { RefreshTokenModel } from './refreshToken.model';
import {
  generateRefreshToken,
  hashToken,
  newTokenFamily,
  refreshTokenExpiry,
  signAccessToken,
} from './tokens';

export interface ClientInfo {
  userAgent?: string;
  ip?: string;
}

export interface Session {
  accessToken: string;
  refreshToken: string;
  user: UserDocument;
}

const INVALID_CREDENTIALS = 'Invalid email or password';
const NO_SESSION = 'No active session, please log in';
const REGISTRATION_FAILED =
  'Could not create an account with these details. If you already have one, log in instead.';

async function issueSession(
  user: UserDocument,
  client: ClientInfo,
  family = newTokenFamily(),
): Promise<Session> {
  const refreshToken = generateRefreshToken();
  await RefreshTokenModel.create({
    user: user._id,
    tokenHash: hashToken(refreshToken),
    family,
    expiresAt: refreshTokenExpiry(),
    ...client,
  });
  return {
    accessToken: signAccessToken({ id: user.id as string, globalRole: user.globalRole }),
    refreshToken,
    user,
  };
}

/** Whether REGISTRATION_MODE lets this address sign itself up. */
export function registrationAllowed(email: string): boolean {
  if (env.REGISTRATION_MODE === 'open') return true;
  if (env.REGISTRATION_MODE === 'closed') return false;
  const domain = email.slice(email.lastIndexOf('@') + 1).toLowerCase();
  return env.REGISTRATION_DOMAINS.includes(domain);
}

function isDuplicateKey(err: unknown): boolean {
  return typeof err === 'object' && err !== null && (err as { code?: unknown }).code === 11000;
}

/** Self-service sign-up, as REGISTRATION_MODE allows. New accounts are always plain members. */
export async function register(input: RegisterInput, client: ClientInfo): Promise<Session> {
  if (!registrationAllowed(input.email)) {
    throw new ForbiddenError(
      env.REGISTRATION_MODE === 'closed'
        ? 'Sign-up is disabled; ask an administrator for an account'
        : 'Sign-up is limited to approved email domains',
    );
  }
  let user: UserDocument;
  try {
    user = await UserModel.create({
      name: input.name,
      email: input.email,
      passwordHash: await hashPassword(input.password),
      globalRole: 'member',
    });
  } catch (err) {
    // Not "this email exists": the message gives nothing to confirm an address with.
    if (isDuplicateKey(err)) throw new ConflictError(REGISTRATION_FAILED);
    throw err;
  }
  await recordAudit(
    { actorId: user.id as string, ip: client.ip },
    { action: 'user.registered', entity: 'User', entityId: user.id as string },
  );
  return issueSession(user, client);
}

/** The same error for unknown email, wrong password and deactivated account. */
export async function login(input: LoginInput, client: ClientInfo): Promise<Session> {
  const user = await UserModel.findOne({ email: input.email }).select('+passwordHash');
  const passwordOk = await verifyPassword(input.password, user?.passwordHash);
  if (!user || !passwordOk || !user.isActive) throw new UnauthorizedError(INVALID_CREDENTIALS);

  user.lastLoginAt = new Date();
  await user.save();
  return issueSession(user, client);
}

/**
 * Exchanges a refresh token for a new access token and a new refresh token (rotation).
 * A token that was already rotated is treated as stolen: its whole family is revoked.
 */
export async function refresh(token: string | undefined, client: ClientInfo): Promise<Session> {
  if (!token) throw new UnauthorizedError(NO_SESSION);

  const stored = await RefreshTokenModel.findOne({ tokenHash: hashToken(token) });
  if (!stored) throw new UnauthorizedError(NO_SESSION);

  if (stored.revokedAt) {
    await revokeFamily(stored.family);
    logger.warn(
      { userId: String(stored.user), family: stored.family },
      'Refresh token reused; session family revoked',
    );
    throw new UnauthorizedError(NO_SESSION);
  }
  if (stored.expiresAt <= new Date()) throw new UnauthorizedError(NO_SESSION);

  const user = await UserModel.findById(stored.user);
  if (!user || !user.isActive) {
    await revokeFamily(stored.family);
    throw new UnauthorizedError(NO_SESSION);
  }

  // Mark the old token used. The `revokedAt: null` condition makes this atomic: if two
  // requests race with the same token, only one wins; the other is refused without
  // revoking the family, since it is a race rather than theft.
  const nextToken = generateRefreshToken();
  const rotated = await RefreshTokenModel.findOneAndUpdate(
    { _id: stored._id, revokedAt: null },
    { revokedAt: new Date(), replacedBy: hashToken(nextToken) },
  );
  if (!rotated) throw new UnauthorizedError(NO_SESSION);

  await RefreshTokenModel.create({
    user: user._id,
    tokenHash: hashToken(nextToken),
    family: stored.family,
    expiresAt: refreshTokenExpiry(),
    ...client,
  });
  return {
    accessToken: signAccessToken({ id: user.id as string, globalRole: user.globalRole }),
    refreshToken: nextToken,
    user,
  };
}

/**
 * Ends the session the refresh token belongs to, and returns its user so their live
 * connections can be closed too. Returns null for a missing or unknown token.
 */
export async function logout(token: string | undefined): Promise<string | null> {
  if (!token) return null;
  const stored = await RefreshTokenModel.findOneAndUpdate(
    { tokenHash: hashToken(token), revokedAt: null },
    { revokedAt: new Date() },
  );
  return stored ? String(stored.user) : null;
}

async function revokeFamily(family: string): Promise<void> {
  await RefreshTokenModel.updateMany({ family, revokedAt: null }, { revokedAt: new Date() });
}

/** Ends every session a user has, e.g. when an admin deactivates them. */
export async function revokeAllSessions(userId: string | Types.ObjectId): Promise<void> {
  await RefreshTokenModel.updateMany(
    { user: userId, revokedAt: null },
    { revokedAt: new Date() },
  );
}
