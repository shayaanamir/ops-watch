import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../../app';
import { bearer, createTestUser } from '../../test/auth';
import { useTestDatabase } from '../../test/db';
import { AuditLogModel } from '../audit/auditLog.model';
import { ServiceModel } from '../services/service.model';

useTestDatabase();
const app = createApp();

async function setup() {
  const owner = await createTestUser({ name: 'Olivia Owner' });
  const responder = await createTestUser({ name: 'Rita Responder' });
  const outsider = await createTestUser({ name: 'Oscar Outsider' });
  const admin = await createTestUser({ name: 'Ada Admin', globalRole: 'admin' });

  const created = await request(app)
    .post('/api/v1/teams')
    .set(bearer(owner.token))
    .send({ name: 'Platform', slug: 'Platform', description: 'Core infrastructure' });
  const teamId: string = created.body.data.id;

  await request(app)
    .post(`/api/v1/teams/${teamId}/members`)
    .set(bearer(owner.token))
    .send({ user: responder.id, role: 'responder' });

  return { owner, responder, outsider, admin, teamId, created };
}

describe('creating and reading teams', () => {
  it('makes the creator the owner and normalises the slug', async () => {
    const { created, owner } = await setup();
    expect(created.status).toBe(201);
    expect(created.body.data).toMatchObject({ name: 'Platform', slug: 'platform' });
    expect(created.body.data.members[0]).toMatchObject({
      user: { id: owner.id, name: 'Olivia Owner' },
      role: 'owner',
    });
    expect(await AuditLogModel.countDocuments({ action: 'team.created' })).toBe(1);
  });

  it('rejects a duplicate slug', async () => {
    const { owner } = await setup();
    const res = await request(app)
      .post('/api/v1/teams')
      .set(bearer(owner.token))
      .send({ name: 'Other', slug: 'platform' });
    expect(res.status).toBe(409);
  });

  it('lists teams for everyone, filtered by search or membership', async () => {
    const { outsider, responder } = await setup();
    await request(app)
      .post('/api/v1/teams')
      .set(bearer(outsider.token))
      .send({ name: 'Payments', slug: 'payments' });

    const all = await request(app).get('/api/v1/teams').set(bearer(responder.token));
    expect(all.body.data.map((t: { name: string }) => t.name)).toEqual(['Payments', 'Platform']);

    const mine = await request(app).get('/api/v1/teams?mine=true').set(bearer(responder.token));
    expect(mine.body.data.map((t: { name: string }) => t.name)).toEqual(['Platform']);

    const search = await request(app).get('/api/v1/teams?q=pay').set(bearer(responder.token));
    expect(search.body.meta.total).toBe(1);
  });

  it('returns 404 for an unknown team', async () => {
    const { owner } = await setup();
    const res = await request(app)
      .get('/api/v1/teams/64b7f0c2a1b2c3d4e5f60718')
      .set(bearer(owner.token));
    expect(res.status).toBe(404);
  });
});

describe('editing and deleting teams', () => {
  it('lets owners and admins edit, but not responders or outsiders', async () => {
    const { owner, responder, outsider, admin, teamId } = await setup();
    const patch = (token: string, name: string) =>
      request(app).patch(`/api/v1/teams/${teamId}`).set(bearer(token)).send({ name });

    expect((await patch(responder.token, 'X')).status).toBe(403);
    expect((await patch(outsider.token, 'X')).status).toBe(403);
    expect((await patch(owner.token, 'Platform Eng')).status).toBe(200);
    expect((await patch(admin.token, 'Platform Engineering')).status).toBe(200);

    const audits = await AuditLogModel.find({ action: 'team.updated' }).sort({ createdAt: 1 });
    expect(audits.map((a) => a.diff)).toEqual([
      { name: { from: 'Platform', to: 'Platform Eng' } },
      { name: { from: 'Platform Eng', to: 'Platform Engineering' } },
    ]);
  });

  it('can clear the description with null', async () => {
    const { owner, teamId } = await setup();
    const res = await request(app)
      .patch(`/api/v1/teams/${teamId}`)
      .set(bearer(owner.token))
      .send({ description: null });
    expect(res.body.data.description).toBeNull();
  });

  it('refuses to delete a team that still has services', async () => {
    const { owner, teamId } = await setup();
    await ServiceModel.create({ name: 'api-gateway', team: teamId });

    const blocked = await request(app).delete(`/api/v1/teams/${teamId}`).set(bearer(owner.token));
    expect(blocked.status).toBe(409);

    await ServiceModel.deleteMany({});
    const ok = await request(app).delete(`/api/v1/teams/${teamId}`).set(bearer(owner.token));
    expect(ok.status).toBe(204);
  });
});

describe('team members', () => {
  it('lets owners add active users, once', async () => {
    const { owner, outsider, teamId } = await setup();
    const add = () =>
      request(app)
        .post(`/api/v1/teams/${teamId}/members`)
        .set(bearer(owner.token))
        .send({ user: outsider.id });

    const first = await add();
    expect(first.status).toBe(201);
    expect(first.body.data.members).toHaveLength(3);
    expect((await add()).status).toBe(409);
  });

  it('refuses unknown or deactivated users', async () => {
    const { owner, teamId } = await setup();
    const inactive = await createTestUser({ isActive: false });
    const res = await request(app)
      .post(`/api/v1/teams/${teamId}/members`)
      .set(bearer(owner.token))
      .send({ user: inactive.id });
    expect(res.status).toBe(404);
  });

  it('does not let responders manage members', async () => {
    const { responder, outsider, teamId } = await setup();
    const res = await request(app)
      .post(`/api/v1/teams/${teamId}/members`)
      .set(bearer(responder.token))
      .send({ user: outsider.id });
    expect(res.status).toBe(403);
  });

  it('changes roles but never leaves a team without an owner', async () => {
    const { owner, responder, teamId } = await setup();
    const setRole = (userId: string, role: string) =>
      request(app)
        .patch(`/api/v1/teams/${teamId}/members/${userId}`)
        .set(bearer(owner.token))
        .send({ role });

    expect((await setRole(owner.id, 'responder')).status).toBe(409);
    expect((await setRole(responder.id, 'owner')).status).toBe(200);
    // Now there are two owners, so the original owner can step down.
    const stepDown = await setRole(owner.id, 'viewer');
    expect(stepDown.status).toBe(200);
    expect(
      stepDown.body.data.members.find((m: { user: { id: string } }) => m.user.id === owner.id)
        .role,
    ).toBe('viewer');
  });

  it('lets members leave, owners remove others, and protects the last owner', async () => {
    const { owner, responder, outsider, teamId } = await setup();
    await request(app)
      .post(`/api/v1/teams/${teamId}/members`)
      .set(bearer(owner.token))
      .send({ user: outsider.id, role: 'viewer' });

    // A responder can't remove someone else...
    const notAllowed = await request(app)
      .delete(`/api/v1/teams/${teamId}/members/${outsider.id}`)
      .set(bearer(responder.token));
    expect(notAllowed.status).toBe(403);

    // ...but can leave.
    const leave = await request(app)
      .delete(`/api/v1/teams/${teamId}/members/${responder.id}`)
      .set(bearer(responder.token));
    expect(leave.status).toBe(200);

    const removed = await request(app)
      .delete(`/api/v1/teams/${teamId}/members/${outsider.id}`)
      .set(bearer(owner.token));
    expect(removed.body.data.members).toHaveLength(1);

    const lastOwner = await request(app)
      .delete(`/api/v1/teams/${teamId}/members/${owner.id}`)
      .set(bearer(owner.token));
    expect(lastOwner.status).toBe(409);
  });
});
