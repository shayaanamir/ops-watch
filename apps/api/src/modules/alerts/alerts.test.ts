import request from 'supertest';
import { afterEach, describe, expect, it } from 'vitest';
import { createApp } from '../../app';
import { env } from '../../config/env';
import { bearer, createTestUser } from '../../test/auth';
import { useTestDatabase } from '../../test/db';
import { IncidentModel } from '../incidents/incident.model';
import { TimelineEventModel } from '../incidents/timelineEvent.model';
import { ServiceModel } from '../services/service.model';
import { TeamModel } from '../teams/team.model';
import { AlertModel } from './alert.model';
import { mapSeverity } from './normalize';
import { signGeneric } from './signature';

useTestDatabase();
const app = createApp();

const GENERIC_SECRET = env.WEBHOOK_SECRET_GENERIC!;
const AM_SECRET = env.WEBHOOK_SECRET_ALERTMANAGER!;
const originalSecret = env.WEBHOOK_SECRET_GENERIC;

afterEach(() => {
  env.WEBHOOK_SECRET_GENERIC = originalSecret;
});

async function setup() {
  const responder = await createTestUser();
  const team = await TeamModel.create({
    name: 'Platform',
    slug: 'platform',
    members: [{ user: responder.user._id, role: 'responder' }],
  });
  const service = await ServiceModel.create({ name: 'api-gateway', team: team._id });
  return { responder, teamId: team.id as string, serviceId: service.id as string };
}

// Each signature is accepted once, so every send gets its own timestamp, as a real
// sender's separate deliveries would: never one handed out before, counting down from
// now (a file sends far fewer than the 300 the five-minute window allows).
let lastTimestamp = Infinity;
function freshTimestamp(): string {
  lastTimestamp = Math.min(Math.floor(Date.now() / 1000), lastTimestamp - 1);
  return String(lastTimestamp);
}

/** Posts a generic alert signed the way a sender would sign it. */
function sendGeneric(
  body: object | string,
  { secret = GENERIC_SECRET, timestamp = freshTimestamp(), tamper = false } = {},
) {
  const raw = typeof body === 'string' ? body : JSON.stringify(body);
  const signature = signGeneric(secret, timestamp, raw);
  return request(app)
    .post('/api/v1/integrations/generic/webhook')
    .set('Content-Type', 'application/json')
    .set('X-OpsWatch-Timestamp', timestamp)
    .set('X-OpsWatch-Signature', signature)
    .send(tamper ? raw.replace('SEV1', 'SEV4') : raw);
}

const alert = (overrides: Record<string, unknown> = {}) => ({
  dedupKey: 'gw-5xx',
  title: 'Gateway 5xx rate above 5%',
  severity: 'SEV1',
  service: 'api-gateway',
  ...overrides,
});

describe('generic webhook', () => {
  it('opens an incident for the service team from a new firing alert', async () => {
    const { teamId, serviceId } = await setup();
    const res = await sendGeneric(alert({ description: 'p99 too' }));
    expect(res.status).toBe(202);
    const [result] = res.body.data.results;
    expect(result).toMatchObject({ dedupKey: 'gw-5xx', outcome: 'created' });

    const incident = await IncidentModel.findById(result.incident);
    expect(incident).toMatchObject({
      title: 'Gateway 5xx rate above 5%',
      description: 'p99 too',
      severity: 'SEV1',
      status: 'triggered',
      source: 'alert',
      createdBy: null,
    });
    expect(String(incident!.team)).toBe(teamId);
    expect(incident!.services.map(String)).toEqual([serviceId]);

    const events = await TimelineEventModel.find({ incident: incident!._id }).sort({ createdAt: 1, _id: 1 });
    expect(events.map((e) => [e.type, e.message])).toEqual([
      ['created', 'Declared SEV1: Gateway 5xx rate above 5%'],
      ['alert', 'Raised by a generic alert on api-gateway'],
    ]);
  });

  it('attaches repeats to the open incident instead of opening another', async () => {
    await setup();
    const first = await sendGeneric(alert());
    const second = await sendGeneric(alert());
    expect(second.body.data.results[0]).toEqual({
      dedupKey: 'gw-5xx',
      outcome: 'attached',
      incident: first.body.data.results[0].incident,
    });
    expect(await IncidentModel.countDocuments()).toBe(1);
    const stored = await AlertModel.findOne({ dedupKey: 'gw-5xx' });
    expect(stored?.occurrences).toBe(2);
    expect(
      await TimelineEventModel.exists({ message: 'Alert fired again (2 times): Gateway 5xx rate above 5%' }),
    ).toBeTruthy();
  });

  it('notes a resolved alert but leaves resolving the incident to people', async () => {
    await setup();
    const first = await sendGeneric(alert());
    const id = first.body.data.results[0].incident;
    const resolved = await sendGeneric(alert({ status: 'resolved' }));
    expect(resolved.body.data.results[0]).toMatchObject({ outcome: 'resolved', incident: id });
    expect((await IncidentModel.findById(id))!.status).toBe('triggered');
    expect((await AlertModel.findOne({ dedupKey: 'gw-5xx' }))!.status).toBe('resolved');

    // A resolved alert with nothing open is recorded and otherwise ignored.
    const stray = await sendGeneric(alert({ dedupKey: 'other', status: 'resolved' }));
    expect(stray.body.data.results[0]).toMatchObject({ outcome: 'ignored', incident: null });
    expect(await IncidentModel.countDocuments()).toBe(1);
  });

  it('opens a new incident when the alert fires again after its incident was resolved', async () => {
    const { responder } = await setup();
    const first = await sendGeneric(alert());
    const firstId = first.body.data.results[0].incident;
    await request(app)
      .post(`/api/v1/incidents/${firstId}/resolve`)
      .set(bearer(responder.token))
      .send({});
    const again = await sendGeneric(alert());
    expect(again.body.data.results[0].outcome).toBe('created');
    expect(again.body.data.results[0].incident).not.toBe(firstId);
    expect(await IncidentModel.countDocuments()).toBe(2);
  });

  it('opens only one incident when duplicates arrive at once', async () => {
    await setup();
    const results = await Promise.all([1, 2, 3, 4].map(() => sendGeneric(alert())));
    expect(results.every((r) => r.status === 202)).toBe(true);
    expect(await IncidentModel.countDocuments()).toBe(1);
    expect((await AlertModel.findOne({ dedupKey: 'gw-5xx' }))!.occurrences).toBe(4);
  });

  it('matches the service name ignoring case, and rejects unknown services', async () => {
    await setup();
    expect((await sendGeneric(alert({ service: 'API-Gateway' }))).body.data.results[0].outcome).toBe(
      'created',
    );
    const unknown = await sendGeneric(alert({ dedupKey: 'x', service: 'billing' }));
    expect(unknown.status).toBe(422);
    expect(unknown.body.error.details).toEqual([
      { path: 'service', message: 'Unknown service "billing"' },
    ]);
  });

  it('validates the body once the signature is good', async () => {
    await setup();
    const res = await sendGeneric({ title: 'no key' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });
});

describe('webhook authentication', () => {
  const expectRefused = (res: request.Response) => {
    expect(res.status).toBe(401);
    expect(res.body.error).toMatchObject({
      code: 'INVALID_SIGNATURE',
      message: 'Invalid or missing webhook signature',
    });
  };

  it('refuses wrong secrets, tampered bodies and missing headers, before reading the body', async () => {
    await setup();
    expectRefused(await sendGeneric(alert(), { secret: 'wrong-secret' }));
    expectRefused(await sendGeneric(alert(), { tamper: true }));
    expectRefused(await sendGeneric({ junk: true }, { secret: 'wrong-secret' }));
    expectRefused(
      await request(app).post('/api/v1/integrations/generic/webhook').send(alert()),
    );
    expect(await AlertModel.countDocuments()).toBe(0);
  });

  it('refuses replays older than five minutes, and timestamps far in the future', async () => {
    await setup();
    // A margin either side of the 300s window: seconds pass between here and the check.
    const t = Math.floor(Date.now() / 1000);
    expectRefused(await sendGeneric(alert(), { timestamp: String(t - 310) }));
    expectRefused(await sendGeneric(alert(), { timestamp: String(t + 310) }));
    expectRefused(await sendGeneric(alert(), { timestamp: 'yesterday' }));
    expect((await sendGeneric(alert(), { timestamp: String(t - 250) })).status).toBe(202);
  });

  it('accepts each signed request once', async () => {
    await setup();
    const timestamp = freshTimestamp();
    expect((await sendGeneric(alert(), { timestamp })).status).toBe(202);
    expectRefused(await sendGeneric(alert(), { timestamp }));
    expect((await AlertModel.findOne({ dedupKey: 'gw-5xx' }))!.occurrences).toBe(1);

    // Identical requests racing: exactly one gets through.
    const t2 = freshTimestamp();
    const raced = await Promise.all([1, 2, 3].map(() => sendGeneric(alert(), { timestamp: t2 })));
    expect(raced.map((r) => r.status).sort()).toEqual([202, 401, 401]);
  });

  it('lets a sender retry a delivery that failed', async () => {
    await setup();
    const timestamp = freshTimestamp();
    const body = alert({ service: 'billing' });
    expect((await sendGeneric(body, { timestamp })).status).toBe(422);
    // Same signed request again, after the service has been added.
    const team = await TeamModel.findOne();
    await ServiceModel.create({ name: 'billing', team: team!._id });
    expect((await sendGeneric(body, { timestamp })).status).toBe(202);
  });

  it('accepts nothing for a source with no secret configured', async () => {
    await setup();
    env.WEBHOOK_SECRET_GENERIC = undefined;
    expectRefused(await sendGeneric(alert()));
  });

  it('rejects unknown sources', async () => {
    const res = await request(app).post('/api/v1/integrations/nagios/webhook').send({});
    expect(res.status).toBe(400);
  });
});

describe('Alertmanager webhook', () => {
  const payload = {
    version: '4',
    status: 'firing',
    alerts: [
      {
        status: 'firing',
        fingerprint: 'fp-1',
        labels: { alertname: 'HighLatency', severity: 'critical', service: 'api-gateway' },
        annotations: { summary: 'Latency over 2s', description: 'p99 2.4s' },
      },
      {
        status: 'firing',
        fingerprint: 'fp-2',
        labels: { alertname: 'DiskFilling', severity: 'warning', service: 'api-gateway' },
      },
    ],
  };
  const send = (body: object, token = AM_SECRET) =>
    request(app)
      .post('/api/v1/integrations/alertmanager/webhook')
      .set('Authorization', `Bearer ${token}`)
      .send(body);

  it('needs the bearer token', async () => {
    await setup();
    expect((await send(payload, 'wrong')).status).toBe(401);
    expect(
      (await request(app).post('/api/v1/integrations/alertmanager/webhook').send(payload)).status,
    ).toBe(401);
  });

  it('turns each alert into an incident, mapping titles and severities', async () => {
    await setup();
    const res = await send(payload);
    expect(res.status).toBe(202);
    expect(res.body.data.results.map((r: { outcome: string }) => r.outcome)).toEqual([
      'created',
      'created',
    ]);
    const incidents = await IncidentModel.find().sort({ number: 1 });
    expect(incidents.map((i) => [i.title, i.severity, i.description])).toEqual([
      ['Latency over 2s', 'SEV1', 'p99 2.4s'],
      ['DiskFilling', 'SEV3', null],
    ]);
  });

  it('processes nothing if any alert lacks a known service', async () => {
    await setup();
    const res = await send({
      ...payload,
      alerts: [payload.alerts[0], { ...payload.alerts[1], labels: { alertname: 'NoService' } }],
    });
    expect(res.status).toBe(422);
    expect(res.body.error.details).toEqual([{ path: 'service', message: 'Missing service name' }]);
    expect(await IncidentModel.countDocuments()).toBe(0);
  });

  it('refuses a delivery of more than 100 alerts, processing none of it', async () => {
    await setup();
    const alerts = Array.from({ length: 101 }, (_, i) => ({
      ...payload.alerts[1],
      fingerprint: `fp-${i}`,
    }));
    const res = await send({ ...payload, alerts });
    expect(res.status).toBe(400);
    expect(await AlertModel.countDocuments()).toBe(0);
    expect((await send({ ...payload, alerts: alerts.slice(0, 100) })).status).toBe(202);
  });

  it('maps labels named like Object.prototype members to the default', () => {
    expect(['constructor', '__proto__', 'toString', 'hasOwnProperty'].map(mapSeverity)).toEqual([
      'SEV3',
      'SEV3',
      'SEV3',
      'SEV3',
    ]);
  });

  it('maps severity labels', () => {
    expect(['critical', 'HIGH', 'warning', 'info', 'sev2', undefined, 'weird'].map(mapSeverity)).toEqual(
      ['SEV1', 'SEV2', 'SEV3', 'SEV4', 'SEV2', 'SEV3', 'SEV3'],
    );
  });
});

describe('GET /incidents/:id/alerts', () => {
  it('lists the alerts behind an incident', async () => {
    const { responder } = await setup();
    const res = await sendGeneric(alert());
    await sendGeneric(alert());
    const id = res.body.data.results[0].incident;
    const list = await request(app).get(`/api/v1/incidents/${id}/alerts`).set(bearer(responder.token));
    expect(list.status).toBe(200);
    expect(list.body.data).toEqual([
      expect.objectContaining({
        source: 'generic',
        dedupKey: 'gw-5xx',
        status: 'firing',
        service: 'api-gateway',
        incident: id,
        occurrences: 2,
      }),
    ]);
    const missing = await request(app)
      .get('/api/v1/incidents/0123456789abcdef01234567/alerts')
      .set(bearer(responder.token));
    expect(missing.status).toBe(404);
  });
});
