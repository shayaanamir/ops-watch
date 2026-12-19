import express from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { errorHandler } from '../errors/errorHandler';
import { requestId } from './requestId';
import { validate } from './validate';

const app = express();
app.use(requestId);
app.use(express.json());
app.post(
  '/items/:id',
  validate({
    params: z.object({ id: z.string().regex(/^\d+$/) }),
    query: z.object({ page: z.coerce.number().int().min(1).default(1) }),
    body: z.object({ name: z.string().trim().min(1), count: z.coerce.number().int() }),
  }),
  (req, res) => {
    res.json({ params: req.params, query: req.query, body: req.body });
  },
);
app.use(errorHandler);

describe('validate', () => {
  it('replaces params, query and body with parsed values', async () => {
    const res = await request(app).post('/items/42').send({ name: '  widget ', count: '3' });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      params: { id: '42' },
      query: { page: 1 },
      body: { name: 'widget', count: 3 },
    });
  });

  it('reports every problem with its location', async () => {
    const res = await request(app).post('/items/abc?page=0').send({ name: '' });
    expect(res.status).toBe(400);
    const paths = res.body.error.details.map((d: { path: string }) => d.path).sort();
    expect(paths).toEqual(['body.count', 'body.name', 'params.id', 'query.page']);
  });
});
