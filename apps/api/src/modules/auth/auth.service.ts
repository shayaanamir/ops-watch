import type { LoginInput, RegisterInput } from '@opswatch/shared';
import type { Types } from 'mongoose';
import { logger } from '../../config/logger';
import { UnauthorizedError } from '../../errors/AppError';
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

/** Self-service sign-up. New accounts are always plain members. */
export async function register(input: RegisterInput, client: ClientInfo): Promise<Session> {
  const user = await UserModel.create({
    name: input.name,
    email: input.email,
    passwordHash: await hashPassword(input.password),
    globalRole: 'member',
  });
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

export async function logout(token: string | undefined): Promise<void> {
  if (!token) return;
  await RefreshTokenModel.updateOne(
    { tokenHash: hashToken(token), revokedAt: null },
    { revokedAt: new Date() },
  );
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
