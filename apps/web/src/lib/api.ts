import axios, { type AxiosAdapter, type AxiosInstance } from 'axios';
import { toApiError } from './apiError';
import { API_URL } from './config';
import { tokenStore } from './tokenStore';

declare module 'axios' {
  interface AxiosRequestConfig {
    /** Set on the refresh call itself so a failing refresh never triggers another refresh. */
    skipAuthRefresh?: boolean;
    /** Set once a request has been retried after a refresh. */
    _retried?: boolean;
  }
}

export interface ApiClientOptions {
  baseURL: string;
  /** For tests: replaces the network layer. */
  adapter?: AxiosAdapter;
}

export interface ApiClient {
  client: AxiosInstance;
  /** Exchanges the refresh cookie for a new access token. Concurrent callers share one request. */
  refreshAccessToken: () => Promise<string>;
  /** Called when a refresh fails, i.e. the session is over and the user must log in again. */
  setSessionExpiredHandler: (handler: (() => void) | undefined) => void;
}

/**
 * Axios client for /api/v1. It sends the in-memory access token, and on a 401 it refreshes
 * the token once (via the httpOnly refresh cookie) and retries the request. Every failure
 * is rethrown as an ApiError.
 *
 * Contract with the API: POST /auth/refresh responds `{ accessToken }`.
 */
export function createApiClient({ baseURL, adapter }: ApiClientOptions): ApiClient {
  const client = axios.create({ baseURL, withCredentials: true, adapter });
  let refreshing: Promise<string> | null = null;
  let onSessionExpired: (() => void) | undefined;

  const refreshAccessToken = (): Promise<string> => {
    refreshing ??= client
      .post<{ accessToken: string }>('/auth/refresh', undefined, { skipAuthRefresh: true })
      .then((res) => {
        tokenStore.set(res.data.accessToken);
        return res.data.accessToken;
      })
      .finally(() => {
        refreshing = null;
      });
    return refreshing;
  };

  client.interceptors.request.use((config) => {
    const token = tokenStore.get();
    if (token && !config.headers.has('Authorization')) {
      config.headers.set('Authorization', `Bearer ${token}`);
    }
    return config;
  });

  client.interceptors.response.use(undefined, async (error: unknown) => {
    if (!axios.isAxiosError(error)) throw toApiError(error);
    const config = error.config;

    if (error.response?.status === 401 && config && !config._retried && !config.skipAuthRefresh) {
      config._retried = true;
      let token: string;
      try {
        token = await refreshAccessToken();
      } catch {
        tokenStore.clear();
        onSessionExpired?.();
        throw toApiError(error);
      }
      config.headers.set('Authorization', `Bearer ${token}`);
      return client(config);
    }

    throw toApiError(error);
  });

  return {
    client,
    refreshAccessToken,
    setSessionExpiredHandler: (handler) => {
      onSessionExpired = handler;
    },
  };
}

export const apiClient = createApiClient({ baseURL: `${API_URL}/api/v1` });

/** The client every feature uses for /api/v1 requests. */
export const api = apiClient.client;
