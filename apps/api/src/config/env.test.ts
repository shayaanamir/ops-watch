import { describe, expect, it } from 'vitest';
import { parseEnv } from './env';

const secret = 'x'.repeat(32);

describe('parseEnv', () => {
  it('applies defaults and splits CORS origins', () => {
    const env = parseEnv({
      JWT_ACCESS_SECRET: secret,
      CORS_ORIGINS: 'http://a.test, http://b.test',
    });
    expect(env.PORT).toBe(4000);
    expect(env.ACCESS_TOKEN_TTL).toBe('15m');
    expect(env.CORS_ORIGINS).toEqual(['http://a.test', 'http://b.test']);
    expect(env.WEBHOOK_SECRET_GENERIC).toBeUndefined();
  });

  it('lists every problem at once', () => {
    expect(() => parseEnv({ JWT_ACCESS_SECRET: 'short', PORT: 'abc' })).toThrow(
      /JWT_ACCESS_SECRET[\s\S]*PORT|PORT[\s\S]*JWT_ACCESS_SECRET/,
    );
  });

  it('refuses example secrets in production', () => {
    expect(() =>
      parseEnv({
        NODE_ENV: 'production',
        JWT_ACCESS_SECRET: 'change-me-to-a-long-random-string-of-32-chars-or-more',
      }),
    ).toThrow(/JWT_ACCESS_SECRET: Replace the example value/);
  });
});
