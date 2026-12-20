import { createServer, type Server as HttpServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { CLIENT_EVENTS, REALTIME_EVENTS } from '@opswatch/shared';
import type { Server } from 'socket.io';
import { io as connect, type Socket } from 'socket.io-client';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../app';
import jwt from 'jsonwebtoken';
import { env } from '../config/env';
import { JWT_AUDIENCE, JWT_ISSUER, signAccessToken } from '../modules/auth/tokens';
import { TeamModel } from '../modules/teams/team.model';
import { bearer, createTestUser, refreshCookie } from '../test/auth';
import { useTestDatabase } from '../test/db';
import { isRealtimeActive } from './emitter';
import { startRealtime, stopRealtime } from './socket';

useTestDatabase();

let http: HttpServer;
let io: Server;
let url: string;
const clients: Socket[] = [];

beforeEach(async () => {
  http = createServer(createApp());
  io = startRealtime(http);
  await new Promise<void>((resolve) => http.listen(0, '127.0.0.1', resolve));
  url = `http://127.0.0.1:${(http.address() as AddressInfo).port}`;
});

afterEach(async () => {
  for (const c of clients.splice(0)) c.disconnect();
  stopRealtime(io);
  await new Promise<void>((resolve) => http.close(() => resolve()));
});

function client(token?: string): Socket {
  const socket = connect(url, {
    auth: token === undefined ? {} : { token },
    transports: ['websocket'],
    reconnection: false,
    forceNew: true,
  });
  clients.push(socket);
  return socket;
}

function connected(socket: Socket): Promise<void> {
  return new Promise((resolve, reject) => {
    socket.once('connect', () => resolve());
    socket.once('connect_error', reject);
  });
}

function refused(socket: Socket): Promise<string> {
  return new Promise((resolve, reject) => {
    socket.once('connect', () => reject(new Error('connected but should not have')));
    socket.once('connect_error', (err) => resolve(err.message));
  });
}

function next<T>(socket: Socket, event: string): Promise<T> {
  return new Promise((resolve) => socket.once(event, resolve));
}

const emitWithAck = (socket: Socket, event: string, arg: unknown) =>
  socket.timeout(2000).emitWithAck(event, arg) as Promise<{ ok: boolean; error?: string }>;

async function teamWithResponder() {
  const responder = await createTestUser();
  const team = await TeamModel.create({
    name: 'Platform',
    slug: 'platform',
    members: [{ user: responder.user._id, role: 'responder' }],
  });
  return { responder, teamId: team.id as string };
}

describe('realtime gateway', () => {
  it('refuses connections without a valid token or an active account', async () => {
    const inactive = await createTestUser({ isActive: false });
    expect(await refused(client())).toBe('UNAUTHORIZED');
    expect(await refused(client('not-a-jwt'))).toBe('UNAUTHORIZED');
    expect(await refused(client(inactive.token))).toBe('UNAUTHORIZED');
    const ghost = signAccessToken({ id: '0123456789abcdef01234567', globalRole: 'member' });
    expect(await refused(client(ghost))).toBe('UNAUTHORIZED');
  });

  it('tells everyone signed in about new and changed incidents', async () => {
    const { responder, teamId } = await teamWithResponder();
    const watcher = await createTestUser();
    const socket = client(watcher.token);
    await connected(socket);

    const created = next<{ incident: { id: string; ref: string } }>(socket, REALTIME_EVENTS.incidentCreated);
    const res = await request(http)
      .post('/api/v1/incidents')
      .set(bearer(responder.token))
      .send({ title: 'Checkout errors', severity: 'SEV2', team: teamId });
    expect((await created).incident).toMatchObject({ id: res.body.data.id, ref: 'INC-1' });

    const updated = next<{ incident: { status: string } }>(socket, REALTIME_EVENTS.incidentUpdated);
    await request(http)
      .post(`/api/v1/incidents/${res.body.data.id}/acknowledge`)
      .set(bearer(responder.token))
      .send({});
    expect((await updated).incident.status).toBe('acknowledged');
  });

  it('sends timeline entries only to browsers viewing that incident', async () => {
    const { responder, teamId } = await teamWithResponder();
    const res = await request(http)
      .post('/api/v1/incidents')
      .set(bearer(responder.token))
      .send({ title: 'Checkout errors', severity: 'SEV2', team: teamId });
    const id = res.body.data.id as string;

    const viewer = client(responder.token);
    const other = client(responder.token);
    await Promise.all([connected(viewer), connected(other)]);
    expect(await emitWithAck(viewer, CLIENT_EVENTS.joinIncident, id)).toEqual({ ok: true });
    expect(await emitWithAck(viewer, CLIENT_EVENTS.joinIncident, 'nope')).toEqual({
      ok: false,
      error: 'Invalid incident id',
    });

    const seenByOther: unknown[] = [];
    other.on(REALTIME_EVENTS.timelineAdded, (e) => seenByOther.push(e));

    const added = next<{ event: { message: string; incident: string } }>(
      viewer,
      REALTIME_EVENTS.timelineAdded,
    );
    await request(http)
      .post(`/api/v1/incidents/${id}/timeline`)
      .set(bearer(responder.token))
      .send({ message: 'Rolling back' });
    expect((await added).event).toMatchObject({ message: 'Rolling back', incident: id });

    // After leaving, the viewer stops receiving them too.
    expect(await emitWithAck(viewer, CLIENT_EVENTS.leaveIncident, id)).toEqual({ ok: true });
    const seenAfterLeaving: unknown[] = [];
    viewer.on(REALTIME_EVENTS.timelineAdded, (e) => seenAfterLeaving.push(e));
    await request(http)
      .post(`/api/v1/incidents/${id}/timeline`)
      .set(bearer(responder.token))
      .send({ message: 'Done' });
    // An org-wide event sent after the note proves the note had time to arrive.
    const later = next(viewer, REALTIME_EVENTS.incidentUpdated);
    await request(http)
      .post(`/api/v1/incidents/${id}/acknowledge`)
      .set(bearer(responder.token))
      .send({});
    await later;
    expect(seenAfterLeaving).toEqual([]);
    expect(seenByOther).toEqual([]);
  });

  it('disconnects a user as soon as an admin deactivates them', async () => {
    const admin = await createTestUser({ globalRole: 'admin' });
    const member = await createTestUser();
    const socket = client(member.token);
    await connected(socket);

    const dropped = next<string>(socket, 'disconnect');
    const res = await request(http)
      .patch(`/api/v1/users/${member.id}`)
      .set(bearer(admin.token))
      .send({ isActive: false });
    expect(res.status).toBe(200);
    expect(await dropped).toBe('io server disconnect');
  });

  it('closes the connection when the token that opened it expires', async () => {
    const member = await createTestUser();
    const shortLived = jwt.sign({ role: 'member' }, env.JWT_ACCESS_SECRET, {
      subject: member.id,
      expiresIn: 2,
      issuer: JWT_ISSUER,
      audience: JWT_AUDIENCE,
      algorithm: 'HS256',
    });
    const socket = client(shortLived);
    await connected(socket);
    expect(await next<string>(socket, 'disconnect')).toBe('io server disconnect');
  });

  it('disconnects the user when they log out', async () => {
    const member = await createTestUser();
    const login = await request(http)
      .post('/api/v1/auth/login')
      .send({ email: member.user.email, password: member.password });
    expect(login.status).toBe(200);
    const socket = client(login.body.accessToken as string);
    await connected(socket);

    const dropped = next<string>(socket, 'disconnect');
    const res = await request(http)
      .post('/api/v1/auth/logout')
      .set('Cookie', refreshCookie(login));
    expect(res.status).toBe(204);
    expect(await dropped).toBe('io server disconnect');
  });

  it('becomes a no-op once stopped', () => {
    expect(isRealtimeActive()).toBe(true);
    stopRealtime(io);
    expect(isRealtimeActive()).toBe(false);
  });
});
