import { REALTIME_EVENTS, type RealtimePayloads } from '@opswatch/shared';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState, type ReactNode } from 'react';
import type { Socket } from 'socket.io-client';
import { toast } from 'sonner';
import { queryKeys } from '../../lib/queryKeys';
import { createSocket } from '../../lib/socket';
import { useAuth } from '../auth/AuthContext';
import { storeIncident, storeTimelineEvent } from '../incidents/api';
import { RealtimeContext } from './RealtimeContext';

/**
 * Holds one live connection while someone is signed in, and feeds what it receives into
 * the React Query cache, so every page showing that data updates without polling.
 */
export function SocketProvider({ children }: { children: ReactNode }) {
  const { status, user } = useAuth();
  const queryClient = useQueryClient();
  const [socket, setSocket] = useState<Socket | null>(null);
  const [connected, setConnected] = useState(false);
  const userId = status === 'authenticated' ? user?.id : undefined;

  useEffect(() => {
    if (!userId) return;
    const s = createSocket();
    let everConnected = false;

    s.on('connect', () => {
      setConnected(true);
      // Anything could have changed while disconnected.
      if (everConnected) void queryClient.invalidateQueries({ queryKey: ['incidents'] });
      everConnected = true;
    });
    s.on('disconnect', () => setConnected(false));

    s.on(REALTIME_EVENTS.incidentCreated, ({ incident }: RealtimePayloads['incident:created']) => {
      storeIncident(queryClient, incident);
      if (incident.createdBy?.id !== userId) {
        toast.warning(`${incident.ref} declared: ${incident.title}`, {
          description: `${incident.severity} · ${incident.team.name}`,
        });
      }
    });
    s.on(REALTIME_EVENTS.incidentUpdated, ({ incident }: RealtimePayloads['incident:updated']) =>
      storeIncident(queryClient, incident),
    );
    s.on(REALTIME_EVENTS.timelineAdded, ({ event }: RealtimePayloads['timeline:added']) =>
      storeTimelineEvent(queryClient, event),
    );
    // Sent only to the person being paged; stays up until they deal with it.
    s.on(
      REALTIME_EVENTS.escalationNotice,
      ({ incident }: RealtimePayloads['escalation:notice']) => {
        storeIncident(queryClient, incident);
        toast.error(`You're being paged for ${incident.ref}`, {
          description: `${incident.severity} · ${incident.title}`,
          duration: Infinity,
          action: {
            label: 'Open',
            // This provider sits outside the router, so it navigates the plain way.
            onClick: () => window.location.assign(`/incidents/${incident.id}`),
          },
        });
      },
    );
    s.on(REALTIME_EVENTS.alertReceived, ({ incidentId }: RealtimePayloads['alert:received']) => {
      if (incidentId) {
        void queryClient.invalidateQueries({ queryKey: queryKeys.incidentAlerts(incidentId) });
      }
    });

    setSocket(s);
    return () => {
      s.removeAllListeners();
      s.disconnect();
      setSocket(null);
      setConnected(false);
    };
  }, [userId, queryClient]);

  return (
    <RealtimeContext.Provider value={{ socket, connected }}>{children}</RealtimeContext.Provider>
  );
}
