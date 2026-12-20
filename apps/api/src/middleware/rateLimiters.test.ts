import express from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { errorHandler } from '../errors/errorHandler';
import { createLoginEmailLimiter } from './rateLimiters';

/** A login stand-in: the password "right" succeeds, anything else fails. */
function loginApp() {
  const app = express();
  app.use(express.json());
  // Limits are skipped in tests by default; this one is under test.
  app.post('/login', createLoginEmailLimiter({ skip: () => false }), (req, res) => {
    res.status(req.body.password === 'right' ? 200 : 401).end();
  });
  app.use(errorHandler);
  return app;
}

describe('login limit per email', () => {
  it('blocks an account after 10 failures from any IP, without affecting other accounts', async () => {
    const app = loginApp();
    for (let i = 0; i < 10; i++) {
      // Different spellings of one address count as one account.
      const email = i % 2 ? 'Victim@Example.com ' : 'victim@example.com';
      expect((await request(app).post('/login').send({ email, password: 'guess' })).status).toBe(
        401,
      );
    }
    const blocked = await request(app)
      .post('/login')
      .send({ email: 'victim@example.com', password: 'right' });
    expect(blocked.status).toBe(429);

    const other = await request(app)
      .post('/login')
      .send({ email: 'someone@example.com', password: 'right' });
    expect(other.status).toBe(200);
  });

  it('does not count successful logins', async () => {
    const app = loginApp();
    for (let i = 0; i < 12; i++) {
      const res = await request(app)
        .post('/login')
        .send({ email: 'busy@example.com', password: 'right' });
      expect(res.status).toBe(200);
    }
  });
});
