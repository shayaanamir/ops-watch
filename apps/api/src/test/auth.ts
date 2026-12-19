import type { GlobalRole } from '@opswatch/shared';
import type { Response } from 'supertest';
import { hashPassword } from '../modules/auth/password';
import { REFRESH_COOKIE, signAccessToken } from '../modules/auth/tokens';
import { UserModel } from '../modules/users/user.model';

let counter = 0;

interface TestUserOptions {
  name?: string;
  email?: string;
  password?: string;
  globalRole?: GlobalRole;
  isActive?: boolean;
}

/** Inserts a user directly and returns it with a valid access token. */
export async function createTestUser(options: TestUserOptions = {}) {
  counter += 1;
  const password = options.password ?? 'password1234';
  const user = await UserModel.create({
    name: options.name ?? `User ${counter}`,
    email: options.email ?? `user${counter}@example.com`,
    passwordHash: await hashPassword(password),
    globalRole: options.globalRole ?? 'member',
    isActive: options.isActive ?? true,
  });
  const token = signAccessToken({ id: user.id as string, globalRole: user.globalRole });
  return { user, password, token, id: user.id as string };
}

export function bearer(token: string): Record<string, string> {
  return { Authorization: `Bearer ${token}` };
}

function setCookies(res: Response): string[] {
  const header = res.headers['set-cookie'] as unknown;
  if (Array.isArray(header)) return header as string[];
  return typeof header === 'string' ? [header] : [];
}

/** The full Set-Cookie line for the refresh cookie, if the response set one. */
export function refreshSetCookie(res: Response): string | undefined {
  return setCookies(res).find((c) => c.startsWith(`${REFRESH_COOKIE}=`));
}

/** `ow_refresh=<value>`, ready to send back in a Cookie header. */
export function refreshCookie(res: Response): string {
  const line = refreshSetCookie(res);
  if (!line) throw new Error('Response did not set the refresh cookie');
  return line.split(';')[0]!;
}
