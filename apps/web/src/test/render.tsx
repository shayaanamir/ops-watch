import type { AuthUser } from '@opswatch/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import type { ReactElement, ReactNode } from 'react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { vi } from 'vitest';
import { AuthContext, type AuthContextValue } from '../features/auth/AuthContext';

export function makeUser(overrides: Partial<AuthUser> = {}): AuthUser {
  return {
    id: 'u-me',
    name: 'Me Myself',
    email: 'me@example.com',
    globalRole: 'member',
    isActive: true,
    lastLoginAt: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

export function makeAuth(overrides: Partial<AuthContextValue> = {}): AuthContextValue {
  return {
    status: 'authenticated',
    user: makeUser(),
    login: vi.fn().mockResolvedValue(undefined),
    register: vi.fn().mockResolvedValue(undefined),
    logout: vi.fn().mockResolvedValue(undefined),
    ...overrides,
  };
}

/** Renders the current path and router state as text, to assert where a redirect landed. */
export function LocationProbe({ label }: { label: string }) {
  const location = useLocation();
  return (
    <div>
      <p>{label}</p>
      <pre data-testid="location-state">{JSON.stringify(location.state)}</pre>
    </div>
  );
}

interface RenderOptions {
  auth?: AuthContextValue;
  /** Starting URL, or a location with router state (e.g. `{ pathname, state: { from } }`). */
  route?: string | { pathname: string; state?: unknown };
  /** Route path the element is mounted at, e.g. `/teams/:id`. */
  path?: string;
  /** Extra routes, e.g. a stub page to assert a redirect landed. */
  extraRoutes?: ReactNode;
}

/**
 * Renders `ui` with React Query, a fake session and an in-memory router.
 *
 * Tests use the declarative <MemoryRouter> rather than a data router: under jsdom, data
 * routers build a Node `Request` with jsdom's AbortSignal, which Node rejects. Components
 * behave the same in both modes.
 */
export function renderWithProviders(ui: ReactElement, options: RenderOptions = {}) {
  const { auth = makeAuth(), route = '/', path = '/', extraRoutes } = options;
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const result = render(
    <QueryClientProvider client={queryClient}>
      <AuthContext.Provider value={auth}>
        <MemoryRouter initialEntries={[route]}>
          <Routes>
            <Route path={path} element={ui} />
            {extraRoutes}
          </Routes>
        </MemoryRouter>
      </AuthContext.Provider>
    </QueryClientProvider>,
  );
  return { ...result, queryClient, auth };
}
