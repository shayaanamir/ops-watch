import { beforeEach, describe, expect, it, vi } from 'vitest';

/** Just enough of a socket.io client socket for createSocket. */
class FakeSocket {
  active = false;
  private handlers = new Map<string, ((arg: unknown) => void)[]>();
  connect = vi.fn();
  on(event: string, handler: (arg: unknown) => void) {
    this.handlers.set(event, [...(this.handlers.get(event) ?? []), handler]);
    return this;
  }
  fire(event: string, arg: unknown) {
    for (const handler of this.handlers.get(event) ?? []) handler(arg);
  }
}

const fake = vi.hoisted(() => ({ socket: null as unknown }));
vi.mock('socket.io-client', () => ({ io: () => fake.socket }));
const refreshAccessToken = vi.hoisted(() => vi.fn());
vi.mock('./api', () => ({ apiClient: { refreshAccessToken } }));

const { createSocket } = await import('./socket');

function open(): FakeSocket {
  const socket = new FakeSocket();
  fake.socket = socket;
  createSocket();
  socket.connect.mockClear();
  return socket;
}

beforeEach(() => vi.clearAllMocks());

describe('createSocket', () => {
  it('refreshes the token and reconnects when the server closes the connection', async () => {
    refreshAccessToken.mockResolvedValue('fresh-token');
    const socket = open();
    socket.fire('disconnect', 'io server disconnect');
    await vi.waitFor(() => expect(socket.connect).toHaveBeenCalledOnce());
    expect(refreshAccessToken).toHaveBeenCalledOnce();
  });

  it('stays disconnected when the session is over', async () => {
    refreshAccessToken.mockRejectedValue(new Error('401'));
    const socket = open();
    socket.fire('disconnect', 'io server disconnect');
    await vi.waitFor(() => expect(refreshAccessToken).toHaveBeenCalledOnce());
    await Promise.resolve();
    expect(socket.connect).not.toHaveBeenCalled();
  });

  it('leaves other disconnects to socket.io', () => {
    const socket = open();
    socket.fire('disconnect', 'transport close');
    expect(refreshAccessToken).not.toHaveBeenCalled();
  });
});
