import type {
  AuthUser,
  CreateUserInput,
  ListUsersQuery,
  Paginated,
  UpdateUserInput,
} from '@opswatch/shared';
import type { QueryFilter } from 'mongoose';
import { ConflictError, NotFoundError } from '../../errors/AppError';
import { disconnectUser } from '../../realtime/emitter';
import { escapeRegex } from '../../utils/escapeRegex';
import { pageMeta, skipFor } from '../../utils/pagination';
import { diffFields, recordAudit, type AuditContext } from '../audit/audit.service';
import { revokeAllSessions } from '../auth/auth.service';
import { hashPassword } from '../auth/password';
import { toAuthUser, UserModel, type IUser, type UserDocument } from './user.model';

/** Any signed-in user can list users (to add team members); only admins see deactivated ones. */
export async function listUsers(
  query: ListUsersQuery,
  viewer: Express.AuthenticatedUser,
): Promise<Paginated<AuthUser>> {
  const filter: QueryFilter<IUser> = {};
  if (!(query.includeInactive && viewer.globalRole === 'admin')) filter.isActive = true;
  if (query.q) {
    const pattern = new RegExp(escapeRegex(query.q), 'i');
    filter.$or = [{ name: pattern }, { email: pattern }];
  }

  const [users, total] = await Promise.all([
    UserModel.find(filter).sort({ name: 1 }).skip(skipFor(query)).limit(query.limit),
    UserModel.countDocuments(filter),
  ]);
  return { data: users.map(toAuthUser), meta: pageMeta(query, total) };
}

export async function getUser(id: string): Promise<UserDocument> {
  const user = await UserModel.findById(id);
  if (!user) throw new NotFoundError('User not found');
  return user;
}

export async function createUser(input: CreateUserInput, ctx: AuditContext): Promise<UserDocument> {
  const user = await UserModel.create({
    name: input.name,
    email: input.email,
    passwordHash: await hashPassword(input.password),
    globalRole: input.globalRole,
  });
  await recordAudit(ctx, {
    action: 'user.created',
    entity: 'User',
    entityId: user.id as string,
    diff: { globalRole: { from: null, to: user.globalRole } },
  });
  return user;
}

const AUDITED_FIELDS = ['name', 'globalRole', 'isActive'] as const;

export async function updateUser(
  id: string,
  input: UpdateUserInput,
  ctx: AuditContext,
): Promise<UserDocument> {
  const user = await getUser(id);

  // An admin locking themselves out would leave nobody able to undo it.
  if (ctx.actorId === id) {
    if (input.isActive === false) throw new ConflictError("You can't deactivate your own account");
    if (input.globalRole && input.globalRole !== user.globalRole) {
      throw new ConflictError("You can't change your own role");
    }
  }

  const before = { name: user.name, globalRole: user.globalRole, isActive: user.isActive };
  user.set(input);
  await user.save();

  if (before.isActive && !user.isActive) {
    await revokeAllSessions(user._id);
    disconnectUser(id);
  }

  const after = { name: user.name, globalRole: user.globalRole, isActive: user.isActive };
  const diff = diffFields(before, after, AUDITED_FIELDS);
  if (diff) {
    await recordAudit(ctx, { action: 'user.updated', entity: 'User', entityId: id, diff });
  }
  return user;
}
