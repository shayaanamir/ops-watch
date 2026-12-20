import { describe, expect, it } from 'vitest';
import { createOnCallScheduleSchema, updateOnCallScheduleSchema } from './oncall';
import { registerSchema } from './auth';
import { listIncidentsQuerySchema } from './incidents';
import { alertmanagerPayloadSchema, genericAlertSchema } from './alerts';
import { updateServiceSchema } from './teams';

const id = '64b7f0c2a1b2c3d4e5f60718';

describe('registerSchema', () => {
  it('normalises email and accepts a strong password', () => {
    const parsed = registerSchema.parse({
      name: ' Ada ',
      email: ' Ada@Example.COM ',
      password: 'correcthorse1',
    });
    expect(parsed).toEqual({ name: 'Ada', email: 'ada@example.com', password: 'correcthorse1' });
  });

  it('rejects a weak password', () => {
    const result = registerSchema.safeParse({ name: 'A', email: 'a@b.co', password: 'short' });
    expect(result.success).toBe(false);
  });

  it('limits passwords to the 72 bytes bcrypt reads, counting bytes, not characters', () => {
    const user = { name: 'A', email: 'a@b.co' };
    const ascii = `a1${'x'.repeat(70)}`;
    expect(registerSchema.safeParse({ ...user, password: ascii }).success).toBe(true);
    expect(registerSchema.safeParse({ ...user, password: `${ascii}x` }).success).toBe(false);
    // 38 characters, but 74 bytes.
    const accented = `a1${'é'.repeat(36)}`;
    expect(registerSchema.safeParse({ ...user, password: accented }).success).toBe(false);
  });
});

describe('listIncidentsQuerySchema', () => {
  it('applies defaults and splits comma lists', () => {
    const parsed = listIncidentsQuerySchema.parse({ status: 'triggered,acknowledged', page: '2' });
    expect(parsed.status).toEqual(['triggered', 'acknowledged']);
    expect(parsed.page).toBe(2);
    expect(parsed.limit).toBe(20);
    expect(parsed.sort).toBe('-createdAt');
  });

  it('rejects unknown statuses and sort fields', () => {
    expect(listIncidentsQuerySchema.safeParse({ status: 'nope' }).success).toBe(false);
    expect(listIncidentsQuerySchema.safeParse({ sort: 'password' }).success).toBe(false);
  });
});

describe('createOnCallScheduleSchema', () => {
  const base = {
    name: 'Primary',
    team: id,
    rotation: { users: [id], startsAt: '2026-01-01T09:00:00Z' },
  };

  it('fills defaults', () => {
    const parsed = createOnCallScheduleSchema.parse(base);
    expect(parsed.timezone).toBe('UTC');
    expect(parsed.rotation.shiftLengthHours).toBe(168);
    expect(parsed.rotation.startsAt).toBeInstanceOf(Date);
  });

  it('rejects an unknown time zone', () => {
    expect(createOnCallScheduleSchema.safeParse({ ...base, timezone: 'Mars/Base' }).success).toBe(
      false,
    );
  });

  it('requires a user for a user escalation step', () => {
    const result = createOnCallScheduleSchema.safeParse({
      ...base,
      escalationPolicy: [{ delayMinutes: 5, targetType: 'user' }],
    });
    expect(result.success).toBe(false);
  });
});

describe('updateOnCallScheduleSchema', () => {
  it('does not wipe overrides or the policy when only the name is sent', () => {
    expect(updateOnCallScheduleSchema.parse({ name: 'Secondary' })).toEqual({ name: 'Secondary' });
  });

  it('does not accept a team change', () => {
    expect(updateOnCallScheduleSchema.parse({ team: id })).toEqual({});
  });
});

describe('updateServiceSchema', () => {
  it('does not fill in defaults for fields that were left out', () => {
    expect(updateServiceSchema.parse({ description: 'x' })).toEqual({ description: 'x' });
  });

  it('rejects non-http runbook links', () => {
    expect(updateServiceSchema.safeParse({ runbookUrl: 'javascript:alert(1)' }).success).toBe(
      false,
    );
    expect(updateServiceSchema.safeParse({ runbookUrl: 'https://ok.example' }).success).toBe(true);
  });
});

describe('genericAlertSchema', () => {
  it('defaults status and severity', () => {
    const parsed = genericAlertSchema.parse({ dedupKey: 'k', title: 'Down', service: 'api' });
    expect(parsed.status).toBe('firing');
    expect(parsed.severity).toBe('SEV3');
  });
});

describe('alertmanagerPayloadSchema', () => {
  const alert = (n: number) => ({ status: 'firing', fingerprint: `fp${n}`, labels: {} });

  it('accepts up to 100 alerts per delivery and refuses more', () => {
    const batch = (size: number) => ({
      status: 'firing',
      alerts: Array.from({ length: size }, (_, i) => alert(i)),
    });
    expect(alertmanagerPayloadSchema.safeParse(batch(100)).success).toBe(true);
    expect(alertmanagerPayloadSchema.safeParse(batch(101)).success).toBe(false);
  });
});
