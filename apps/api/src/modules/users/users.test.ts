import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../../app';
import { bearer, createTestUser, refreshCookie } from '../../test/auth';
import { useTestDatabase } from '../../test/db';
import { AuditLogModel } from '../audit/auditLog.model';
import { seedAdmin } from './seedAdmin';
import { UserModel } from './user.model';

useTestDatabase();
const app = createApp();

describe('GET /users', () => {
  it('lets any signed-in user search active users', async () => {
    const { token } = await createTestUser({ name: 'Grace Hopper' });
    await createTestUser({ name: 'Alan Turing' });
    await createTestUser({ name: 'Gone Person', isActive: false });

    const all = await request(app).get('/api/v1/users').set(bearer(token));
    expect(all.status).toBe(200);
    expect(all.body.meta).toEqual({ page: 1, limit: 20, total: 2 });
    expect(all.body.data.map((u: { name: string }) => u.name)).toEqual([
      'Alan Turing',
      'Grace Hopper',
    ]);

    const search = await request(app).get('/api/v1/users?q=grace').set(bearer(token));
    expect(search.body.data).toHaveLength(1);
  });

  it('treats search text literally', async () => {
    const { token } = await createTestUser();
    const res = await request(app).get('/api/v1/users?q=.*').set(bearer(token));
    expect(res.body.data).toHaveLength(0);
  });

  it('shows deactivated users to admins only', async () => {
    const member = await createTestUser();
    const admin = await createTestUser({ globalRole: 'admin' });
    await createTestUser({ isActive: false });

    const asMember = await request(app)
      .get('/api/v1/users?includeInactive=true')
      .set(bearer(member.token));
    const asAdmin = await request(app)
      .get('/api/v1/users?includeInactive=true')
      .set(bearer(admin.token));
    expect(asMember.body.meta.total).toBe(2);
    expect(asAdmin.body.meta.total).toBe(3);
  });

  it('requires sign-in', async () => {
    expect((await request(app).get('/api/v1/users')).status).toBe(401);
  });
});

describe('GET /users/:id', () => {
  it('returns 400 for a malformed id and 404 for an unknown one', async () => {
    const { token } = await createTestUser();
    const bad = await request(app).get('/api/v1/users/not-an-id').set(bearer(token));
    expect(bad.status).toBe(400);
    const missing = await request(app)
      .get('/api/v1/users/64b7f0c2a1b2c3d4e5f60718')
      .set(bearer(token));
    expect(missing.status).toBe(404);
  });
});

describe('POST /users', () => {
  const body = { name: 'New Person', email: 'new@example.com', password: 'password1234' };

  it('is admin-only', async () => {
    const { token } = await createTestUser();
    const res = await request(app).post('/api/v1/users').set(bearer(token)).send(body);
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
  });

  it('creates a user with the chosen role and audits it', async () => {
    const admin = await createTestUser({ globalRole: 'admin' });
    const res = await request(app)
      .post('/api/v1/users')
      .set(bearer(admin.token))
      .send({ ...body, globalRole: 'admin' });

    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({ email: 'new@example.com', globalRole: 'admin' });
    const audit = await AuditLogModel.findOne({ action: 'user.created' });
    expect(String(audit?.actor)).toBe(admin.id);

    const dup = await request(app).post('/api/v1/users').set(bearer(admin.token)).send(body);
    expect(dup.status).toBe(409);
  });
});

describe('PATCH /users/:id', () => {
  it('deactivating a user ends their sessions and is audited', async () => {
    const admin = await createTestUser({ globalRole: 'admin' });
    const target = await createTestUser();
    const login = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: target.user.email, password: target.password });

    const res = await request(app)
      .patch(`/api/v1/users/${target.id}`)
      .set(bearer(admin.token))
      .send({ isActive: false });
    expect(res.status).toBe(200);
    expect(res.body.data.isActive).toBe(false);

    const refresh = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', refreshCookie(login));
    expect(refresh.status).toBe(401);

    const audit = await AuditLogModel.findOne({ action: 'user.updated' });
    expect(audit?.diff).toEqual({ isActive: { from: true, to: false } });
  });

  it("stops admins locking themselves out", async () => {
    const admin = await createTestUser({ globalRole: 'admin' });
    const deactivate = await request(app)
      .patch(`/api/v1/users/${admin.id}`)
      .set(bearer(admin.token))
      .send({ isActive: false });
    const demote = await request(app)
      .patch(`/api/v1/users/${admin.id}`)
      .set(bearer(admin.token))
      .send({ globalRole: 'member' });
    expect(deactivate.status).toBe(409);
    expect(demote.status).toBe(409);
  });

  it('is admin-only', async () => {
    const member = await createTestUser();
    const other = await createTestUser();
    const res = await request(app)
      .patch(`/api/v1/users/${other.id}`)
      .set(bearer(member.token))
      .send({ name: 'Renamed' });
    expect(res.status).toBe(403);
  });
});

describe('seedAdmin', () => {
  const input = { name: 'Admin', email: 'admin@example.com', password: 'password1234' };

  it('creates the admin once and is safe to re-run', async () => {
    expect(await seedAdmin(input)).toBe('created');
    expect(await seedAdmin(input)).toBe('unchanged');
    expect(await UserModel.countDocuments({ email: input.email, globalRole: 'admin' })).toBe(1);
  });

  it('refuses to take over an existing account unless told to', async () => {
    await createTestUser({ email: input.email });
    expect(await seedAdmin(input)).toBe('refused');
    expect((await UserModel.findOne({ email: input.email }))?.globalRole).toBe('member');
  });

  it('when told to, promotes the account, resets its password and ends its sessions', async () => {
    const existing = await createTestUser({ email: input.email, password: 'squatter12345' });
    const squatter = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: input.email, password: existing.password });
    expect(squatter.status).toBe(200);

    expect(await seedAdmin(input, { promoteExisting: true })).toBe('promoted');

    const oldPassword = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: input.email, password: existing.password });
    expect(oldPassword.status).toBe(401);
    const oldSession = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', refreshCookie(squatter));
    expect(oldSession.status).toBe(401);

    const login = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: input.email, password: input.password });
    expect(login.status).toBe(200);
    expect(login.body.user.globalRole).toBe('admin');
  });
});
