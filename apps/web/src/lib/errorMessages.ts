import { toApiError, type ClientErrorCode } from './apiError';

/** Messages for errors whose server text is not meant for end users. */
const FRIENDLY: Partial<Record<ClientErrorCode, string>> = {
  NETWORK_ERROR: "Can't reach the OpsWatch server. Check your connection and try again.",
  INTERNAL_ERROR: 'Something went wrong on our side. Please try again.',
  RATE_LIMITED: 'Too many requests. Wait a moment and try again.',
  FORBIDDEN: "You don't have permission to do that.",
  TOKEN_EXPIRED: 'Your session has expired. Please log in again.',
};

/** One line suitable for a toast. */
export function getErrorMessage(err: unknown): string {
  const apiError = toApiError(err);
  return FRIENDLY[apiError.code] ?? apiError.message;
}

/**
 * Field errors for a form, keyed by field name with the `body.` prefix removed,
 * e.g. `{ email: 'Invalid email address' }`.
 */
export function getFieldErrors(err: unknown): Record<string, string> {
  const apiError = toApiError(err);
  if (apiError.code !== 'VALIDATION_ERROR') return {};
  const fields: Record<string, string> = {};
  for (const detail of apiError.details) {
    const field = detail.path.replace(/^body\./, '');
    fields[field] ??= detail.message;
  }
  return fields;
}
