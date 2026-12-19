import { z } from 'zod';
import { SERVICE_STATUSES, SERVICE_TIERS, TEAM_ROLES } from '../constants';
import { objectIdSchema, paginationQuerySchema, trimmedString } from './common';

export const slugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(2)
  .max(50)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Use lowercase letters, numbers and dashes');

export const createTeamSchema = z.object({
  name: trimmedString(100),
  slug: slugSchema,
  description: z.string().trim().max(500).optional(),
});
export type CreateTeamInput = z.infer<typeof createTeamSchema>;

export const updateTeamSchema = createTeamSchema.partial();
export type UpdateTeamInput = z.infer<typeof updateTeamSchema>;

export const addTeamMemberSchema = z.object({
  user: objectIdSchema,
  role: z.enum(TEAM_ROLES).default('responder'),
});
export type AddTeamMemberInput = z.infer<typeof addTeamMemberSchema>;

export const updateTeamMemberSchema = z.object({ role: z.enum(TEAM_ROLES) });

export const createServiceSchema = z.object({
  name: trimmedString(100),
  team: objectIdSchema,
  description: z.string().trim().max(500).optional(),
  tier: z.enum(SERVICE_TIERS).default('tier2'),
  runbookUrl: z.url().optional(),
  status: z.enum(SERVICE_STATUSES).default('operational'),
});
export type CreateServiceInput = z.infer<typeof createServiceSchema>;

export const updateServiceSchema = createServiceSchema.omit({ team: true }).partial();
export type UpdateServiceInput = z.infer<typeof updateServiceSchema>;

export const listServicesQuerySchema = paginationQuerySchema.extend({
  team: objectIdSchema.optional(),
  status: z.enum(SERVICE_STATUSES).optional(),
});
export type ListServicesQuery = z.infer<typeof listServicesQuerySchema>;
