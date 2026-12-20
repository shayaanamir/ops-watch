import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../../app';
import { bearer, createTestUser } from '../../test/auth';
import { useTestDatabase } from '../../test/db';
import { AuditLogModel } from '../audit/auditLog.model';
import { TeamModel } from '../teams/team.model';
import { findOnCallUserId } from './oncall.service';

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
  return { owner, responder, viewer, outsider, admin, teamId: team.id as string };
}

type Ctx = Awaited<ReturnType<typeof setup>>;

const HOUR = 3_600_000;

function body(ctx: Ctx, overrides: Record<string, unknown> = {}) {
  return {
    name: 'Platform primary',
    team: ctx.teamId,
    rotation: {
      users: [ctx.owner.id, ctx.responder.id],
      shiftLengthHours: 12,
      // Started 13 hours ago, so the second user is on now.
      startsAt: new Date(Date.now() - 13 * HOUR).toISOString(),
    },
    escalationPolicy: [
      { delayMinutes: 5, targetType: 'schedule' },
      { delayMinutes: 10, targetType: 'user', targetUser: ctx.owner.id },
    ],
    ...overrides,
  };
}

const create = (token: string, payload: object) =>
  request(app).post('/api/v1/oncall/schedules').set(bearer(token)).send(payload);

describe('on-call schedules', () => {
  it('lets a team owner create the team schedule, and audits it', async () => {
    const ctx = await setup();
    const res = await create(ctx.owner.token, body(ctx));
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({
      name: 'Platform primary',
      team: { id: ctx.teamId, name: 'Platform' },
      timezone: 'UTC',
      rotation: {
        users: [{ id: ctx.owner.id }, { id: ctx.responder.id }],
        shiftLengthHours: 12,
      },
      overrides: [],
      escalationPolicy: [
        { delayMinutes: 5, targetType: 'schedule', targetUser: null },
        { delayMinutes: 10, targetType: 'user', targetUser: { id: ctx.owner.id } },
      ],
    });
    expect(await AuditLogModel.countDocuments({ action: 'oncall.created' })).toBe(1);
  });

  it('allows one schedule per team', async () => {
    const ctx = await setup();
    await create(ctx.owner.token, body(ctx));
    const again = await create(ctx.owner.token, body(ctx, { name: 'Secondary' }));
    expect(again.status).toBe(409);
    expect(again.body.error.message).toBe('Platform already has an on-call schedule');
  });

  it('only lets owners and admins manage schedules', async () => {
    const ctx = await setup();
    expect((await create(ctx.responder.token, body(ctx))).status).toBe(403);
    expect((await create(ctx.outsider.token, body(ctx))).status).toBe(403);
    const made = await create(ctx.admin.token, body(ctx));
    expect(made.status).toBe(201);
    const id = made.body.data.id as string;
    const patch = (token: string) =>
      request(app).patch(`/api/v1/oncall/schedules/${id}`).set(bearer(token)).send({ name: 'x' });
    expect((await patch(ctx.responder.token)).status).toBe(403);
    expect((await patch(ctx.owner.token)).status).toBe(200);
    const del = (token: string) =>
      request(app).delete(`/api/v1/oncall/schedules/${id}`).set(bearer(token));
    expect((await del(ctx.responder.token)).status).toBe(403);
    expect((await del(ctx.owner.token)).status).toBe(204);
  });

  it('only puts active responders of the team on call', async () => {
    const ctx = await setup();
    const viewer = await create(
      ctx.owner.token,
      body(ctx, { rotation: { users: [ctx.viewer.id], startsAt: new Date().toISOString() } }),
    );
    expect(viewer.status).toBe(400);
    expect(viewer.body.error.details).toEqual([
      { path: 'rotation.users', message: 'Must be active responders of Platform' },
    ]);

    const outsider = await create(
      ctx.owner.token,
      body(ctx, {
        escalationPolicy: [{ delayMinutes: 5, targetType: 'user', targetUser: ctx.outsider.id }],
      }),
    );
    expect(outsider.body.error.details[0].path).toBe('escalationPolicy');

    await ctx.responder.user.updateOne({ isActive: false });
    const inactive = await create(ctx.owner.token, body(ctx));
    expect(inactive.status).toBe(400);
  });

  it('edits only the fields sent, keeping the policy and overrides', async () => {
    const ctx = await setup();
    const from = new Date(Date.now() + HOUR).toISOString();
    const to = new Date(Date.now() + 2 * HOUR).toISOString();
    const made = await create(
      ctx.owner.token,
      body(ctx, { overrides: [{ user: ctx.owner.id, from, to }] }),
    );
    const res = await request(app)
      .patch(`/api/v1/oncall/schedules/${made.body.data.id}`)
      .set(bearer(ctx.owner.token))
      .send({ name: 'Renamed' });
    expect(res.body.data.name).toBe('Renamed');
    expect(res.body.data.escalationPolicy).toHaveLength(2);
    expect(res.body.data.overrides).toEqual([
      { user: expect.objectContaining({ id: ctx.owner.id }), from, to },
    ]);
    const audit = await AuditLogModel.findOne({ action: 'oncall.updated' });
    expect(audit?.diff).toEqual({ name: { from: 'Platform primary', to: 'Renamed' } });
  });

  it('rejects bad input', async () => {
    const ctx = await setup();
    const res = await create(ctx.owner.token, {
      name: '',
      team: ctx.teamId,
      timezone: 'Mars/Base',
      rotation: { users: [], startsAt: 'soon' },
    });
    expect(res.status).toBe(400);
    expect(res.body.error.details.map((d: { path: string }) => d.path)).toEqual(
      expect.arrayContaining(['body.name', 'body.timezone', 'body.rotation.users']),
    );
  });
});

describe('who is on call', () => {
  it('reports the person on call now, overrides and nobody', async () => {
    const ctx = await setup();
    const current = (qs: string) =>
      request(app).get(`/api/v1/oncall/current?${qs}`).set(bearer(ctx.viewer.token));

    const none = await current(`team=${ctx.teamId}`);
    expect(none.status).toBe(200);
    expect(none.body.data).toEqual({
      team: { id: ctx.teamId, name: 'Platform', slug: 'platform' },
      scheduleId: null,
      user: null,
      override: false,
      until: null,
    });

    const made = await create(ctx.owner.token, body(ctx));
    const now = await current(`team=${ctx.teamId}`);
    expect(now.body.data).toMatchObject({
      scheduleId: made.body.data.id,
      user: { id: ctx.responder.id, name: 'Rami Responder' },
      override: false,
    });

    const at = new Date(Date.now() + 12 * HOUR).toISOString();
    const later = await current(`team=${ctx.teamId}&at=${encodeURIComponent(at)}`);
    expect(later.body.data.user.id).toBe(ctx.owner.id);

    await request(app)
      .patch(`/api/v1/oncall/schedules/${made.body.data.id}`)
      .set(bearer(ctx.owner.token))
      .send({
        overrides: [
          {
            user: ctx.owner.id,
            from: new Date(Date.now() - HOUR).toISOString(),
            to: new Date(Date.now() + HOUR).toISOString(),
          },
        ],
      });
    const overridden = await current(`team=${ctx.teamId}`);
    expect(overridden.body.data).toMatchObject({ user: { id: ctx.owner.id }, override: true });

    expect((await current('team=nope')).status).toBe(400);
  });

  it('finds nobody to page when the person on call was deactivated', async () => {
    const ctx = await setup();
    await create(ctx.owner.token, body(ctx));
    expect(await findOnCallUserId(ctx.teamId)).toBe(ctx.responder.id);
    await ctx.responder.user.updateOne({ isActive: false });
    expect(await findOnCallUserId(ctx.teamId)).toBeNull();
  });

  it('lists schedules for everyone signed in', async () => {
    const ctx = await setup();
    await create(ctx.owner.token, body(ctx));
    const res = await request(app).get('/api/v1/oncall/schedules').set(bearer(ctx.outsider.token));
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(1);
  });
});
