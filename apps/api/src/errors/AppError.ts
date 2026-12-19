import type { ApiErrorDetail, ErrorCode } from '@opswatch/shared';

/**
 * An error the API expects and knows how to describe to the client.
 * Services throw these; the central error handler turns them into responses.
 */
export class AppError extends Error {
  readonly status: number;
  readonly code: ErrorCode;
  readonly details: ApiErrorDetail[];

  constructor(status: number, code: ErrorCode, message: string, details: ApiErrorDetail[] = []) {
    super(message);
    this.name = new.target.name;
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export class ValidationError extends AppError {
  constructor(message = 'Request validation failed', details: ApiErrorDetail[] = []) {
    super(400, 'VALIDATION_ERROR', message, details);
  }
}

export class UnauthorizedError extends AppError {
  constructor(
    message = 'Authentication required',
    code: Extract<ErrorCode, 'UNAUTHORIZED' | 'TOKEN_EXPIRED'> = 'UNAUTHORIZED',
  ) {
    super(401, code, message);
  }
}

export class ForbiddenError extends AppError {
  constructor(message = 'You do not have permission to do this') {
    super(403, 'FORBIDDEN', message);
  }
}

export class NotFoundError extends AppError {
  constructor(message = 'Resource not found') {
    super(404, 'NOT_FOUND', message);
  }
}

export class ConflictError extends AppError {
  constructor(message = 'Conflict', details: ApiErrorDetail[] = []) {
    super(409, 'CONFLICT', message, details);
  }
}

export class InvalidTransitionError extends AppError {
  constructor(message: string) {
    super(422, 'INVALID_TRANSITION', message);
  }
}

export class RateLimitError extends AppError {
  constructor(message = 'Too many requests, please try again later') {
    super(429, 'RATE_LIMITED', message);
  }
}

export class InvalidSignatureError extends AppError {
  constructor(message = 'Invalid or missing webhook signature') {
    super(401, 'INVALID_SIGNATURE', message);
  }
}
