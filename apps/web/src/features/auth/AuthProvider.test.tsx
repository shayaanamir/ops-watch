import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { tokenStore } from '../../lib/tokenStore';
import { makeUser } from '../../test/render';
import { useAuth } from './AuthContext';
import { AuthProvider } from './AuthProvider';

const mocks = vi.hoisted(() => ({
  refreshAccessToken: vi.fn(),
  setSessionExpiredHandler: vi.fn(),
  get: vi.fn(),
  post: vi.fn(),
}));

vi.mock('../../lib/api', () => ({
  apiClient: {
    refreshAccessToken: mocks.refreshAccessToken,
    setSessionExpiredHandler: mocks.setSessionExpiredHandler,
  },
  api: { get: mocks.get, post: mocks.post },
}));

function Probe() {
  const { status, user, login, logout } = useAuth();
  return (
    <div>
      <p data-testid="status">{status}</p>
      <p data-testid="user">{user?.name ?? 'nobody'}</p>
      <button onClick={() => void login({ email: 'a@b.co', password: 'password1234' })}>
        login
      </button>
      <button onClick={() => void logout()}>logout</button>
    </div>
  );
}

function renderProvider() {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <AuthProvider>
        <Probe />
      </AuthProvider>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  tokenStore.clear();
});

describe('AuthProvider', () => {
  it('restores the session from the refresh cookie on load', async () => {
    mocks.refreshAccessToken.mockResolvedValue('token-1');
    mocks.get.mockResolvedValue({ data: { user: makeUser({ name: 'Returning User' }) } });

    renderProvider();

    expect(screen.getByTestId('status')).toHaveTextContent('loading');
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('authenticated'));
    expect(screen.getByTestId('user')).toHaveTextContent('Returning User');
    expect(mocks.get).toHaveBeenCalledWith('/auth/me');
  });

  it('is signed out when there is no session', async () => {
    mocks.refreshAccessToken.mockRejectedValue(new Error('401'));

    renderProvider();

    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('anonymous'));
    expect(mocks.get).not.toHaveBeenCalled();
  });

  it('logs in without triggering a token refresh, then logs out', async () => {
    mocks.refreshAccessToken.mockRejectedValue(new Error('401'));
    mocks.post.mockImplementation(async (url: string) =>
      url === '/auth/login'
        ? { data: { accessToken: 'token-2', user: makeUser({ name: 'Fresh Login' }) } }
        : { data: undefined },
    );

    renderProvider();
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('anonymous'));

    fireEvent.click(screen.getByText('login'));
    await waitFor(() => expect(screen.getByTestId('user')).toHaveTextContent('Fresh Login'));
    expect(tokenStore.get()).toBe('token-2');
    expect(mocks.post).toHaveBeenCalledWith(
      '/auth/login',
      { email: 'a@b.co', password: 'password1234' },
      { skipAuthRefresh: true },
    );

    fireEvent.click(screen.getByText('logout'));
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('anonymous'));
    expect(tokenStore.get()).toBeNull();
  });

  it('signs out when the API reports the session has expired', async () => {
    mocks.refreshAccessToken.mockResolvedValue('token-1');
    mocks.get.mockResolvedValue({ data: { user: makeUser() } });

    renderProvider();
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('authenticated'));

    const handler = mocks.setSessionExpiredHandler.mock.calls
      .map(([fn]) => fn as (() => void) | undefined)
      .findLast((fn) => typeof fn === 'function');
    handler?.();

    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('anonymous'));
  });
});
