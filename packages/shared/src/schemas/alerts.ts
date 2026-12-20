import { z } from 'zod';
import { ALERT_SOURCES, ALERT_STATUSES, SEVERITIES } from '../constants';
import { trimmedString } from './common';

export const webhookParamsSchema = z.object({ source: z.enum(ALERT_SOURCES) });

/** OpsWatch's own alert format, for any tool that can send a JSON webhook. */
export const genericAlertSchema = z.object({
  dedupKey: trimmedString(200),
  status: z.enum(ALERT_STATUSES).default('firing'),
  title: trimmedString(200),
  description: z.string().max(5000).optional(),
  severity: z.enum(SEVERITIES).default('SEV3'),
  /** Name of the affected OpsWatch service; used to route the alert to its team. */
  service: trimmedString(100),
});
export type GenericAlertInput = z.infer<typeof genericAlertSchema>;

/**
 * Alertmanager's default `max_alerts` is 0 (no limit); set it to at most this in the
 * receiver's webhook_config.
 */
export const MAX_ALERTS_PER_DELIVERY = 100;

/** The parts of a Prometheus Alertmanager webhook (version 4) that OpsWatch reads. */
export const alertmanagerPayloadSchema = z.object({
  version: z.string().optional(),
  status: z.enum(ALERT_STATUSES),
  alerts: z
    .array(
      z.object({
        status: z.enum(ALERT_STATUSES),
        fingerprint: z.string().min(1),
        labels: z.record(z.string(), z.string()),
        annotations: z.record(z.string(), z.string()).default({}),
        startsAt: z.string().optional(),
      }),
    )
    .min(1)
    // Each alert costs several writes; a delivery larger than this is refused whole.
    .max(MAX_ALERTS_PER_DELIVERY),
});
export type AlertmanagerPayload = z.infer<typeof alertmanagerPayloadSchema>;
