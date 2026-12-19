import type { ApiErrorBody, ApiErrorDetail, ErrorCode } from '@opswatch/shared';
import axios from 'axios';

export type ClientErrorCode = ErrorCode | 'NETWORK_ERROR';

/** Every failed API call surfaces as one of these, whatever went wrong. */
export class ApiError extends Error {
  readonly status: number;
  readonly code: ClientErrorCode;
  readonly details: ApiErrorDetail[];
  readonly requestId?: string;

  constructor(
    status: number,
    code: ClientErrorCode,
    message: string,
    details: ApiErrorDetail[] = [],
    requestId?: string,
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
    this.requestId = requestId;
  }
}

export function toApiError(err: unknown): ApiError {
  if (err instanceof ApiError) return err;
  if (axios.isAxiosError(err)) {
    const body = err.response?.data as Partial<ApiErrorBody> | undefined;
    if (err.response && body?.error) {
      const { code, message, details, requestId } = body.error;
      return new ApiError(err.response.status, code, message, details ?? [], requestId);
    }
    if (err.response) {
      return new ApiError(
        err.response.status,
        'INTERNAL_ERROR',
        `Request failed with status ${err.response.status}`,
      );
    }
    return new ApiError(0, 'NETWORK_ERROR', 'Cannot reach the OpsWatch API');
  }
  return new ApiError(0, 'INTERNAL_ERROR', err instanceof Error ? err.message : 'Unexpected error');
}
