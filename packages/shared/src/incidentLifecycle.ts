import { INCIDENT_STATUSES, type IncidentStatus } from './constants';

/**
 * Incident lifecycle rules, the single source of truth for both API and UI.
 *
 *   triggered → acknowledged → investigating → identified → monitoring → resolved
 *
 * - Any forward move is allowed, including skipping steps (e.g. triggered → resolved).
 * - Between the working states (acknowledged … monitoring) responders may also step back,
 *   e.g. monitoring → investigating when a fix does not hold.
 * - Nothing returns to `triggered`, and `resolved` is final.
 */
export function canTransition(from: IncidentStatus, to: IncidentStatus): boolean {
  if (from === to) return false;
  if (from === 'resolved') return false;
  if (to === 'triggered') return false;
  return true;
}

/** Statuses an incident in `from` may move to, in lifecycle order. */
export function nextStatuses(from: IncidentStatus): IncidentStatus[] {
  return INCIDENT_STATUSES.filter((to) => canTransition(from, to));
}

export function isOpenStatus(status: IncidentStatus): boolean {
  return status !== 'resolved';
}
