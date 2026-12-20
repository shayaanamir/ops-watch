import { z } from 'zod';
import { objectIdSchema, trimmedString } from './common';

const timezoneSchema = z.string().refine((tz) => {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}, 'Must be an IANA time zone, e.g. Europe/London');

const overrideSchema = z
  .object({
    user: objectIdSchema,
    from: z.coerce.date(),
    to: z.coerce.date(),
  })
  .refine((o) => o.to > o.from, { message: '`to` must be after `from`', path: ['to'] });

/**
 * One escalation step: after `delayMinutes` without acknowledgement, notify `target`.
 * A target is either a specific user or "whoever is on call on this schedule".
 */
const escalationStepSchema = z
  .object({
    delayMinutes: z.number().int().min(1).max(24 * 60),
    targetType: z.enum(['user', 'schedule']),
    targetUser: objectIdSchema.optional(),
  })
  .refine((s) => s.targetType !== 'user' || !!s.targetUser, {
    message: 'targetUser is required when targetType is "user"',
    path: ['targetUser'],
  });

const rotationSchema = z.object({
  /** Takes turns in this order, one shift each. */
  users: z.array(objectIdSchema).min(1).max(100),
  shiftLengthHours: z.number().int().min(1).max(24 * 14).default(168),
  /** When the first user's first shift begins. */
  startsAt: z.coerce.date(),
});

const overridesSchema = z.array(overrideSchema).max(200);
const escalationPolicySchema = z.array(escalationStepSchema).max(10);

/** One schedule per team: its rotation decides who is paged, its policy what happens next. */
export const createOnCallScheduleSchema = z.object({
  name: trimmedString(100),
  team: objectIdSchema,
  timezone: timezoneSchema.default('UTC'),
  rotation: rotationSchema,
  overrides: overridesSchema.default([]),
  escalationPolicy: escalationPolicySchema.default([]),
});
export type CreateOnCallScheduleInput = z.infer<typeof createOnCallScheduleSchema>;
export type CreateOnCallScheduleBody = z.input<typeof createOnCallScheduleSchema>;

/**
 * Only the fields sent. Written out rather than `.partial()` of the create schema, because
 * zod 4 would fill left-out fields with their defaults and wipe overrides and the policy.
 * The team can't change.
 */
export const updateOnCallScheduleSchema = z
  .object({
    name: trimmedString(100),
    timezone: timezoneSchema,
    rotation: rotationSchema,
    overrides: overridesSchema,
    escalationPolicy: escalationPolicySchema,
  })
  .partial();
export type UpdateOnCallScheduleInput = z.infer<typeof updateOnCallScheduleSchema>;
export type UpdateOnCallScheduleBody = z.input<typeof updateOnCallScheduleSchema>;

export const listOnCallSchedulesQuerySchema = z.object({ team: objectIdSchema.optional() });
export type ListOnCallSchedulesQuery = z.infer<typeof listOnCallSchedulesQuerySchema>;

export const currentOnCallQuerySchema = z.object({
  team: objectIdSchema,
  at: z.coerce.date().optional(),
});
export type CurrentOnCallQuery = z.infer<typeof currentOnCallQuerySchema>;
