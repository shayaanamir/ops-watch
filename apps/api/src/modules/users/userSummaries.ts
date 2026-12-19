import type { UserSummary } from '@opswatch/shared';
import type { Types } from 'mongoose';
import { UserModel } from './user.model';

/** Loads name and email for many users in one query, keyed by id. */
export async function loadUserSummaries(
  ids: Iterable<Types.ObjectId | string>,
): Promise<Map<string, UserSummary>> {
  const unique = [...new Set([...ids].map(String))];
  if (unique.length === 0) return new Map();
  const users = await UserModel.find({ _id: { $in: unique } }, { name: 1, email: 1 });
  return new Map(
    users.map((u) => [u.id as string, { id: u.id as string, name: u.name, email: u.email }]),
  );
}

/** Stand-in for a user that no longer exists, so lists still render. */
export function unknownUser(id: string): UserSummary {
  return { id, name: 'Unknown user', email: '' };
}
