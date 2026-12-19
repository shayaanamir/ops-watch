import { CLIENT_EVENTS } from '@opswatch/shared';
import { createContext, useContext, useEffect } from 'react';
import type { Socket } from 'socket.io-client';

export interface RealtimeContextValue {
  socket: Socket | null;
  connected: boolean;
}

export const RealtimeContext = createContext<RealtimeContextValue>({
  socket: null,
  connected: false,
});

export function useRealtime(): RealtimeContextValue {
  return useContext(RealtimeContext);
}

/**
 * Receives this incident's timeline entries live while the component is mounted.
 * Rejoins after a reconnect, since the server forgets rooms when a connection drops.
 */
export function useIncidentRoom(incidentId: string): void {
  const { socket, connected } = useRealtime();
  useEffect(() => {
    if (!socket || !connected) return;
    socket.emit(CLIENT_EVENTS.joinIncident, incidentId);
    return () => {
      socket.emit(CLIENT_EVENTS.leaveIncident, incidentId);
    };
  }, [socket, connected, incidentId]);
}
