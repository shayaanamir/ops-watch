/**
 * Domain enums shared by the API and the web app. Each is a readonly tuple so it can feed
 * both zod (`z.enum(...)`) and Mongoose (`enum: [...]`), plus a union type of its values.
 */

export const SEVERITIES = ['SEV1', 'SEV2', 'SEV3', 'SEV4'] as const;
export type Severity = (typeof SEVERITIES)[number];

export const INCIDENT_STATUSES = [
  'triggered',
  'acknowledged',
  'investigating',
  'identified',
  'monitoring',
  'resolved',
] as const;
export type IncidentStatus = (typeof INCIDENT_STATUSES)[number];

/** Every status except `resolved`. */
export const OPEN_INCIDENT_STATUSES = INCIDENT_STATUSES.filter(
  (s): s is Exclude<IncidentStatus, 'resolved'> => s !== 'resolved',
);

export const GLOBAL_ROLES = ['admin', 'member'] as const;
export type GlobalRole = (typeof GLOBAL_ROLES)[number];

/** Team roles, lowest to highest privilege. */
export const TEAM_ROLES = ['viewer', 'responder', 'owner'] as const;
export type TeamRole = (typeof TEAM_ROLES)[number];

/** True when `role` grants at least the privileges of `required`. */
export function hasTeamRole(role: TeamRole, required: TeamRole): boolean {
  return TEAM_ROLES.indexOf(role) >= TEAM_ROLES.indexOf(required);
}

export const SERVICE_STATUSES = ['operational', 'degraded', 'outage'] as const;
export type ServiceStatus = (typeof SERVICE_STATUSES)[number];

export const SERVICE_TIERS = ['tier1', 'tier2', 'tier3'] as const;
export type ServiceTier = (typeof SERVICE_TIERS)[number];

export const TIMELINE_EVENT_TYPES = [
  'created',
  'status_change',
  'severity_change',
  'assignment',
  /** Title, description or affected services changed. */
  'updated',
  'note',
  'alert',
  'escalation',
  'postmortem',
] as const;
export type TimelineEventType = (typeof TIMELINE_EVENT_TYPES)[number];

/** How an incident was raised. */
export const INCIDENT_SOURCES = ['manual', 'alert'] as const;
export type IncidentSource = (typeof INCIDENT_SOURCES)[number];

export const ALERT_STATUSES = ['firing', 'resolved'] as const;
export type AlertStatus = (typeof ALERT_STATUSES)[number];

export const ALERT_SOURCES = ['generic', 'alertmanager'] as const;
export type AlertSource = (typeof ALERT_SOURCES)[number];

export const POSTMORTEM_STATUSES = ['draft', 'published'] as const;
export type PostmortemStatus = (typeof POSTMORTEM_STATUSES)[number];
