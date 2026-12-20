import {
  alertmanagerPayloadSchema,
  genericAlertSchema,
  type AlertSource,
  type AlertStatus,
  type Severity,
} from '@opswatch/shared';

/** One alert, whatever format it arrived in. */
export interface NormalizedAlert {
  dedupKey: string;
  status: AlertStatus;
  title: string;
  description?: string;
  severity: Severity;
  /** Name of the OpsWatch service it concerns; decides the team. */
  service: string;
  /** What the sender sent for this alert, kept for reference. */
  payload: Record<string, unknown>;
}

// A Map, not an object literal: a label such as "constructor" or "__proto__" must not
// find something inherited from Object.prototype.
const SEVERITY_LABELS = new Map<string, Severity>([
  ['critical', 'SEV1'],
  ['page', 'SEV1'],
  ['sev1', 'SEV1'],
  ['high', 'SEV2'],
  ['major', 'SEV2'],
  ['error', 'SEV2'],
  ['sev2', 'SEV2'],
  ['warning', 'SEV3'],
  ['medium', 'SEV3'],
  ['sev3', 'SEV3'],
  ['info', 'SEV4'],
  ['low', 'SEV4'],
  ['sev4', 'SEV4'],
]);

/** Alertmanager's `severity` label to an OpsWatch severity; unknown or missing is SEV3. */
export function mapSeverity(label: string | undefined): Severity {
  return SEVERITY_LABELS.get(label?.trim().toLowerCase() ?? '') ?? 'SEV3';
}

/**
 * Validates a webhook body for its source and turns it into alerts. Throws a ZodError
 * (reported as a 400) when the body doesn't match the format.
 */
export function normalizeAlerts(source: AlertSource, body: unknown): NormalizedAlert[] {
  if (source === 'generic') {
    const alert = genericAlertSchema.parse(body);
    return [{ ...alert, payload: alert }];
  }

  const { alerts } = alertmanagerPayloadSchema.parse(body);
  return alerts.map((a) => ({
    dedupKey: a.fingerprint,
    status: a.status,
    title: (a.annotations.summary ?? a.labels.alertname ?? 'Alertmanager alert').slice(0, 200),
    description: a.annotations.description?.slice(0, 5000),
    severity: mapSeverity(a.labels.severity),
    // Alerts name their service with a `service` label.
    service: a.labels.service ?? '',
    payload: a,
  }));
}
