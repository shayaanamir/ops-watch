import { describe, expect, it } from 'vitest';
import { whoIsOnCall, type RotationSpec } from './rotation';

const d = (iso: string) => new Date(iso);

const spec: RotationSpec = {
  users: ['ana', 'ben', 'cy'],
  shiftLengthHours: 24,
  startsAt: d('2026-12-01T09:00:00Z'),
  overrides: [],
};

describe('whoIsOnCall', () => {
  it('nobody before the rotation starts', () => {
    expect(whoIsOnCall(spec, d('2026-12-01T08:59:59Z'))).toBeNull();
  });

  it('takes turns shift by shift, with each shift ending on time', () => {
    expect(whoIsOnCall(spec, d('2026-12-01T09:00:00Z'))).toEqual({
      userId: 'ana',
      override: false,
      until: d('2026-12-02T09:00:00Z'),
    });
    expect(whoIsOnCall(spec, d('2026-12-02T08:59:59Z'))?.userId).toBe('ana');
    expect(whoIsOnCall(spec, d('2026-12-02T09:00:00Z'))?.userId).toBe('ben');
    expect(whoIsOnCall(spec, d('2026-12-03T12:00:00Z'))?.userId).toBe('cy');
  });

  it('wraps around after the last user', () => {
    expect(whoIsOnCall(spec, d('2026-12-04T09:00:00Z'))?.userId).toBe('ana');
    // 100 days in: 100 % 3 = 1.
    expect(whoIsOnCall(spec, d('2027-03-11T10:00:00Z'))?.userId).toBe('ben');
  });

  it('lets an override win while it lasts, the latest one first', () => {
    const withOverrides: RotationSpec = {
      ...spec,
      overrides: [
        { user: 'dee', from: d('2026-12-01T12:00:00Z'), to: d('2026-12-01T18:00:00Z') },
        { user: 'eve', from: d('2026-12-01T15:00:00Z'), to: d('2026-12-01T16:00:00Z') },
      ],
    };
    expect(whoIsOnCall(withOverrides, d('2026-12-01T13:00:00Z'))).toEqual({
      userId: 'dee',
      override: true,
      until: d('2026-12-01T18:00:00Z'),
    });
    expect(whoIsOnCall(withOverrides, d('2026-12-01T15:30:00Z'))?.userId).toBe('eve');
    // The end of an override is exclusive.
    expect(whoIsOnCall(withOverrides, d('2026-12-01T18:00:00Z'))?.userId).toBe('ana');
  });

  it('ends a shift early when an override is about to start, even before the rotation', () => {
    const withOverride: RotationSpec = {
      ...spec,
      overrides: [{ user: 'dee', from: d('2026-12-01T20:00:00Z'), to: d('2026-12-02T01:00:00Z') }],
    };
    expect(whoIsOnCall(withOverride, d('2026-12-01T10:00:00Z'))?.until).toEqual(
      d('2026-12-01T20:00:00Z'),
    );
    const early: RotationSpec = {
      ...spec,
      overrides: [{ user: 'dee', from: d('2026-11-30T00:00:00Z'), to: d('2026-11-30T06:00:00Z') }],
    };
    expect(whoIsOnCall(early, d('2026-11-30T01:00:00Z'))?.userId).toBe('dee');
  });
});
