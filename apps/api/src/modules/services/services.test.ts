import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../../app';
import { bearer, createTestUser } from '../../test/auth';
import { useTestDatabase } from '../../test/db';
import { AuditLogModel } from '../audit/auditLog.model';
import { TeamModel } from '../teams/team.model';

useTestDatabase();
const app = createApp();

async function setup() {
  const owner = await createTestUser();
  const responder = await createTestUser();
  const viewer = await createTestUser();
  const outsider = await createTestUser();
  const admin = await createTestUser({ globalRole: 'admin' });
  const team = await TeamModel.create({
    name: 'Platform',
    slug: 'platform',
    members: [
      { user: owner.user._id, role: 'owner' },
      { user: responder.user._id, role: 'responder' },
      { user: viewer.user._id, role: 'viewer' },
    ],
  });
  const otherTeam = await TeamModel.create({
    name: 'Payments',
    slug: 'payments',
    members: [{ user: outsider.user._id, role: 'owner' }],
  });
  return {
    owner,
    responder,
    viewer,
    outsider,
    admin,
    teamId: team.id as string,
    otherTeamId: otherTeam.id as string,
  };
}

async function createService(token: string, body: Record<string, unknown>) {
  return request(app).post('/api/v1/services').set(bearer(token)).send(body);
}

describe('creating services', () => {
  it('lets team owners create services with defaults', async () => {
    const { owner, teamId } = await setup();
    const res = await createService(owner.token, {
      name: 'api-gateway',
      team: teamId,
      runbookUrl: 'https://runbooks.example.com/api-gateway',
    });
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({
      name: 'api-gateway',
      team: { id: teamId, name: 'Platform', slug: 'platform' },
      tier: 'tier2',
      status: 'operational',
      description: null,
    });
    expect(await AuditLogModel.countDocuments({ action: 'service.created' })).toBe(1);
  });

  it("refuses non-owners, including another team's owner, but allows admins", async () => {
    const { responder, outsider, admin, teamId } = await setup();
    expect((await createService(responder.token, { name: 'a', team: teamId })).status).toBe(403);
    expect((await createService(outsider.token, { name: 'b', team: teamId })).status).toBe(403);
    expect((await createService(admin.token, { name: 'c', team: teamId })).status).toBe(201);
  });

  it('keeps names unique across teams, ignoring case', async () => {
    const { owner, outsider, teamId, otherTeamId } = await setup();
    await createService(owner.token, { name: 'Checkout', team: teamId });
    const clash = await createService(outsider.token, { name: 'checkout', team: otherTeamId });
    expect(clash.status).toBe(409);
  });

  it('only accepts http(s) runbook links', async () => {
    const { owner, teamId } = await setup();
    const res = await createService(owner.token, {
      name: 'svc',
      team: teamId,
      runbookUrl: 'javascript:alert(1)',
    });
    expect(res.status).toBe(400);
    expect(res.body.error.details[0].path).toBe('body.runbookUrl');
  });

  it('returns 404 when the team does not exist', async () => {
    const { admin } = await setup();
    const res = await createService(admin.token, {
      name: 'svc',
      team: '64b7f0c2a1b2c3d4e5f60718',
    });
    expect(res.status).toBe(404);
  });
});

describe('updating services', () => {
  async function withService() {
    const ctx = await setup();
    const res = await createService(ctx.owner.token, {
      name: 'api-gateway',
      team: ctx.teamId,
      tier: 'tier1',
    });
    return { ...ctx, serviceId: res.body.data.id as string };
  }

  const patch = (id: string, token: string, body: Record<string, unknown>) =>
    request(app).patch(`/api/v1/services/${id}`).set(bearer(token)).send(body);

  it('lets responders change only the status', async () => {
    const { responder, serviceId } = await withService();
    const status = await patch(serviceId, responder.token, { status: 'degraded' });
    expect(status.status).toBe(200);
    expect(status.body.data.status).toBe('degraded');

    const rename = await patch(serviceId, responder.token, { name: 'renamed' });
    expect(rename.status).toBe(403);
  });

  it('does not let viewers or outsiders change anything', async () => {
    const { viewer, outsider, serviceId } = await withService();
    expect((await patch(serviceId, viewer.token, { status: 'outage' })).status).toBe(403);
    expect((await patch(serviceId, outsider.token, { status: 'outage' })).status).toBe(403);
  });

  it('leaves fields that were not sent untouched', async () => {
    const { owner, serviceId } = await withService();
    const res = await patch(serviceId, owner.token, { description: 'Edge routing' });
    expect(res.body.data).toMatchObject({ tier: 'tier1', status: 'operational' });
  });

  it('clears optional fields with null and audits the change', async () => {
    const { owner, serviceId } = await withService();
    await patch(serviceId, owner.token, { runbookUrl: 'https://runbooks.example.com/x' });
    const res = await patch(serviceId, owner.token, { runbookUrl: null });
    expect(res.body.data.runbookUrl).toBeNull();

    const last = await AuditLogModel.findOne({ action: 'service.updated' }).sort({ _id: -1 });
    expect(last?.diff).toEqual({
      runbookUrl: { from: 'https://runbooks.example.com/x', to: null },
    });
  });
});

describe('listing and deleting services', () => {
  it('filters by team, status and name, with paging', async () => {
    const { owner, outsider, teamId, otherTeamId } = await setup();
    await createService(owner.token, { name: 'api-gateway', team: teamId });
    await createService(owner.token, { name: 'auth', team: teamId, status: 'outage' });
    await createService(outsider.token, { name: 'billing', team: otherTeamId });

    const list = (query: string) =>
      request(app).get(`/api/v1/services${query}`).set(bearer(owner.token));

    expect((await list('')).body.meta.total).toBe(3);
    expect((await list(`?team=${teamId}`)).body.meta.total).toBe(2);
    expect((await list('?status=outage')).body.data[0].name).toBe('auth');
    expect((await list('?q=BILL')).body.data[0].team.name).toBe('Payments');

    const page = await list('?limit=2&page=2');
    expect(page.body.data.map((s: { name: string }) => s.name)).toEqual(['billing']);
    expect(page.body.meta).toEqual({ page: 2, limit: 2, total: 3 });
  });

  it('lets owners delete, not responders', async () => {
    const { owner, responder, teamId } = await setup();
    const created = await createService(owner.token, { name: 'api-gateway', team: teamId });
    const id = created.body.data.id as string;

    const denied = await request(app).delete(`/api/v1/services/${id}`).set(bearer(responder.token));
    expect(denied.status).toBe(403);

    const ok = await request(app).delete(`/api/v1/services/${id}`).set(bearer(owner.token));
    expect(ok.status).toBe(204);
    const gone = await request(app).get(`/api/v1/services/${id}`).set(bearer(owner.token));
    expect(gone.status).toBe(404);
  });
});
