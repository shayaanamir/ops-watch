import { REALTIME_EVENTS, type Paginated, type TimelineEventDto } from '@opswatch/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { queryKeys } from '../../lib/queryKeys';
import { makeIncident, makeTimelineEvent, page } from '../../test/incidents';
import { makeAuth } from '../../test/render';
import { AuthContext, type AuthContextValue } from '../auth/AuthContext';
import { LiveIndicator } from './LiveIndicator';
import { SocketProvider } from './SocketProvider';

/** Just enough of a socket.io client socket for the provider. */
class FakeSocket {
  private handlers = new Map<string, ((payload: unknown) => void)[]>();
  disconnect = vi.fn();
  on(event: string, handler: (payload: unknown) => void) {
    this.handlers.set(event, [...(this.handlers.get(event) ?? []), handler]);
    return this;
  }
  removeAllListeners() {
    this.handlers.clear();
    return this;
  }
  /** Simulates the server sending an event. */
  receive(event: string, payload: unknown) {
    act(() => {
      for (const handler of this.handlers.get(event) ?? []) handler(payload);
    });
  }
}

const sockets: FakeSocket[] = [];
vi.mock('../../lib/socket', () => ({
  createSocket: () => {
    const s = new FakeSocket();
    sockets.push(s);
    return s;
  },
}));
const toasts = vi.hoisted(() => ({ warning: vi.fn(), error: vi.fn() }));
vi.mock('sonner', () => ({ toast: toasts }));

beforeEach(() => {
  sockets.length = 0;
  vi.clearAllMocks();
});

function setup(auth: AuthContextValue = makeAuth()) {
  const queryClient = new QueryClient();
  const utils = render(
    <QueryClientProvider client={queryClient}>
      <AuthContext.Provider value={auth}>
        <SocketProvider>
          <LiveIndicator />
        </SocketProvider>
      </AuthContext.Provider>
    </QueryClientProvider>,
  );
  return { queryClient, ...utils };
}

describe('SocketProvider', () => {
  it('connects only while signed in', () => {
    setup(makeAuth({ status: 'anonymous', user: null }));
    expect(sockets).toHaveLength(0);
  });

  it('shows whether updates are live', () => {
    setup();
    expect(screen.getByText(/Reconnecting/)).toBeInTheDocument();
    sockets[0]!.receive('connect', undefined);
    expect(screen.getByText('Live')).toBeInTheDocument();
    sockets[0]!.receive('disconnect', 'transport close');
    expect(screen.getByText(/Reconnecting/)).toBeInTheDocument();
  });

  it('stores incident changes and announces incidents declared by others', () => {
    const { queryClient } = setup();
    const changed = makeIncident({ status: 'acknowledged' });
    sockets[0]!.receive(REALTIME_EVENTS.incidentUpdated, { incident: changed });
    expect(queryClient.getQueryData(queryKeys.incident('i1'))).toEqual(changed);

    sockets[0]!.receive(REALTIME_EVENTS.incidentCreated, {
      incident: makeIncident({ id: 'i2', ref: 'INC-8', title: 'DB down', severity: 'SEV1' }),
    });
    expect(toasts.warning).toHaveBeenCalledWith('INC-8 declared: DB down', {
      description: 'SEV1 · Platform',
    });

    // Not for incidents I declared myself.
    sockets[0]!.receive(REALTIME_EVENTS.incidentCreated, {
      incident: makeIncident({ id: 'i3', createdBy: { id: 'u-me', name: 'Me', email: '' } }),
    });
    expect(toasts.warning).toHaveBeenCalledTimes(1);
  });

  it('appends live timeline entries once', () => {
    const { queryClient } = setup();
    queryClient.setQueryData(queryKeys.timeline('i1'), page([makeTimelineEvent()], 200));
    const note = makeTimelineEvent({ id: 'e2', type: 'note', message: 'Looking' });
    sockets[0]!.receive(REALTIME_EVENTS.timelineAdded, { event: note });
    sockets[0]!.receive(REALTIME_EVENTS.timelineAdded, { event: note });
    const timeline = queryClient.getQueryData<Paginated<TimelineEventDto>>(queryKeys.timeline('i1'));
    expect(timeline?.data.map((e) => e.id)).toEqual(['e1', 'e2']);
    expect(timeline?.meta.total).toBe(2);
  });

  it('tells the person being paged, until they dismiss it', () => {
    const { queryClient } = setup();
    const incident = makeIncident({ escalationLevel: 1 });
    sockets[0]!.receive(REALTIME_EVENTS.escalationNotice, { incident, level: 1 });
    expect(toasts.error).toHaveBeenCalledWith("You're being paged for INC-7", {
      description: 'SEV2 · Checkout errors',
      duration: Infinity,
      action: { label: 'Open', onClick: expect.any(Function) },
    });
    expect(queryClient.getQueryData(queryKeys.incident('i1'))).toEqual(incident);
  });

  it('refreshes an incident’s alerts when a new one arrives', () => {
    const { queryClient } = setup();
    queryClient.setQueryData(queryKeys.incidentAlerts('i1'), []);
    sockets[0]!.receive(REALTIME_EVENTS.alertReceived, { incidentId: 'i1' });
    expect(queryClient.getQueryState(queryKeys.incidentAlerts('i1'))?.isInvalidated).toBe(true);
  });

  it('disconnects on sign-out', () => {
    const { rerender, queryClient } = setup();
    rerender(
      <QueryClientProvider client={queryClient}>
        <AuthContext.Provider value={makeAuth({ status: 'anonymous', user: null })}>
          <SocketProvider>
            <LiveIndicator />
          </SocketProvider>
        </AuthContext.Provider>
      </QueryClientProvider>,
    );
    expect(sockets[0]!.disconnect).toHaveBeenCalled();
  });
});
