import jwt from 'jsonwebtoken';
import request from 'supertest';
import { afterEach, describe, expect, it } from 'vitest';
import { createApp } from '../../app';
import { env } from '../../config/env';
import { bearer, createTestUser, refreshCookie, refreshSetCookie } from '../../test/auth';
import { useTestDatabase } from '../../test/db';
import { AuditLogModel } from '../audit/auditLog.model';
import { UserModel } from '../users/user.model';
import { RefreshTokenModel } from './refreshToken.model';
import { JWT_AUDIENCE, JWT_ISSUER } from './tokens';

useTestDatabase();
const app = createApp();

const newUser = { name: 'Ada Lovelace', email: 'Ada@Example.com', password: 'analytical1' };

describe('POST /auth/register', () => {
  it('creates a member, returns an access token and sets a locked-down refresh cookie', async () => {
    const res = await request(app).post('/api/v1/auth/register').send(newUser);

    expect(res.status).toBe(201);
    expect(res.body.accessToken).toEqual(expect.any(String));
    expect(res.body.user).toMatchObject({
      name: 'Ada Lovelace',
      email: 'ada@example.com',
      globalRole: 'member',
      isActive: true,
    });
    expect(res.body.user).not.toHaveProperty('passwordHash');

    const cookie = refreshSetCookie(res);
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Strict/i);
    expect(cookie).toMatch(/Path=\/api\/v1\/auth/);

    const stored = await RefreshTokenModel.findOne();
    expect(stored?.tokenHash).not.toBe(refreshCookie(res).split('=')[1]);
    expect(await AuditLogModel.countDocuments({ action: 'user.registered' })).toBe(1);
  });

  it('refuses a duplicate email without saying the email is taken', async () => {
    await request(app).post('/api/v1/auth/register').send(newUser);
    const res = await request(app).post('/api/v1/auth/register').send(newUser);
    expect(res.status).toBe(409);
    expect(res.body.error.message).not.toMatch(/email|exists|in use/i);
    expect(res.body.error.details).toEqual([]);
  });

  it('rejects a weak password', async () => {
    const res = await request(app)
      .post('/api/v1/auth/register')
      .send({ ...newUser, password: 'short' });
    expect(res.status).toBe(400);
    expect(res.body.error.details[0].path).toBe('body.password');
  });

  it('rejects a password longer than the 72 bytes bcrypt reads', async () => {
    // 36 two-byte characters: 36 characters but 72 bytes is fine, one more is not.
    const ok = `a1${'é'.repeat(35)}`;
    expect(Buffer.byteLength(ok)).toBe(72);
    expect(
      (await request(app).post('/api/v1/auth/register').send({ ...newUser, password: ok })).status,
    ).toBe(201);
    const res = await request(app)
      .post('/api/v1/auth/register')
      .send({ ...newUser, email: 'other@example.com', password: `${ok}é` });
    expect(res.status).toBe(400);
    expect(res.body.error.details[0].path).toBe('body.password');
  });

  describe('REGISTRATION_MODE', () => {
    const original = { mode: env.REGISTRATION_MODE, domains: env.REGISTRATION_DOMAINS };
    afterEach(() => {
      env.REGISTRATION_MODE = original.mode;
      env.REGISTRATION_DOMAINS = original.domains;
    });

    it('closed: nobody can sign up', async () => {
      env.REGISTRATION_MODE = 'closed';
      const res = await request(app).post('/api/v1/auth/register').send(newUser);
      expect(res.status).toBe(403);
      expect(await UserModel.countDocuments()).toBe(0);
    });

    it('domain: only addresses at the listed domains can sign up', async () => {
      env.REGISTRATION_MODE = 'domain';
      env.REGISTRATION_DOMAINS = ['example.com'];
      const outsider = await request(app)
        .post('/api/v1/auth/register')
        .send({ ...newUser, email: 'ada@example.com.evil.test' });
      expect(outsider.status).toBe(403);
      const sub = await request(app)
        .post('/api/v1/auth/register')
        .send({ ...newUser, email: 'ada@mail.example.com' });
      expect(sub.status).toBe(403);
      expect((await request(app).post('/api/v1/auth/register').send(newUser)).status).toBe(201);
    });
  });
});

describe('POST /auth/login', () => {
  it('logs in with the right password and records the time', async () => {
    const { user, password } = await createTestUser();
    const res = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: user.email.toUpperCase(), password });

    expect(res.status).toBe(200);
    expect(res.body.user.id).toBe(user.id);
    expect(res.body.user.lastLoginAt).not.toBeNull();
    expect(refreshSetCookie(res)).toBeDefined();
  });

  it('gives the same answer for a wrong password, an unknown email and a deactivated account', async () => {
    const { user } = await createTestUser();
    const inactive = await createTestUser({ isActive: false });

    const attempts = await Promise.all([
      request(app).post('/api/v1/auth/login').send({ email: user.email, password: 'wrong-pass1' }),
      request(app)
        .post('/api/v1/auth/login')
        .send({ email: 'nobody@example.com', password: 'password1234' }),
      request(app)
        .post('/api/v1/auth/login')
        .send({ email: inactive.user.email, password: inactive.password }),
    ]);

    for (const res of attempts) {
      expect(res.status).toBe(401);
      expect(res.body.error).toMatchObject({
        code: 'UNAUTHORIZED',
        message: 'Invalid email or password',
      });
    }
  });
});

describe('GET /auth/me', () => {
  it('returns the signed-in user', async () => {
    const { token, id } = await createTestUser();
    const res = await request(app).get('/api/v1/auth/me').set(bearer(token));
    expect(res.status).toBe(200);
    expect(res.body.user.id).toBe(id);
  });

  it('requires a token', async () => {
    const res = await request(app).get('/api/v1/auth/me');
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
  });

  it('rejects a tampered token', async () => {
    const { token } = await createTestUser();
    const tampered = `${token.slice(0, -2)}xx`;
    const res = await request(app).get('/api/v1/auth/me').set(bearer(tampered));
    expect(res.status).toBe(401);
  });

  it('reports an expired token as TOKEN_EXPIRED so the client knows to refresh', async () => {
    const { id } = await createTestUser();
    const expired = jwt.sign(
      { role: 'member', exp: Math.floor(Date.now() / 1000) - 60 },
      env.JWT_ACCESS_SECRET,
      { subject: id, issuer: JWT_ISSUER, audience: JWT_AUDIENCE },
    );
    const res = await request(app).get('/api/v1/auth/me').set(bearer(expired));
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('TOKEN_EXPIRED');
  });

  it('locks out a deactivated user even with a valid token', async () => {
    const { token, user } = await createTestUser();
    await UserModel.updateOne({ _id: user._id }, { isActive: false });
    const res = await request(app).get('/api/v1/auth/me').set(bearer(token));
    expect(res.status).toBe(401);
  });
});

describe('POST /auth/refresh', () => {
  async function login() {
    const { user, password } = await createTestUser();
    const res = await request(app).post('/api/v1/auth/login').send({ email: user.email, password });
    return { user, cookie: refreshCookie(res) };
  }

  it('rotates the refresh token and issues a new access token', async () => {
    const { cookie: first } = await login();

    const res = await request(app).post('/api/v1/auth/refresh').set('Cookie', first);
    expect(res.status).toBe(200);
    expect(res.body.accessToken).toEqual(expect.any(String));
    const second = refreshCookie(res);
    expect(second).not.toBe(first);

    const again = await request(app).post('/api/v1/auth/refresh').set('Cookie', second);
    expect(again.status).toBe(200);
  });

  it('treats reuse of a rotated token as theft and ends the whole session', async () => {
    const { cookie: first } = await login();
    const rotated = await request(app).post('/api/v1/auth/refresh').set('Cookie', first);
    const second = refreshCookie(rotated);

    const replay = await request(app).post('/api/v1/auth/refresh').set('Cookie', first);
    expect(replay.status).toBe(401);

    // The legitimate holder's newer token is revoked too.
    const legit = await request(app).post('/api/v1/auth/refresh').set('Cookie', second);
    expect(legit.status).toBe(401);
  });

  it('refuses without a cookie and clears a bad one', async () => {
    const none = await request(app).post('/api/v1/auth/refresh');
    expect(none.status).toBe(401);

    const bad = await request(app).post('/api/v1/auth/refresh').set('Cookie', 'ow_refresh=nope');
    expect(bad.status).toBe(401);
    expect(refreshSetCookie(bad)).toMatch(/ow_refresh=;/);
  });

  it('refuses once the user is deactivated', async () => {
    const { user, cookie } = await login();
    await UserModel.updateOne({ _id: user._id }, { isActive: false });
    const res = await request(app).post('/api/v1/auth/refresh').set('Cookie', cookie);
    expect(res.status).toBe(401);
  });
});

describe('POST /auth/logout', () => {
  it('revokes the refresh token and clears the cookie', async () => {
    const { user, password } = await createTestUser();
    const loginRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: user.email, password });
    const cookie = refreshCookie(loginRes);

    const res = await request(app).post('/api/v1/auth/logout').set('Cookie', cookie);
    expect(res.status).toBe(204);
    expect(refreshSetCookie(res)).toMatch(/ow_refresh=;/);

    const after = await request(app).post('/api/v1/auth/refresh').set('Cookie', cookie);
    expect(after.status).toBe(401);
  });

  it('succeeds even without a session', async () => {
    const res = await request(app).post('/api/v1/auth/logout');
    expect(res.status).toBe(204);
  });
});
