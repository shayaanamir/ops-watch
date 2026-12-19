import express, { type RequestHandler } from 'express';
import mongoose from 'mongoose';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { requestId } from '../middleware/requestId';
import { NotFoundError } from './AppError';
import { errorHandler } from './errorHandler';
import { notFound } from './notFound';

const Thing = mongoose.model(
  'ErrorHandlerTestThing',
  new mongoose.Schema({ name: { type: String, required: true } }),
);

function appThrowing(handler: RequestHandler) {
  const app = express();
  app.use(requestId);
  app.use(express.json());
  app.all('/t', handler);
  app.use(notFound);
  app.use(errorHandler);
  return app;
}

const throwing =
  (err: unknown): RequestHandler =>
  () => {
    throw err;
  };

describe('errorHandler', () => {
  it('sends AppErrors in the standard shape with the request id', async () => {
    const res = await request(appThrowing(throwing(new NotFoundError('Incident not found')))).get(
      '/t',
    );
    expect(res.status).toBe(404);
    expect(res.body).toEqual({
      error: {
        code: 'NOT_FOUND',
        message: 'Incident not found',
        details: [],
        requestId: res.headers['x-request-id'],
      },
    });
  });

  it('honours a well-formed incoming X-Request-Id', async () => {
    const res = await request(appThrowing(throwing(new NotFoundError())))
      .get('/t')
      .set('X-Request-Id', 'lb-abc-123');
    expect(res.headers['x-request-id']).toBe('lb-abc-123');
    expect(res.body.error.requestId).toBe('lb-abc-123');
  });

  it('maps zod errors to 400 with field details', async () => {
    const res = await request(
      appThrowing(() => {
        z.object({ email: z.string() }).parse({});
      }),
    ).get('/t');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.details[0].path).toBe('email');
  });

  it('maps Mongoose validation errors to 400', async () => {
    const err = new Thing({}).validateSync();
    const res = await request(appThrowing(throwing(err))).get('/t');
    expect(res.status).toBe(400);
    expect(res.body.error.details).toEqual([{ path: 'name', message: expect.any(String) }]);
  });

  it('maps Mongoose cast errors to 400', async () => {
    const err = new mongoose.Error.CastError('ObjectId', 'not-an-id', 'team');
    const res = await request(appThrowing(throwing(err))).get('/t');
    expect(res.status).toBe(400);
    expect(res.body.error.message).toBe('Invalid value for team');
  });

  it('maps duplicate keys to 409 naming the field', async () => {
    const err = Object.assign(new Error('E11000 duplicate key'), {
      code: 11000,
      keyValue: { email: 'a@b.co' },
    });
    const res = await request(appThrowing(throwing(err))).get('/t');
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('CONFLICT');
    expect(res.body.error.details).toEqual([{ path: 'email', message: 'Already in use' }]);
  });

  it('maps an expired JWT to 401 TOKEN_EXPIRED', async () => {
    const err = Object.assign(new Error('jwt expired'), { name: 'TokenExpiredError' });
    const res = await request(appThrowing(throwing(err))).get('/t');
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('TOKEN_EXPIRED');
  });

  it('hides the details of unexpected errors', async () => {
    const res = await request(appThrowing(throwing(new Error('db password is hunter2')))).get(
      '/t',
    );
    expect(res.status).toBe(500);
    expect(res.body.error).toMatchObject({ code: 'INTERNAL_ERROR', message: 'Something went wrong' });
    expect(JSON.stringify(res.body)).not.toContain('hunter2');
  });

  it('catches rejected promises from async handlers', async () => {
    const res = await request(
      appThrowing(async () => {
        await Promise.resolve();
        throw new NotFoundError('async miss');
      }),
    ).get('/t');
    expect(res.status).toBe(404);
    expect(res.body.error.message).toBe('async miss');
  });

  it('reports malformed JSON as a 400', async () => {
    const res = await request(appThrowing((_req, res) => res.json({})))
      .post('/t')
      .set('Content-Type', 'application/json')
      .send('{"oops":');
    expect(res.status).toBe(400);
    expect(res.body.error.message).toBe('Malformed JSON body');
  });

  it('reports unknown routes as 404', async () => {
    const res = await request(appThrowing(throwing(new Error()))).get('/nope');
    expect(res.status).toBe(404);
    expect(res.body.error.message).toBe('Route GET /nope not found');
  });
});
