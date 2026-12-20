import jwt from 'jsonwebtoken';
import { describe, expect, it } from 'vitest';
import { env } from '../../config/env';
import {
  generateRefreshToken,
  hashToken,
  JWT_ISSUER,
  signAccessToken,
  verifyAccessToken,
} from './tokens';

const userId = '64b7f0c2a1b2c3d4e5f60718';

describe('access tokens', () => {
  it('round-trips the user id and reports when the token expires', () => {
    const token = signAccessToken({ id: userId, globalRole: 'admin' });
    const { userId: id, expiresAt } = verifyAccessToken(token);
    expect(id).toBe(userId);
    // ACCESS_TOKEN_TTL defaults to 15 minutes.
    const fromNow = expiresAt.getTime() - Date.now();
    expect(fromNow).toBeGreaterThan(14 * 60_000);
    expect(fromNow).toBeLessThanOrEqual(15 * 60_000);
  });

  it('rejects a token meant for another audience', () => {
    const token = jwt.sign({}, env.JWT_ACCESS_SECRET, {
      subject: userId,
      issuer: JWT_ISSUER,
      audience: 'some-other-service',
    });
    expect(() => verifyAccessToken(token)).toThrow(/audience/);
  });

  it('rejects the "none" algorithm', () => {
    const unsigned = jwt.sign({ sub: userId }, '', { algorithm: 'none' });
    expect(() => verifyAccessToken(unsigned)).toThrow();
  });
});

describe('refresh tokens', () => {
  it('are random and stored only as a hash', () => {
    const a = generateRefreshToken();
    const b = generateRefreshToken();
    expect(a).not.toBe(b);
    expect(a.length).toBeGreaterThanOrEqual(43);
    expect(hashToken(a)).toBe(hashToken(a));
    expect(hashToken(a)).not.toContain(a);
  });
});
