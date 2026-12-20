import { z } from 'zod';
import { objectIdSchema, paginationQuerySchema } from './common';

export const AUDITED_ENTITIES = ['User', 'Team', 'Service', 'OnCallSchedule'] as const;
export type AuditedEntity = (typeof AUDITED_ENTITIES)[number];

export const listAuditLogsQuerySchema = paginationQuerySchema.extend({
  entity: z.enum(AUDITED_ENTITIES).optional(),
  entityId: objectIdSchema.optional(),
  actor: objectIdSchema.optional(),
});
export type ListAuditLogsQuery = z.infer<typeof listAuditLogsQuerySchema>;
