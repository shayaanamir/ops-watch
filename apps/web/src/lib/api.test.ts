import { AxiosError, AxiosHeaders, type AxiosResponse, type InternalAxiosRequestConfig } from 'axios';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createApiClient } from './api';
import { ApiError } from './apiError';
import { tokenStore } from './tokenStore';

function respond(config: InternalAxiosRequestConfig, status: number, data: unknown): AxiosResponse {
  const response: AxiosResponse = {
    data,
    status,
    statusText: String(status),
    headers: {},
    config,
  };
  if (status >= 400) {
    throw new AxiosError(`Request failed with status ${status}`, 'ERR_BAD_REQUEST', config, null, response);
  }
  return response;
}

const unauthorized = {
  error: { code: 'TOKEN_EXPIRED', message: 'Access token expired', details: [] },
};

/** A fake API: /auth/refresh issues `fresh-token`; everything else requires it. */
function fakeServer({ refreshSucceeds = true } = {}) {
  const calls: string[] = [];
  const adapter = vi.fn(async (config: InternalAxiosRequestConfig) => {
    calls.push(`${config.method?.toUpperCase()} ${config.url}`);
    if (config.url === '/auth/refresh') {
      return refreshSucceeds
        ? respond(config, 200, { accessToken: 'fresh-token' })
        : respond(config, 401, { error: { code: 'UNAUTHORIZED', message: 'No session', details: [] } });
    }
    const auth = AxiosHeaders.from(config.headers).get('Authorization');
    if (auth === 'Bearer fresh-token') return respond(config, 200, { ok: true, url: config.url });
    return respond(config, 401, unauthorized);
  });
  return { adapter, calls };
}

beforeEach(() => {
  tokenStore.clear();
});

describe('api client', () => {
  it('sends the stored access token', async () => {
    const { adapter } = fakeServer();
    const { client } = createApiClient({ baseURL: '', adapter });
    tokenStore.set('fresh-token');

    const res = await client.get('/incidents');

    expect(res.data).toEqual({ ok: true, url: '/incidents' });
    expect(adapter).toHaveBeenCalledTimes(1);
  });

  it('refreshes once on 401 and retries the request', async () => {
    const { adapter, calls } = fakeServer();
    const { client } = createApiClient({ baseURL: '', adapter });
    tokenStore.set('stale-token');

    const res = await client.get('/incidents');

    expect(res.data.ok).toBe(true);
    expect(calls).toEqual(['GET /incidents', 'POST /auth/refresh', 'GET /incidents']);
    expect(tokenStore.get()).toBe('fresh-token');
  });

  it('shares one refresh between concurrent requests', async () => {
    const { adapter, calls } = fakeServer();
    const { client } = createApiClient({ baseURL: '', adapter });

    await Promise.all([client.get('/a'), client.get('/b'), client.get('/c')]);

    expect(calls.filter((c) => c === 'POST /auth/refresh')).toHaveLength(1);
  });

  it('ends the session when the refresh fails', async () => {
    const { adapter, calls } = fakeServer({ refreshSucceeds: false });
    const api = createApiClient({ baseURL: '', adapter });
    const onExpired = vi.fn();
    api.setSessionExpiredHandler(onExpired);
    tokenStore.set('stale-token');

    const err = await api.client.get('/incidents').catch((e: unknown) => e);

    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({ status: 401, code: 'TOKEN_EXPIRED' });
    expect(onExpired).toHaveBeenCalledTimes(1);
    expect(tokenStore.get()).toBeNull();
    expect(calls).toEqual(['GET /incidents', 'POST /auth/refresh']);
  });

  it('turns API error bodies into ApiErrors', async () => {
    const adapter = vi.fn(async (config: InternalAxiosRequestConfig) =>
      respond(config, 422, {
        error: {
          code: 'INVALID_TRANSITION',
          message: 'Cannot move a resolved incident',
          details: [],
          requestId: 'req-1',
        },
      }),
    );
    const { client } = createApiClient({ baseURL: '', adapter });

    const err = await client.post('/incidents/1/status').catch((e: unknown) => e);

    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({
      status: 422,
      code: 'INVALID_TRANSITION',
      message: 'Cannot move a resolved incident',
      requestId: 'req-1',
    });
  });

  it('reports a network failure as NETWORK_ERROR', async () => {
    const adapter = vi.fn(async (config: InternalAxiosRequestConfig) => {
      throw new AxiosError('Network Error', 'ERR_NETWORK', config);
    });
    const { client } = createApiClient({ baseURL: '', adapter });

    await expect(client.get('/incidents')).rejects.toMatchObject({ code: 'NETWORK_ERROR' });
  });
});
