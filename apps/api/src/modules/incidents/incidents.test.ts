import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../../app';
import { bearer, createTestUser } from '../../test/auth';
import { useTestDatabase } from '../../test/db';
import { ServiceModel } from '../services/service.model';
import { TeamModel } from '../teams/team.model';
import { IncidentModel } from './incident.model';
import { TimelineEventModel } from './timelineEvent.model';

useTestDatabase();
const app = createApp();

async function setup() {
  const owner = await createTestUser({ name: 'Olivia Owner' });
  const responder = await createTestUser({ name: 'Rami Responder' });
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
  const service = await ServiceModel.create({ name: 'api-gateway', team: team._id });
  return {
    owner,
    responder,
    viewer,
    outsider,
    admin,
    teamId: team.id as string,
    otherTeamId: otherTeam.id as string,
    serviceId: service.id as string,
  };
}

type Ctx = Awaited<ReturnType<typeof setup>>;

async function declare(token: string, body: Record<string, unknown>) {
  return request(app).post('/api/v1/incidents').set(bearer(token)).send(body);
}

async function declareOk(ctx: Ctx, body: Record<string, unknown> = {}) {
  const res = await declare(ctx.responder.token, {
    title: 'Checkout errors',
    severity: 'SEV2',
    team: ctx.teamId,
    ...body,
  });
  expect(res.status).toBe(201);
  return res.body.data as { id: string; number: number; ref: string };
}

const setStatus = (token: string, id: string, status: string, note?: string) =>
  request(app)
    .patch(`/api/v1/incidents/${id}/status`)
    .set(bearer(token))
    .send({ status, ...(note ? { note } : {}) });

describe('declaring incidents', () => {
  it('creates a triggered incident with a sequential reference and a timeline entry', async () => {
    const ctx = await setup();
    const res = await declare(ctx.responder.token, {
      title: '  Checkout errors  ',
      severity: 'SEV1',
      team: ctx.teamId,
      services: [ctx.serviceId],
      commander: ctx.owner.id,
      assignees: [ctx.responder.id],
    });
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({
      number: 1,
      ref: 'INC-1',
      title: 'Checkout errors',
      description: null,
      severity: 'SEV1',
      status: 'triggered',
      source: 'manual',
      team: { id: ctx.teamId, name: 'Platform' },
      services: [{ id: ctx.serviceId, name: 'api-gateway', status: 'operational' }],
      commander: { id: ctx.owner.id, name: 'Olivia Owner' },
      assignees: [{ id: ctx.responder.id }],
      createdBy: { id: ctx.responder.id },
      escalationLevel: 0,
      acknowledgedAt: null,
      resolvedAt: null,
    });

    const second = await declareOk(ctx);
    expect(second.ref).toBe('INC-2');

    const events = await TimelineEventModel.find({ incident: res.body.data.id });
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ type: 'created', message: 'Declared SEV1: Checkout errors' });
  });

  it("lets anyone signed in declare an incident for any team, but not without signing in", async () => {
    const ctx = await setup();
    expect((await declare(ctx.outsider.token, { title: 'x', severity: 'SEV3', team: ctx.teamId })).status).toBe(201);
    expect((await declare(ctx.viewer.token, { title: 'y', severity: 'SEV3', team: ctx.teamId })).status).toBe(201);
    const anon = await request(app)
      .post('/api/v1/incidents')
      .send({ title: 'z', severity: 'SEV3', team: ctx.teamId });
    expect(anon.status).toBe(401);
  });

  it('only assigns active members of the team', async () => {
    const ctx = await setup();
    const notMember = await declare(ctx.owner.token, {
      title: 'x',
      severity: 'SEV3',
      team: ctx.teamId,
      assignees: [ctx.outsider.id],
    });
    expect(notMember.status).toBe(400);
    expect(notMember.body.error.details[0].path).toBe('assignees');

    await ctx.viewer.user.updateOne({ isActive: false });
    const inactive = await declare(ctx.owner.token, {
      title: 'x',
      severity: 'SEV3',
      team: ctx.teamId,
      commander: ctx.viewer.id,
    });
    expect(inactive.status).toBe(400);
  });

  it('rejects unknown teams, unknown services and bad input', async () => {
    const ctx = await setup();
    const missingId = '0123456789abcdef01234567';
    expect((await declare(ctx.owner.token, { title: 'x', severity: 'SEV3', team: missingId })).status).toBe(404);
    expect(
      (
        await declare(ctx.owner.token, {
          title: 'x',
          severity: 'SEV3',
          team: ctx.teamId,
          services: [missingId],
        })
      ).status,
    ).toBe(400);
    const bad = await declare(ctx.owner.token, { title: '', severity: 'SEV9', team: ctx.teamId });
    expect(bad.status).toBe(400);
    expect(bad.body.error.details.map((d: { path: string }) => d.path).sort()).toEqual([
      'body.severity',
      'body.title',
    ]);
  });
});

describe('the incident lifecycle', () => {
  it('moves forward, stamps the times and records each change', async () => {
    const ctx = await setup();
    const { id } = await declareOk(ctx);

    const ack = await request(app)
      .post(`/api/v1/incidents/${id}/acknowledge`)
      .set(bearer(ctx.responder.token))
      .send({ note: 'Looking' });
    expect(ack.status).toBe(200);
    expect(ack.body.data.status).toBe('acknowledged');
    expect(ack.body.data.acknowledgedAt).not.toBeNull();

    expect((await setStatus(ctx.responder.token, id, 'investigating')).status).toBe(200);
    expect((await setStatus(ctx.responder.token, id, 'identified')).status).toBe(200);

    const resolved = await request(app)
      .post(`/api/v1/incidents/${id}/resolve`)
      .set(bearer(ctx.owner.token))
      .send({});
    expect(resolved.status).toBe(200);
    expect(resolved.body.data).toMatchObject({ status: 'resolved' });
    expect(resolved.body.data.resolvedAt).not.toBeNull();

    const timeline = await request(app)
      .get(`/api/v1/incidents/${id}/timeline`)
      .set(bearer(ctx.viewer.token));
    expect(timeline.status).toBe(200);
    expect(timeline.body.meta).toMatchObject({ page: 1, total: 5 });
    expect(timeline.body.data.map((e: { message: string }) => e.message)).toEqual([
      'Declared SEV2: Checkout errors',
      'Status changed from triggered to acknowledged: Looking',
      'Status changed from acknowledged to investigating',
      'Status changed from investigating to identified',
      'Status changed from identified to resolved',
    ]);
    expect(timeline.body.data[1]).toMatchObject({
      type: 'status_change',
      actor: { id: ctx.responder.id },
      payload: { from: 'triggered', to: 'acknowledged', note: 'Looking' },
    });
  });

  it('acknowledges when an incident skips straight to resolved', async () => {
    const ctx = await setup();
    const { id } = await declareOk(ctx);
    const res = await setStatus(ctx.responder.token, id, 'resolved');
    expect(res.body.data.acknowledgedAt).toBe(res.body.data.resolvedAt);
  });

  it('refuses invalid transitions with 422', async () => {
    const ctx = await setup();
    const { id } = await declareOk(ctx);

    const same = await setStatus(ctx.responder.token, id, 'triggered');
    expect(same.status).toBe(422);
    expect(same.body.error).toMatchObject({
      code: 'INVALID_TRANSITION',
      message: 'The incident is already triggered',
    });

    await setStatus(ctx.responder.token, id, 'investigating');
    expect((await setStatus(ctx.responder.token, id, 'triggered')).status).toBe(422);
    const ackAgain = await request(app)
      .post(`/api/v1/incidents/${id}/acknowledge`)
      .set(bearer(ctx.responder.token))
      .send({});
    expect(ackAgain.status).toBe(422);

    await setStatus(ctx.responder.token, id, 'resolved');
    const reopen = await setStatus(ctx.responder.token, id, 'investigating');
    expect(reopen.status).toBe(422);
    expect(reopen.body.error.message).toBe('A resolved incident cannot be reopened');
  });

  it('lets only one of two simultaneous changes win', async () => {
    const ctx = await setup();
    const { id } = await declareOk(ctx);
    const results = await Promise.all([
      setStatus(ctx.responder.token, id, 'acknowledged'),
      setStatus(ctx.owner.token, id, 'acknowledged'),
    ]);
    const statuses = results.map((r) => r.status).sort();
    expect(statuses[0]).toBe(200);
    expect([409, 422]).toContain(statuses[1]);
    expect(await TimelineEventModel.countDocuments({ incident: id, type: 'status_change' })).toBe(1);
  });

  it('needs a responder of the team, or an admin, to change status', async () => {
    const ctx = await setup();
    const { id } = await declareOk(ctx);
    expect((await setStatus(ctx.viewer.token, id, 'acknowledged')).status).toBe(403);
    expect((await setStatus(ctx.outsider.token, id, 'acknowledged')).status).toBe(403);
    expect((await setStatus(ctx.admin.token, id, 'acknowledged')).status).toBe(200);
  });
});

describe('editing incidents', () => {
  const edit = (token: string, id: string, body: Record<string, unknown>) =>
    request(app).patch(`/api/v1/incidents/${id}`).set(bearer(token)).send(body);

  it('records severity, people and field changes on the timeline', async () => {
    const ctx = await setup();
    const { id } = await declareOk(ctx, { description: 'Lots of 500s' });
    const res = await edit(ctx.responder.token, id, {
      severity: 'SEV1',
      commander: ctx.owner.id,
      assignees: [ctx.responder.id, ctx.owner.id],
      title: 'Checkout down',
      description: null,
      services: [ctx.serviceId],
    });
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({
      title: 'Checkout down',
      description: null,
      severity: 'SEV1',
      commander: { id: ctx.owner.id },
    });

    const events = await TimelineEventModel.find({ incident: id }).sort({ createdAt: 1, _id: 1 });
    expect(events.map((e) => e.message)).toEqual([
      'Declared SEV2: Checkout errors',
      'Severity changed from SEV2 to SEV1',
      'Olivia Owner is now incident commander',
      'Assigned to Rami Responder, Olivia Owner',
      'Updated title, description, affected services',
    ]);
  });

  it('records nothing when nothing changed', async () => {
    const ctx = await setup();
    const { id } = await declareOk(ctx);
    expect((await edit(ctx.responder.token, id, { severity: 'SEV2', title: 'Checkout errors' })).status).toBe(200);
    expect(await TimelineEventModel.countDocuments({ incident: id })).toBe(1);
  });

  it('refuses viewers, outsiders, non-member assignees and resolved incidents', async () => {
    const ctx = await setup();
    const { id } = await declareOk(ctx);
    expect((await edit(ctx.viewer.token, id, { title: 'x' })).status).toBe(403);
    expect((await edit(ctx.outsider.token, id, { title: 'x' })).status).toBe(403);
    expect((await edit(ctx.owner.token, id, { assignees: [ctx.outsider.id] })).status).toBe(400);
    expect((await edit(ctx.owner.token, id, { status: 'resolved' })).status).toBe(200);
    expect((await IncidentModel.findById(id))!.status).toBe('triggered');

    await setStatus(ctx.owner.token, id, 'resolved');
    expect((await edit(ctx.owner.token, id, { title: 'x' })).status).toBe(422);
  });
});

describe('timeline notes', () => {
  it('lets responders add notes and refuses viewers', async () => {
    const ctx = await setup();
    const { id } = await declareOk(ctx);
    const note = await request(app)
      .post(`/api/v1/incidents/${id}/timeline`)
      .set(bearer(ctx.responder.token))
      .send({ message: 'Rolled back deploy 42' });
    expect(note.status).toBe(201);
    expect(note.body.data).toMatchObject({
      type: 'note',
      message: 'Rolled back deploy 42',
      actor: { id: ctx.responder.id, name: 'Rami Responder' },
      incident: id,
    });

    const refused = await request(app)
      .post(`/api/v1/incidents/${id}/timeline`)
      .set(bearer(ctx.viewer.token))
      .send({ message: 'hi' });
    expect(refused.status).toBe(403);
  });

  it('pages the timeline and 404s for unknown incidents', async () => {
    const ctx = await setup();
    const { id } = await declareOk(ctx);
    for (const n of [1, 2, 3]) {
      await request(app)
        .post(`/api/v1/incidents/${id}/timeline`)
        .set(bearer(ctx.responder.token))
        .send({ message: `note ${n}` });
    }
    const page = await request(app)
      .get(`/api/v1/incidents/${id}/timeline?page=2&limit=2`)
      .set(bearer(ctx.viewer.token));
    expect(page.body.meta).toEqual({ page: 2, limit: 2, total: 4 });
    expect(page.body.data.map((e: { message: string }) => e.message)).toEqual(['note 2', 'note 3']);

    const missing = await request(app)
      .get('/api/v1/incidents/0123456789abcdef01234567/timeline')
      .set(bearer(ctx.viewer.token));
    expect(missing.status).toBe(404);
  });
});

describe('listing and reading incidents', () => {
  async function seed(ctx: Ctx) {
    const a = await declareOk(ctx, { title: 'Database latency', severity: 'SEV1', services: [ctx.serviceId] });
    const b = await declareOk(ctx, { title: 'Slow search', severity: 'SEV3' });
    const c = await declareOk(ctx, { title: 'Card failures', severity: 'SEV2', team: ctx.otherTeamId });
    await setStatus(ctx.responder.token, b.id, 'resolved');
    return { a, b, c };
  }
  const list = (token: string, qs = '') =>
    request(app).get(`/api/v1/incidents${qs}`).set(bearer(token));

  it('lists newest first and filters by status, severity, team, service and text', async () => {
    const ctx = await setup();
    const { a, b, c } = await seed(ctx);
    const titles = (res: request.Response) => res.body.data.map((i: { id: string }) => i.id);

    const all = await list(ctx.viewer.token);
    expect(all.status).toBe(200);
    expect(titles(all)).toEqual([c.id, b.id, a.id]);
    expect(all.body.meta).toEqual({ page: 1, limit: 20, total: 3 });

    expect(titles(await list(ctx.viewer.token, '?status=triggered,acknowledged'))).toEqual([c.id, a.id]);
    expect(titles(await list(ctx.viewer.token, '?severity=SEV1,SEV3'))).toEqual([b.id, a.id]);
    expect(titles(await list(ctx.viewer.token, `?team=${ctx.otherTeamId}`))).toEqual([c.id]);
    expect(titles(await list(ctx.viewer.token, `?service=${ctx.serviceId}`))).toEqual([a.id]);
    expect(titles(await list(ctx.viewer.token, '?q=SLOW'))).toEqual([b.id]);
    expect(titles(await list(ctx.viewer.token, `?q=inc-${c.number}`))).toEqual([c.id]);
    expect(titles(await list(ctx.viewer.token, '?q=(.*'))).toEqual([]);
    expect(titles(await list(ctx.viewer.token, '?sort=severity'))).toEqual([a.id, c.id, b.id]);
    expect((await list(ctx.viewer.token, '?status=closed')).status).toBe(400);
  });

  it('summarises open incidents, optionally for one team', async () => {
    const ctx = await setup();
    await seed(ctx);
    const res = await request(app).get('/api/v1/incidents/summary').set(bearer(ctx.viewer.token));
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({
      open: 2,
      bySeverity: { SEV1: 1, SEV2: 1, SEV3: 0, SEV4: 0 },
      byStatus: { triggered: 2, acknowledged: 0, investigating: 0, identified: 0, monitoring: 0 },
    });
    const team = await request(app)
      .get(`/api/v1/incidents/summary?team=${ctx.otherTeamId}`)
      .set(bearer(ctx.viewer.token));
    expect(team.body.data.open).toBe(1);
  });

  it('reads one incident and 404s for unknown or malformed ids', async () => {
    const ctx = await setup();
    const { a } = await seed(ctx);
    const one = await request(app).get(`/api/v1/incidents/${a.id}`).set(bearer(ctx.outsider.token));
    expect(one.status).toBe(200);
    expect(one.body.data.ref).toBe(a.ref);
    expect(
      (await request(app).get('/api/v1/incidents/0123456789abcdef01234567').set(bearer(ctx.viewer.token))).status,
    ).toBe(404);
    expect((await request(app).get('/api/v1/incidents/nope').set(bearer(ctx.viewer.token))).status).toBe(400);
  });

  it('drops deleted services from the response', async () => {
    const ctx = await setup();
    const { a } = await seed(ctx);
    await ServiceModel.deleteOne({ _id: ctx.serviceId });
    const one = await request(app).get(`/api/v1/incidents/${a.id}`).set(bearer(ctx.viewer.token));
    expect(one.body.data.services).toEqual([]);
  });
});
