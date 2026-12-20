import { z } from 'zod';
import { INCIDENT_STATUSES, POSTMORTEM_STATUSES, SEVERITIES } from '../constants';
import { objectIdSchema, paginationQuerySchema, sortQuerySchema, trimmedString } from './common';

export const createIncidentSchema = z.object({
  title: trimmedString(200),
  description: z.string().trim().max(5000).optional(),
  severity: z.enum(SEVERITIES),
  team: objectIdSchema,
  services: z.array(objectIdSchema).max(50).default([]),
  commander: objectIdSchema.optional(),
  assignees: z.array(objectIdSchema).max(50).default([]),
});
export type CreateIncidentInput = z.infer<typeof createIncidentSchema>;

/**
 * General edits. Status has its own endpoint so every change goes through the lifecycle rules.
 * `null` clears description or commander.
 */
export const updateIncidentSchema = z
  .object({
    title: trimmedString(200),
    description: z.string().trim().max(5000).nullable(),
    severity: z.enum(SEVERITIES),
    services: z.array(objectIdSchema).max(50),
    commander: objectIdSchema.nullable(),
    assignees: z.array(objectIdSchema).max(50),
  })
  .partial();
export type UpdateIncidentInput = z.infer<typeof updateIncidentSchema>;

export const changeIncidentStatusSchema = z.object({
  status: z.enum(INCIDENT_STATUSES),
  note: z.string().trim().max(2000).optional(),
});
export type ChangeIncidentStatusInput = z.infer<typeof changeIncidentStatusSchema>;

export const incidentActionSchema = z.object({
  note: z.string().trim().max(2000).optional(),
});
export type IncidentActionInput = z.infer<typeof incidentActionSchema>;

/** Accepts `?status=triggered` or `?status=triggered,acknowledged`. */
const csvEnum = <T extends readonly [string, ...string[]]>(values: T) =>
  z
    .string()
    .transform((s) => s.split(',').map((v) => v.trim()).filter(Boolean))
    .pipe(z.array(z.enum(values)).min(1));

export const listIncidentsQuerySchema = paginationQuerySchema.extend({
  status: csvEnum(INCIDENT_STATUSES).optional(),
  severity: csvEnum(SEVERITIES).optional(),
  team: objectIdSchema.optional(),
  service: objectIdSchema.optional(),
  q: z.string().trim().max(200).optional(),
  sort: sortQuerySchema(['createdAt', 'severity', 'number']).default('-createdAt'),
});
export type ListIncidentsQuery = z.infer<typeof listIncidentsQuerySchema>;

export const addTimelineNoteSchema = z.object({
  message: trimmedString(5000),
});
export type AddTimelineNoteInput = z.infer<typeof addTimelineNoteSchema>;

export const listTimelineQuerySchema = paginationQuerySchema.extend({
  limit: z.coerce.number().int().min(1).max(200).default(100),
});
export type ListTimelineQuery = z.infer<typeof listTimelineQuerySchema>;

export const incidentSummaryQuerySchema = z.object({ team: objectIdSchema.optional() });
export type IncidentSummaryQuery = z.infer<typeof incidentSummaryQuerySchema>;

const actionItemSchema = z.object({
  text: trimmedString(500),
  owner: objectIdSchema.nullable().optional(),
  dueDate: z.coerce.date().nullable().optional(),
  done: z.boolean().default(false),
});

const longText = z.string().trim().max(10000);

/** PUT: the whole postmortem. Missing text fields become empty. */
export const upsertPostmortemSchema = z.object({
  summary: longText.default(''),
  rootCause: longText.default(''),
  impact: longText.default(''),
  actionItems: z.array(actionItemSchema).max(100).default([]),
  status: z.enum(POSTMORTEM_STATUSES).default('draft'),
});
export type UpsertPostmortemInput = z.infer<typeof upsertPostmortemSchema>;

/**
 * PATCH: only the fields sent. Written out rather than `.partial()` of the PUT schema,
 * because zod 4 would fill the left-out fields with their defaults and wipe them.
 */
export const updatePostmortemSchema = z
  .object({
    summary: longText,
    rootCause: longText,
    impact: longText,
    actionItems: z.array(actionItemSchema).max(100),
    status: z.enum(POSTMORTEM_STATUSES),
  })
  .partial();
export type UpdatePostmortemInput = z.infer<typeof updatePostmortemSchema>;
/** What a client sends: dates as ISO strings, before parsing. */
export type UpdatePostmortemBody = z.input<typeof updatePostmortemSchema>;
