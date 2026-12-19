import type { AuthResponse, AuthUser, LoginInput, RegisterInput } from '@opswatch/shared';
import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { toast } from 'sonner';
import { api, apiClient } from '../../lib/api';
import { tokenStore } from '../../lib/tokenStore';
import { AuthContext, type AuthContextValue, type AuthStatus } from './AuthContext';

interface AuthState {
  status: AuthStatus;
  user: AuthUser | null;
}

const SIGNED_OUT: AuthState = { status: 'anonymous', user: null };

/**
 * Owns the session. On load it tries the refresh cookie, so a returning user stays signed in
 * across reloads without the access token ever touching storage.
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [state, setState] = useState<AuthState>({ status: 'loading', user: null });

  useEffect(() => {
    let cancelled = false;

    apiClient.setSessionExpiredHandler(() => {
      queryClient.clear();
      setState(SIGNED_OUT);
      toast.info('Your session has ended. Please log in again.');
    });

    // Concurrent refreshes share one request, so StrictMode's double effect is harmless.
    (async () => {
      try {
        await apiClient.refreshAccessToken();
        const { data } = await api.get<{ user: AuthUser }>('/auth/me');
        if (!cancelled) setState({ status: 'authenticated', user: data.user });
      } catch {
        tokenStore.clear();
        if (!cancelled) setState(SIGNED_OUT);
      }
    })();

    return () => {
      cancelled = true;
      apiClient.setSessionExpiredHandler(undefined);
    };
  }, [queryClient]);

  const startSession = useCallback((res: AuthResponse) => {
    tokenStore.set(res.accessToken);
    setState({ status: 'authenticated', user: res.user });
  }, []);

  // Wrong credentials are a 401 too; these calls must not trigger a token refresh.
  const login = useCallback(
    async (input: LoginInput) => {
      const { data } = await api.post<AuthResponse>('/auth/login', input, { skipAuthRefresh: true });
      startSession(data);
    },
    [startSession],
  );

  const register = useCallback(
    async (input: RegisterInput) => {
      const { data } = await api.post<AuthResponse>('/auth/register', input, {
        skipAuthRefresh: true,
      });
      startSession(data);
    },
    [startSession],
  );

  const logout = useCallback(async () => {
    try {
      await api.post('/auth/logout', undefined, { skipAuthRefresh: true });
    } finally {
      tokenStore.clear();
      queryClient.clear();
      setState(SIGNED_OUT);
    }
  }, [queryClient]);

  const value = useMemo<AuthContextValue>(
    () => ({ ...state, login, register, logout }),
    [state, login, register, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
