import type { ApiErrorBody } from '@opswatch/shared';
import type { ErrorRequestHandler } from 'express';
import mongoose from 'mongoose';
import { ZodError } from 'zod';
import { logger } from '../config/logger';
import { AppError, ConflictError, UnauthorizedError, ValidationError } from './AppError';

const INTERNAL_MESSAGE = 'Something went wrong';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

/**
 * Converts errors the API knows about, including ones raised by libraries, into AppErrors.
 * Returns null for anything unexpected, which becomes a generic 500.
 */
export function toAppError(err: unknown): AppError | null {
  if (err instanceof AppError) return err;

  if (err instanceof ZodError) {
    return new ValidationError(
      undefined,
      err.issues.map((i) => ({ path: i.path.map(String).join('.'), message: i.message })),
    );
  }

  if (err instanceof mongoose.Error.ValidationError) {
    return new ValidationError(
      undefined,
      Object.values(err.errors).map((e) => ({ path: e.path, message: e.message })),
    );
  }

  if (err instanceof mongoose.Error.CastError) {
    return new ValidationError(`Invalid value for ${err.path}`, [
      { path: err.path, message: 'Invalid value' },
    ]);
  }

  if (isRecord(err)) {
    // MongoDB duplicate key
    if (err.code === 11000) {
      const fields = isRecord(err.keyValue) ? Object.keys(err.keyValue) : [];
      return new ConflictError(
        fields.length ? `A record with this ${fields.join(', ')} already exists` : 'Duplicate record',
        fields.map((f) => ({ path: f, message: 'Already in use' })),
      );
    }
    // jsonwebtoken
    if (err.name === 'TokenExpiredError') {
      return new UnauthorizedError('Access token expired', 'TOKEN_EXPIRED');
    }
    if (err.name === 'JsonWebTokenError' || err.name === 'NotBeforeError') {
      return new UnauthorizedError('Invalid access token');
    }
    // express.json()
    if (err.type === 'entity.parse.failed') return new ValidationError('Malformed JSON body');
    if (err.type === 'entity.too.large') {
      return new AppError(413, 'VALIDATION_ERROR', 'Request body is too large');
    }
  }

  return null;
}

/** Last middleware: every error leaves the API in the same shape. */
export const errorHandler: ErrorRequestHandler = (err, req, res, next) => {
  if (res.headersSent) {
    next(err);
    return;
  }

  const appError = toAppError(err);
  const log = req.log ?? logger;

  if (appError && appError.status < 500) {
    log.warn({ code: appError.code, details: appError.details }, appError.message);
  } else {
    log.error({ err }, 'Unhandled error');
  }

  const body: ApiErrorBody = {
    error: {
      code: appError?.code ?? 'INTERNAL_ERROR',
      message: appError && appError.status < 500 ? appError.message : INTERNAL_MESSAGE,
      details: appError?.details ?? [],
      requestId: req.requestId,
    },
  };
  res.status(appError?.status ?? 500).json(body);
};
