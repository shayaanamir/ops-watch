import { z } from 'zod';
import { SERVICE_STATUSES, SERVICE_TIERS, TEAM_ROLES } from '../constants';
import { objectIdSchema, paginationQuerySchema, trimmedString } from './common';

/*
 * Update schemas are written out rather than derived with `.partial()`: in zod 4 a
 * `.default()` inside `.partial()` still fills in missing fields, so a PATCH that left a
 * field out would silently reset it to its default.
 */

const booleanQuery = z
  .enum(['true', 'false'])
  .optional()
  .transform((v) => v === 'true');

export const slugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(2)
  .max(50)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Use lowercase letters, numbers and dashes');

const descriptionSchema = z.string().trim().max(500);

export const createTeamSchema = z.object({
  name: trimmedString(100),
  slug: slugSchema,
  description: descriptionSchema.optional(),
});
export type CreateTeamInput = z.infer<typeof createTeamSchema>;

export const updateTeamSchema = z
  .object({
    name: trimmedString(100),
    slug: slugSchema,
    description: descriptionSchema.nullable(),
  })
  .partial();
export type UpdateTeamInput = z.infer<typeof updateTeamSchema>;

export const listTeamsQuerySchema = paginationQuerySchema.extend({
  q: z.string().trim().max(100).optional(),
  /** Only teams the caller belongs to. */
  mine: booleanQuery,
});
export type ListTeamsQuery = z.infer<typeof listTeamsQuerySchema>;

export const teamMemberParamsSchema = z.object({ id: objectIdSchema, userId: objectIdSchema });

export const addTeamMemberSchema = z.object({
  user: objectIdSchema,
  role: z.enum(TEAM_ROLES).default('responder'),
});
export type AddTeamMemberInput = z.infer<typeof addTeamMemberSchema>;

export const updateTeamMemberSchema = z.object({ role: z.enum(TEAM_ROLES) });
export type UpdateTeamMemberInput = z.infer<typeof updateTeamMemberSchema>;

/** Only http(s): a `javascript:` runbook link would run script when clicked. */
const httpUrlSchema = z.url({ protocol: /^https?$/, error: 'Must be an http or https URL' });

export const createServiceSchema = z.object({
  name: trimmedString(100),
  team: objectIdSchema,
  description: descriptionSchema.optional(),
  tier: z.enum(SERVICE_TIERS).default('tier2'),
  runbookUrl: httpUrlSchema.optional(),
  status: z.enum(SERVICE_STATUSES).default('operational'),
});
export type CreateServiceInput = z.infer<typeof createServiceSchema>;

/** A service cannot move between teams. `null` clears an optional field. */
export const updateServiceSchema = z
  .object({
    name: trimmedString(100),
    description: descriptionSchema.nullable(),
    tier: z.enum(SERVICE_TIERS),
    runbookUrl: httpUrlSchema.nullable(),
    status: z.enum(SERVICE_STATUSES),
  })
  .partial();
export type UpdateServiceInput = z.infer<typeof updateServiceSchema>;

export const listServicesQuerySchema = paginationQuerySchema.extend({
  team: objectIdSchema.optional(),
  status: z.enum(SERVICE_STATUSES).optional(),
  q: z.string().trim().max(100).optional(),
});
export type ListServicesQuery = z.infer<typeof listServicesQuerySchema>;
