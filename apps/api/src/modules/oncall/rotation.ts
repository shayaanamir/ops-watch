export interface RotationSpec {
  users: readonly string[];
  shiftLengthHours: number;
  startsAt: Date;
  overrides: readonly { user: string; from: Date; to: Date }[];
}

export interface OnCallAt {
  userId: string;
  /** True when an override, not the rotation, decided it. */
  override: boolean;
  /** When this stops being true: the shift or override ends, or an override takes over. */
  until: Date;
}

const HOUR_MS = 3_600_000;

/**
 * Who is on call at `at`. Pure, so it can be tested without a database.
 *
 * - An override covering `at` wins; if several overlap, the one listed last wins
 *   (the most recently added).
 * - Otherwise the rotation: shifts of `shiftLengthHours` from `startsAt`, users taking
 *   turns in order and wrapping around.
 * - Before the rotation starts, and with no override, nobody is on call.
 */
export function whoIsOnCall(spec: RotationSpec, at: Date): OnCallAt | null {
  const t = at.getTime();
  const covering = spec.overrides.filter((o) => o.from.getTime() <= t && t < o.to.getTime());
  const override = covering.at(-1);
  if (override) return { userId: override.user, override: true, until: override.to };

  const start = spec.startsAt.getTime();
  if (t < start || spec.users.length === 0) return null;

  const shiftMs = spec.shiftLengthHours * HOUR_MS;
  const index = Math.floor((t - start) / shiftMs);
  const shiftEnd = start + (index + 1) * shiftMs;
  // The shift is cut short if an override begins before it ends.
  const nextOverride = Math.min(
    ...spec.overrides.map((o) => o.from.getTime()).filter((from) => from > t),
  );
  return {
    userId: spec.users[index % spec.users.length]!,
    override: false,
    until: new Date(Math.min(shiftEnd, nextOverride)),
  };
}
