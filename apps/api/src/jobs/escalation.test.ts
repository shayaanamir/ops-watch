import type { TimelineEventType } from '@opswatch/shared';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../app';
import { IncidentModel } from '../modules/incidents/incident.model';
import { TimelineEventModel } from '../modules/incidents/timelineEvent.model';
import { OnCallScheduleModel } from '../modules/oncall/onCallSchedule.model';
import { TeamModel } from '../modules/teams/team.model';
import { bearer, createTestUser } from '../test/auth';
import { useTestDatabase } from '../test/db';
import { startJobs, stopJobs } from './agenda';
import { ESCALATION_JOB, runEscalation } from './escalation';
import { scheduleJob, setScheduler } from './scheduler';

useTestDatabase();
const app = createApp();

/** Records what would have been scheduled or cancelled. */
let scheduled: { name: string; when: Date; data: Record<string, unknown> }[];
let cancelled: { name: string; data: Record<string, unknown> }[];

beforeEach(() => {
  scheduled = [];
  cancelled = [];
  setScheduler({
    schedule: async (name, when, data) => {
      scheduled.push({ name, when, data });
    },
    cancel: async (name, data) => {
      cancelled.push({ name, data });
    },
  });
});

afterEach(() => setScheduler(null));

const MINUTE = 60_000;

async function setup({ withSchedule = true } = {}) {
  const owner = await createTestUser({ name: 'Olivia Owner' });
  const responder = await createTestUser({ name: 'Rami Responder' });
  const viewer = await createTestUser();
  const team = await TeamModel.create({
    name: 'Platform',
    slug: 'platform',
    members: [
      { user: owner.user._id, role: 'owner' },
      { user: responder.user._id, role: 'responder' },
      { user: viewer.user._id, role: 'viewer' },
    ],
  });
  if (withSchedule) {
    await OnCallScheduleModel.create({
      name: 'Primary',
      team: team._id,
      rotation: {
        users: [responder.user._id],
        shiftLengthHours: 168,
        startsAt: new Date(Date.now() - 60 * MINUTE),
      },
      escalationPolicy: [
        { delayMinutes: 5, targetType: 'schedule' },
        { delayMinutes: 10, targetType: 'user', targetUser: owner.user._id },
      ],
    });
  }
  return { owner, responder, viewer, teamId: team.id as string };
}

type Ctx = Awaited<ReturnType<typeof setup>>;

async function declare(ctx: Ctx) {
  const res = await request(app)
    .post('/api/v1/incidents')
    .set(bearer(ctx.viewer.token))
    .send({ title: 'Checkout errors', severity: 'SEV1', team: ctx.teamId });
  expect(res.status).toBe(201);
  return res.body.data.id as string;
}

const messages = async (incident: string, type: TimelineEventType = 'escalation') =>
  (await TimelineEventModel.find({ incident, type }).sort({ createdAt: 1, _id: 1 })).map(
    (e) => e.message,
  );

describe('paging and escalation', () => {
  it('pages whoever is on call when an incident opens, and schedules the first step', async () => {
    const ctx = await setup();
    const before = Date.now();
    const id = await declare(ctx);
    expect(await messages(id)).toEqual(['Paged Rami Responder (on call)']);
    expect(scheduled).toHaveLength(1);
    expect(scheduled[0]).toMatchObject({ name: ESCALATION_JOB, data: { incidentId: id, level: 0 } });
    const delay = scheduled[0]!.when.getTime() - before;
    expect(delay).toBeGreaterThanOrEqual(5 * MINUTE);
    expect(delay).toBeLessThan(5 * MINUTE + 10_000);
  });

  it('walks the policy while nobody acknowledges, then stops', async () => {
    const ctx = await setup();
    const id = await declare(ctx);

    expect(await runEscalation({ incidentId: id, level: 0 })).toBe('escalated');
    expect((await IncidentModel.findById(id))!.escalationLevel).toBe(1);
    expect(scheduled.at(-1)).toMatchObject({ data: { incidentId: id, level: 1 } });

    expect(await runEscalation({ incidentId: id, level: 1 })).toBe('escalated');
    expect(await runEscalation({ incidentId: id, level: 2 })).toBe('exhausted');
    expect(scheduled).toHaveLength(2);
    expect(await messages(id)).toEqual([
      'Paged Rami Responder (on call)',
      'Not acknowledged; escalated to level 1: paged Rami Responder (on call)',
      'Not acknowledged; escalated to level 2: paged Olivia Owner',
    ]);
  });

  it('stops once acknowledged, and cancels the waiting job', async () => {
    const ctx = await setup();
    const id = await declare(ctx);
    await request(app)
      .post(`/api/v1/incidents/${id}/acknowledge`)
      .set(bearer(ctx.responder.token))
      .send({});
    expect(cancelled).toEqual([{ name: ESCALATION_JOB, data: { incidentId: id } }]);
    expect(await runEscalation({ incidentId: id, level: 0 })).toBe('skipped');
    expect((await IncidentModel.findById(id))!.escalationLevel).toBe(0);
  });

  it('ignores a stale job for a level that already ran', async () => {
    const ctx = await setup();
    const id = await declare(ctx);
    await runEscalation({ incidentId: id, level: 0 });
    expect(await runEscalation({ incidentId: id, level: 0 })).toBe('skipped');
    expect(await runEscalation({ incidentId: '0123456789abcdef01234567', level: 0 })).toBe('skipped');
  });

  it('records that nobody could be paged', async () => {
    const ctx = await setup();
    await ctx.responder.user.updateOne({ isActive: false });
    const id = await declare(ctx);
    await runEscalation({ incidentId: id, level: 0 });
    await ctx.owner.user.updateOne({ isActive: false });
    await runEscalation({ incidentId: id, level: 1 });
    expect(await messages(id)).toEqual([
      'Nobody is on call to page',
      'Escalated to level 1, but nobody was available to page',
      'Escalated to level 2, but nobody was available to page',
    ]);
  });

  it('does nothing for teams without an on-call schedule', async () => {
    const ctx = await setup({ withSchedule: false });
    const id = await declare(ctx);
    expect(await messages(id)).toEqual([]);
    expect(scheduled).toEqual([]);
  });
});

describe('POST /incidents/:id/escalate', () => {
  const escalate = (token: string, id: string) =>
    request(app).post(`/api/v1/incidents/${id}/escalate`).set(bearer(token)).send();

  it('runs the next step now, even once acknowledged, and records who asked', async () => {
    const ctx = await setup();
    const id = await declare(ctx);
    await request(app)
      .post(`/api/v1/incidents/${id}/acknowledge`)
      .set(bearer(ctx.responder.token))
      .send({});

    const res = await escalate(ctx.responder.token, id);
    expect(res.status).toBe(200);
    expect(res.body.data.escalationLevel).toBe(1);
    const entry = await TimelineEventModel.findOne({ incident: id, type: 'escalation', 'payload.level': 1 });
    expect(entry?.message).toBe('Manually escalated to level 1: paged Rami Responder (on call)');
    expect(String(entry?.actor)).toBe(ctx.responder.id);
    // Acknowledged: no automatic next step.
    expect(scheduled).toHaveLength(1);

    expect((await escalate(ctx.responder.token, id)).status).toBe(200);
    const last = await escalate(ctx.responder.token, id);
    expect(last.status).toBe(409);
    expect(last.body.error.message).toMatch(/already reached the last escalation step/);
  });

  it('keeps escalating automatically after a manual step while still triggered', async () => {
    const ctx = await setup();
    const id = await declare(ctx);
    await escalate(ctx.owner.token, id);
    expect(cancelled).toEqual([{ name: ESCALATION_JOB, data: { incidentId: id } }]);
    expect(scheduled.at(-1)).toMatchObject({ data: { incidentId: id, level: 1 } });
  });

  it('refuses viewers, resolved incidents and teams without a policy', async () => {
    const ctx = await setup();
    const id = await declare(ctx);
    expect((await escalate(ctx.viewer.token, id)).status).toBe(403);
    await request(app)
      .post(`/api/v1/incidents/${id}/resolve`)
      .set(bearer(ctx.responder.token))
      .send({});
    expect((await escalate(ctx.responder.token, id)).status).toBe(422);

    await OnCallScheduleModel.deleteMany({});
    const other = await declare(ctx);
    const none = await escalate(ctx.responder.token, other);
    expect(none.status).toBe(409);
    expect(none.body.error.message).toBe("This incident's team has no escalation policy");
  });
});

describe('Agenda', () => {
  it('runs a due escalation job from the database', async () => {
    const ctx = await setup();
    setScheduler(null);
    const id = await declare(ctx);

    const { host, port, name } = mongoose.connection;
    const agenda = await startJobs(`mongodb://${host}:${port}/${name}`, { processEvery: 200 });
    try {
      await scheduleJob(ESCALATION_JOB, new Date(Date.now() - 1000), { incidentId: id, level: 0 });
      const deadline = Date.now() + 10_000;
      while ((await IncidentModel.findById(id))!.escalationLevel === 0) {
        if (Date.now() > deadline) throw new Error('The job never ran');
        await new Promise((r) => setTimeout(r, 100));
      }
      expect(await messages(id)).toContain(
        'Not acknowledged; escalated to level 1: paged Rami Responder (on call)',
      );
    } finally {
      await stopJobs(agenda);
    }
  }, 20_000);
});
