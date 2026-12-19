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

export const createOnCallScheduleSchema = z.object({
  name: trimmedString(100),
  team: objectIdSchema,
  timezone: timezoneSchema.default('UTC'),
  rotation: z.object({
    users: z.array(objectIdSchema).min(1).max(100),
    shiftLengthHours: z.number().int().min(1).max(24 * 14).default(168),
    startsAt: z.coerce.date(),
  }),
  overrides: z.array(overrideSchema).max(200).default([]),
  escalationPolicy: z.array(escalationStepSchema).max(10).default([]),
});
export type CreateOnCallScheduleInput = z.infer<typeof createOnCallScheduleSchema>;

export const updateOnCallScheduleSchema = createOnCallScheduleSchema.omit({ team: true }).partial();
export type UpdateOnCallScheduleInput = z.infer<typeof updateOnCallScheduleSchema>;

export const currentOnCallQuerySchema = z.object({
  team: objectIdSchema,
  at: z.coerce.date().optional(),
});
