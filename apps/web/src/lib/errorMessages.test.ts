import { describe, expect, it } from 'vitest';
import { ApiError } from './apiError';
import { getErrorMessage, getFieldErrors } from './errorMessages';

describe('getErrorMessage', () => {
  it('uses friendly text for technical codes', () => {
    expect(getErrorMessage(new ApiError(0, 'NETWORK_ERROR', 'raw'))).toMatch(/Can't reach/);
    expect(getErrorMessage(new ApiError(500, 'INTERNAL_ERROR', 'raw'))).toMatch(/our side/);
  });

  it("uses the server's message otherwise", () => {
    expect(getErrorMessage(new ApiError(404, 'NOT_FOUND', 'Incident not found'))).toBe(
      'Incident not found',
    );
  });
});

describe('getFieldErrors', () => {
  it('maps validation details to form fields', () => {
    const err = new ApiError(400, 'VALIDATION_ERROR', 'Request validation failed', [
      { path: 'body.email', message: 'Invalid email address' },
      { path: 'body.email', message: 'second message is ignored' },
      { path: 'body.password', message: 'Too short' },
    ]);
    expect(getFieldErrors(err)).toEqual({ email: 'Invalid email address', password: 'Too short' });
  });

  it('is empty for other errors', () => {
    expect(getFieldErrors(new ApiError(403, 'FORBIDDEN', 'no'))).toEqual({});
  });
});
