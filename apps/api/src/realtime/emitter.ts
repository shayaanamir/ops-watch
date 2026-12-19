import type { RealtimePayloads } from '@opswatch/shared';
import type { Server } from 'socket.io';
import { logger } from '../config/logger';

/**
 * The one way the rest of the API talks to connected browsers. Every function is a
 * no-op until the socket server is attached, so services can call them freely
 * (and tests that don't start a socket server pay nothing).
 */
let io: Server | null = null;

export const rooms = {
  /** Every signed-in user. */
  org: 'org',
  user: (id: string) => `user:${id}`,
  incident: (id: string) => `incident:${id}`,
};

export function attachRealtimeServer(server: Server | null): void {
  io = server;
}

export function isRealtimeActive(): boolean {
  return io !== null;
}

type Event = keyof RealtimePayloads;

export function emitToOrg<E extends Event>(event: E, payload: RealtimePayloads[E]): void {
  io?.to(rooms.org).emit(event, payload);
}

export function emitToIncident<E extends Event>(
  incidentId: string,
  event: E,
  payload: RealtimePayloads[E],
): void {
  io?.to(rooms.incident(incidentId)).emit(event, payload);
}

export function emitToUser<E extends Event>(
  userId: string,
  event: E,
  payload: RealtimePayloads[E],
): void {
  io?.to(rooms.user(userId)).emit(event, payload);
}

/** Drops every open connection of a user, e.g. when their account is deactivated. */
export function disconnectUser(userId: string): void {
  io?.in(rooms.user(userId)).disconnectSockets(true);
}

/**
 * Runs a broadcast after a write has succeeded. Building a payload can query the
 * database; if that fails the write still stands, so the error is logged, not thrown.
 */
export async function broadcast(what: string, send: () => Promise<void>): Promise<void> {
  if (!io) return;
  try {
    await send();
  } catch (err) {
    logger.error({ err, what }, 'Realtime broadcast failed');
  }
}
