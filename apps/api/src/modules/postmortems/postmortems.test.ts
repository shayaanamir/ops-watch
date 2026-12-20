import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../../app';
import { bearer, createTestUser } from '../../test/auth';
import { useTestDatabase } from '../../test/db';
import { TimelineEventModel } from '../incidents/timelineEvent.model';
import { TeamModel } from '../teams/team.model';

useTestDatabase();
const app = createApp();

async function setup() {
  const responder = await createTestUser({ name: 'Rami Responder' });
  const viewer = await createTestUser();
  const team = await TeamModel.create({
    name: 'Platform',
    slug: 'platform',
    members: [
      { user: responder.user._id, role: 'responder' },
      { user: viewer.user._id, role: 'viewer' },
    ],
  });
  const incident = await request(app)
    .post('/api/v1/incidents')
    .set(bearer(responder.token))
    .send({ title: 'Checkout errors', severity: 'SEV2', team: team.id });
  return { responder, viewer, incidentId: incident.body.data.id as string };
}

const url = (id: string) => `/api/v1/incidents/${id}/postmortem`;
const resolve = (token: string, id: string) =>
  request(app).post(`/api/v1/incidents/${id}/resolve`).set(bearer(token)).send({});

describe('postmortems', () => {
  it('404s before one is written', async () => {
    const { viewer, incidentId } = await setup();
    const res = await request(app).get(url(incidentId)).set(bearer(viewer.token));
    expect(res.status).toBe(404);
    expect(res.body.error.message).toBe('This incident has no postmortem yet');
  });

  it('creates a draft with PUT, then edits only the fields sent with PATCH', async () => {
    const { responder, viewer, incidentId } = await setup();
    const created = await request(app)
      .put(url(incidentId))
      .set(bearer(responder.token))
      .send({
        summary: 'Checkout failed for 20 minutes',
        rootCause: 'Expired certificate',
        actionItems: [{ text: 'Automate renewal', owner: responder.id, dueDate: '2027-01-15' }],
      });
    expect(created.status).toBe(201);
    expect(created.body.data).toMatchObject({
      incident: incidentId,
      summary: 'Checkout failed for 20 minutes',
      rootCause: 'Expired certificate',
      impact: '',
      status: 'draft',
      publishedAt: null,
      updatedBy: { id: responder.id },
      actionItems: [
        {
          text: 'Automate renewal',
          owner: { id: responder.id, name: 'Rami Responder' },
          dueDate: '2027-01-15T00:00:00.000Z',
          done: false,
        },
      ],
    });

    const patched = await request(app)
      .patch(url(incidentId))
      .set(bearer(responder.token))
      .send({ impact: 'About 300 failed orders' });
    expect(patched.status).toBe(200);
    expect(patched.body.data).toMatchObject({
      summary: 'Checkout failed for 20 minutes',
      rootCause: 'Expired certificate',
      impact: 'About 300 failed orders',
    });
    expect(patched.body.data.actionItems).toHaveLength(1);

    const read = await request(app).get(url(incidentId)).set(bearer(viewer.token));
    expect(read.body.data.impact).toBe('About 300 failed orders');

    const replaced = await request(app).put(url(incidentId)).set(bearer(responder.token)).send({});
    expect(replaced.status).toBe(200);
    expect(replaced.body.data).toMatchObject({ summary: '', actionItems: [] });
  });

  it('publishes only once the incident is resolved, and records it on the timeline', async () => {
    const { responder, incidentId } = await setup();
    await request(app).put(url(incidentId)).set(bearer(responder.token)).send({ summary: 'x' });

    const early = await request(app)
      .patch(url(incidentId))
      .set(bearer(responder.token))
      .send({ status: 'published' });
    expect(early.status).toBe(409);
    expect(early.body.error.message).toBe('Resolve the incident before publishing its postmortem');

    await resolve(responder.token, incidentId);
    const published = await request(app)
      .patch(url(incidentId))
      .set(bearer(responder.token))
      .send({ status: 'published' });
    expect(published.status).toBe(200);
    expect(published.body.data.status).toBe('published');
    expect(published.body.data.publishedAt).not.toBeNull();

    const draft = await request(app)
      .patch(url(incidentId))
      .set(bearer(responder.token))
      .send({ status: 'draft' });
    expect(draft.body.data.publishedAt).toBeNull();

    const events = await TimelineEventModel.find({ incident: incidentId, type: 'postmortem' }).sort({
      createdAt: 1,
      _id: 1,
    });
    expect(events.map((e) => e.message)).toEqual([
      'Postmortem draft started',
      'Postmortem published',
      'Postmortem moved back to draft',
    ]);
  });

  it('refuses publishing on creation while the incident is open', async () => {
    const { responder, incidentId } = await setup();
    const res = await request(app)
      .put(url(incidentId))
      .set(bearer(responder.token))
      .send({ status: 'published' });
    expect(res.status).toBe(409);
  });

  it('needs a responder to write, an existing postmortem to PATCH, and real owners', async () => {
    const { responder, viewer, incidentId } = await setup();
    expect((await request(app).put(url(incidentId)).set(bearer(viewer.token)).send({})).status).toBe(403);
    expect(
      (await request(app).patch(url(incidentId)).set(bearer(responder.token)).send({ summary: 'x' })).status,
    ).toBe(404);
    const badOwner = await request(app)
      .put(url(incidentId))
      .set(bearer(responder.token))
      .send({ actionItems: [{ text: 'x', owner: '0123456789abcdef01234567' }] });
    expect(badOwner.status).toBe(400);
    const missing = await request(app)
      .get(url('0123456789abcdef01234567'))
      .set(bearer(viewer.token));
    expect(missing.status).toBe(404);
    expect(missing.body.error.message).toBe('Incident not found');
  });
});
