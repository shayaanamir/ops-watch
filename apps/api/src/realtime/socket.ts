import type { Server as HttpServer } from 'node:http';
import { CLIENT_EVENTS, objectIdSchema } from '@opswatch/shared';
import { Server } from 'socket.io';
import { env } from '../config/env';
import { logger } from '../config/logger';
import { verifyAccessToken } from '../modules/auth/tokens';
import { UserModel } from '../modules/users/user.model';
import { attachRealtimeServer, rooms } from './emitter';

type AckResult = { ok: boolean; error?: string };

function reply(ack: unknown, result: AckResult): void {
  if (typeof ack === 'function') (ack as (r: AckResult) => void)(result);
}

function incidentRoom(id: unknown): string | null {
  const parsed = objectIdSchema.safeParse(id);
  return parsed.success ? rooms.incident(parsed.data) : null;
}

/**
 * Starts socket.io on the API's HTTP server. Browsers connect with
 * `io(url, { auth: { token: <access token> } })`; the token is checked once, at connect.
 * Each socket joins `org` (incident list updates) and `user:<id>` (personal notices, and
 * disconnection on deactivation), and can join `incident:<id>` while viewing one.
 */
export function startRealtime(httpServer: HttpServer): Server {
  const io = new Server(httpServer, {
    cors: { origin: env.CORS_ORIGINS, credentials: true },
    // Browsers only send small join/leave messages; refuse anything large.
    maxHttpBufferSize: 16 * 1024,
  });

  io.use(async (socket, next) => {
    try {
      const token: unknown = socket.handshake.auth?.token;
      if (typeof token !== 'string' || !token) throw new Error('missing token');
      const { userId } = verifyAccessToken(token);
      const user = await UserModel.findById(userId, { isActive: 1 });
      if (!user?.isActive) throw new Error('inactive');
      socket.data.userId = userId;
      next();
    } catch {
      // One message for every reason, so a probe learns nothing about accounts.
      next(new Error('UNAUTHORIZED'));
    }
  });

  io.on('connection', (socket) => {
    const userId = socket.data.userId as string;
    void socket.join([rooms.org, rooms.user(userId)]);

    // Incidents are visible to everyone signed in, so joining needs no further check.
    socket.on(CLIENT_EVENTS.joinIncident, (id: unknown, ack?: unknown) => {
      const room = incidentRoom(id);
      if (!room) return reply(ack, { ok: false, error: 'Invalid incident id' });
      void socket.join(room);
      reply(ack, { ok: true });
    });
    socket.on(CLIENT_EVENTS.leaveIncident, (id: unknown, ack?: unknown) => {
      const room = incidentRoom(id);
      if (room) void socket.leave(room);
      reply(ack, { ok: room !== null });
    });
  });

  attachRealtimeServer(io);
  logger.info('Realtime gateway started');
  return io;
}

/**
 * Disconnects every client and stops accepting new ones. Unlike `io.close()`, leaves the
 * HTTP server open: server.ts closes that itself, in order.
 */
export function stopRealtime(io: Server): void {
  attachRealtimeServer(null);
  io.disconnectSockets(true);
  io.engine.close();
}
