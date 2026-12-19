import bcrypt from 'bcryptjs';
import { env } from '../../config/env';

// Lower cost in tests only, to keep the suite fast. 12 is ~250 ms per hash on a laptop.
const ROUNDS = env.NODE_ENV === 'test' ? 4 : 12;

export function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, ROUNDS);
}

/**
 * A real hash to compare against when the email is unknown, so a login attempt takes the
 * same time whether or not the account exists.
 */
const DUMMY_HASH = bcrypt.hashSync('opswatch-timing-dummy-password', ROUNDS);

export function verifyPassword(password: string, hash: string | undefined): Promise<boolean> {
  return bcrypt.compare(password, hash ?? DUMMY_HASH);
}
