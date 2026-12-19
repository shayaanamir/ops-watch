import type { GlobalRole } from './constants';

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
export type RealtimeEvent = (typeof REALTIME_EVENTS)[keyof typeof REALTIME_EVENTS];

/** Socket.io event names sent from browsers to the API. */
export const CLIENT_EVENTS = {
  joinIncident: 'incident:join',
  leaveIncident: 'incident:leave',
} as const;
