import { revokeAllSessions } from '../auth/auth.service';
import { hashPassword } from '../auth/password';
import { UserModel } from './user.model';

export interface SeedAdminInput {
  name: string;
  email: string;
  password: string;
}

export interface SeedAdminOptions {
  /** Allow taking over an account that already uses this email. */
  promoteExisting?: boolean;
}

export type SeedAdminResult = 'created' | 'promoted' | 'unchanged' | 'refused';

/**
 * Makes sure an active admin with this email exists.
 *
 * - No account: one is created. Running again changes nothing while it is an active admin.
 * - An account that is not an active admin: refused, since anyone could have registered
 *   that address first. With `promoteExisting` it becomes an active admin, its password is
 *   replaced with the seed password and every session it has is ended, so whoever held it
 *   before keeps no way in.
 */
export async function seedAdmin(
  input: SeedAdminInput,
  options: SeedAdminOptions = {},
): Promise<SeedAdminResult> {
  const existing = await UserModel.findOne({ email: input.email });
  if (!existing) {
    await UserModel.create({
      name: input.name,
      email: input.email,
      passwordHash: await hashPassword(input.password),
      globalRole: 'admin',
    });
    return 'created';
  }
  if (existing.globalRole === 'admin' && existing.isActive) return 'unchanged';
  if (!options.promoteExisting) return 'refused';

  existing.globalRole = 'admin';
  existing.isActive = true;
  existing.passwordHash = await hashPassword(input.password);
  await existing.save();
  await revokeAllSessions(existing._id);
  return 'promoted';
}
