import type { ApiErrorDetail } from '@opswatch/shared';
import type { RequestHandler } from 'express';
import type { ZodType } from 'zod';
import { ValidationError } from '../errors/AppError';

interface RequestSchemas {
  params?: ZodType;
  query?: ZodType;
  body?: ZodType;
}

/**
 * Validates and replaces req.params, req.query and req.body with their parsed values
 * (defaults applied, strings coerced). All problems are reported together, each path
 * prefixed with where it came from, e.g. `body.email`.
 */
export function validate(schemas: RequestSchemas): RequestHandler {
  return (req, _res, next) => {
    const details: ApiErrorDetail[] = [];
    const parsed: Partial<Record<keyof RequestSchemas, unknown>> = {};

    for (const key of ['params', 'query', 'body'] as const) {
      const schema = schemas[key];
      if (!schema) continue;
      const result = schema.safeParse(req[key] ?? {});
      if (result.success) {
        parsed[key] = result.data;
      } else {
        for (const issue of result.error.issues) {
          details.push({
            path: [key, ...issue.path.map(String)].join('.'),
            message: issue.message,
          });
        }
      }
    }

    if (details.length > 0) {
      next(new ValidationError(undefined, details));
      return;
    }

    if ('params' in parsed) req.params = parsed.params as typeof req.params;
    if ('body' in parsed) req.body = parsed.body;
    // Express 5 exposes req.query as a getter, so shadow it with the parsed value.
    if ('query' in parsed) {
      Object.defineProperty(req, 'query', {
        value: parsed.query,
        writable: true,
        configurable: true,
        enumerable: true,
      });
    }
    next();
  };
}
