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

  it('requires webhook secrets of at least 32 characters, but allows leaving them unset', () => {
    expect(() => parseEnv({ JWT_ACCESS_SECRET: secret, WEBHOOK_SECRET_GENERIC: 'short' })).toThrow(
      /WEBHOOK_SECRET_GENERIC: Must be at least 32 characters/,
    );
    expect(parseEnv({ JWT_ACCESS_SECRET: secret, WEBHOOK_SECRET_GENERIC: '' }))
      .toHaveProperty('WEBHOOK_SECRET_GENERIC', undefined);
    expect(parseEnv({ JWT_ACCESS_SECRET: secret, WEBHOOK_SECRET_ALERTMANAGER: secret }))
      .toHaveProperty('WEBHOOK_SECRET_ALERTMANAGER', secret);
  });

  it('refuses the example webhook secret in production', () => {
    expect(() =>
      parseEnv({
        NODE_ENV: 'production',
        JWT_ACCESS_SECRET: secret,
        WEBHOOK_SECRET_GENERIC: 'change-me-to-a-random-string-of-at-least-32-chars',
      }),
    ).toThrow(/WEBHOOK_SECRET_GENERIC: Replace the example value/);
  });

  it('defaults registration to open and parses allowed domains', () => {
    expect(parseEnv({ JWT_ACCESS_SECRET: secret }).REGISTRATION_MODE).toBe('open');
    const env = parseEnv({
      JWT_ACCESS_SECRET: secret,
      REGISTRATION_MODE: 'domain',
      REGISTRATION_DOMAINS: ' Example.com, @corp.test ,',
    });
    expect(env.REGISTRATION_DOMAINS).toEqual(['example.com', 'corp.test']);
  });

  it('requires domains when registration is limited to domains', () => {
    expect(() => parseEnv({ JWT_ACCESS_SECRET: secret, REGISTRATION_MODE: 'domain' })).toThrow(
      /REGISTRATION_DOMAINS: List at least one domain/,
    );
  });
});
