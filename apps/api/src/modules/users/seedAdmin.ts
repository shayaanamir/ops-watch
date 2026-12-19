import { hashPassword } from '../auth/password';
import { UserModel } from './user.model';

export interface SeedAdminInput {
  name: string;
  email: string;
  password: string;
}

export type SeedAdminResult = 'created' | 'promoted' | 'unchanged';

/**
 * Makes sure an active admin with this email exists. Safe to run repeatedly: an existing
 * account keeps its password and is only promoted/reactivated if needed.
 */
export async function seedAdmin(input: SeedAdminInput): Promise<SeedAdminResult> {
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
  existing.globalRole = 'admin';
  existing.isActive = true;
  await existing.save();
  return 'promoted';
}
