import type {
  AlertSource,
  AlertStatus,
  GlobalRole,
  IncidentSource,
  IncidentStatus,
  PostmortemStatus,
  ServiceStatus,
  ServiceTier,
  Severity,
  TeamRole,
  TimelineEventType,
} from './constants';

/** A user as the API returns it. Never includes the password hash. */
export interface AuthUser {
  id: string;
  name: string;
  email: string;
  globalRole: GlobalRole;
  isActive: boolean;
  lastLoginAt: string | null;
  createdAt: string;
}

/** Response to register, login and refresh. The refresh token travels in an httpOnly cookie. */
export interface AuthResponse {
  accessToken: string;
  user: AuthUser;
}

/** Just enough of a user to show a name next to something. */
export interface UserSummary {
  id: string;
  name: string;
  email: string;
}

export interface TeamMemberDto {
  user: UserSummary;
  role: TeamRole;
  addedAt: string;
}

export interface TeamDto {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  members: TeamMemberDto[];
  createdAt: string;
  updatedAt: string;
}

export interface TeamSummary {
  id: string;
  name: string;
  slug: string;
}

export interface ServiceDto {
  id: string;
  name: string;
  description: string | null;
  team: TeamSummary;
  tier: ServiceTier;
  runbookUrl: string | null;
  status: ServiceStatus;
  createdAt: string;
  updatedAt: string;
}

export interface ServiceSummary {
  id: string;
  name: string;
  status: ServiceStatus;
}

export interface IncidentDto {
  id: string;
  number: number;
  /** Human reference, e.g. `INC-42`. */
  ref: string;
  title: string;
  description: string | null;
  severity: Severity;
  status: IncidentStatus;
  source: IncidentSource;
  team: TeamSummary;
  services: ServiceSummary[];
  commander: UserSummary | null;
  assignees: UserSummary[];
  createdBy: UserSummary | null;
  escalationLevel: number;
  triggeredAt: string;
  acknowledgedAt: string | null;
  resolvedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

/** Counts of open (unresolved) incidents for the dashboard. */
export interface IncidentSummaryDto {
  open: number;
  bySeverity: Record<Severity, number>;
  byStatus: Record<Exclude<IncidentStatus, 'resolved'>, number>;
}

export interface TimelineEventDto {
  id: string;
  incident: string;
  type: TimelineEventType;
  /** Null for events raised by the system (e.g. alerts, escalations). */
  actor: UserSummary | null;
  message: string;
  payload: Record<string, unknown>;
  createdAt: string;
}

export interface ActionItemDto {
  text: string;
  owner: UserSummary | null;
  dueDate: string | null;
  done: boolean;
}

export interface PostmortemDto {
  id: string;
  incident: string;
  summary: string;
  rootCause: string;
  impact: string;
  actionItems: ActionItemDto[];
  status: PostmortemStatus;
  publishedAt: string | null;
  updatedBy: UserSummary | null;
  createdAt: string;
  updatedAt: string;
}

export interface AuditLogDto {
  id: string;
  actor: UserSummary | null;
  action: string;
  entity: string;
  entityId: string;
  diff: Record<string, { from: unknown; to: unknown }> | null;
  ip: string | null;
  createdAt: string;
}

export interface EscalationStepDto {
  delayMinutes: number;
  targetType: 'user' | 'schedule';
  targetUser: UserSummary | null;
}

export interface OnCallScheduleDto {
  id: string;
  name: string;
  team: TeamSummary;
  timezone: string;
  rotation: { users: UserSummary[]; shiftLengthHours: number; startsAt: string };
  overrides: { user: UserSummary; from: string; to: string }[];
  escalationPolicy: EscalationStepDto[];
  createdAt: string;
  updatedAt: string;
}

/** Who is on call for a team at a moment, and until when. */
export interface OnCallNowDto {
  team: TeamSummary;
  scheduleId: string | null;
  user: UserSummary | null;
  /** Whether an override, rather than the rotation, put them on call. */
  override: boolean;
  /** When this person's shift (or override) ends; null if nobody is on call. */
  until: string | null;
}

export interface AlertDto {
  id: string;
  source: AlertSource;
  dedupKey: string;
  status: AlertStatus;
  title: string;
  severity: Severity;
  service: string;
  incident: string | null;
  /** How many times the sender has posted it. */
  occurrences: number;
  firstSeenAt: string;
  lastSeenAt: string;
}

/** Single-item responses are wrapped the same way lists are: `{ data }`. */
export interface ItemResponse<T> {
  data: T;
}

/** Stable, machine-readable error codes. The web app keys its messages on these. */
export const ERROR_CODES = [
  'VALIDATION_ERROR',
  'UNAUTHORIZED',
  'TOKEN_EXPIRED',
  'FORBIDDEN',
  'NOT_FOUND',
  'CONFLICT',
  'INVALID_TRANSITION',
  'RATE_LIMITED',
  'INVALID_SIGNATURE',
  'INTERNAL_ERROR',
] as const;
export type ErrorCode = (typeof ERROR_CODES)[number];

export interface ApiErrorDetail {
  path: string;
  message: string;
}

/** Shape of every error response the API sends. */
export interface ApiErrorBody {
  error: {
    code: ErrorCode;
    message: string;
    details: ApiErrorDetail[];
    requestId?: string;
  };
}

export interface PageMeta {
  page: number;
  limit: number;
  total: number;
}

/** Shape of every list response the API sends. */
export interface Paginated<T> {
  data: T[];
  meta: PageMeta;
}

/** Socket.io event names sent from the API to browsers. */
export const REALTIME_EVENTS = {
  incidentCreated: 'incident:created',
  incidentUpdated: 'incident:updated',
  timelineAdded: 'timeline:added',
  alertReceived: 'alert:received',
  escalationNotice: 'escalation:notice',
} as const;

/** Payloads for each server → browser event. */
export interface RealtimePayloads {
  'incident:created': { incident: IncidentDto };
  'incident:updated': { incident: IncidentDto };
  'timeline:added': { event: TimelineEventDto };
  'alert:received': { incidentId: string | null };
  'escalation:notice': { incident: IncidentDto; level: number };
}
export type RealtimeEvent = (typeof REALTIME_EVENTS)[keyof typeof REALTIME_EVENTS];

/** Socket.io event names sent from browsers to the API. */
export const CLIENT_EVENTS = {
  joinIncident: 'incident:join',
  leaveIncident: 'incident:leave',
} as const;
