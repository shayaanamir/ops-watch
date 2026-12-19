import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { describe, expect, it } from 'vitest';
import { LocationProbe, makeAuth, makeUser } from '../../test/render';
import { AuthContext, type AuthContextValue } from './AuthContext';
import { RequireAdmin, RequireAuth } from './RouteGuards';

function renderAt(path: string, auth: AuthContextValue) {
  render(
    <AuthContext.Provider value={auth}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/login" element={<LocationProbe label="Login page" />} />
          <Route element={<RequireAuth />}>
            <Route path="/" element={<p>Dashboard</p>} />
            <Route path="/private" element={<p>Private page</p>} />
            <Route element={<RequireAdmin />}>
              <Route path="/admin" element={<p>Admin page</p>} />
            </Route>
          </Route>
        </Routes>
      </MemoryRouter>
    </AuthContext.Provider>,
  );
}

describe('RequireAuth', () => {
  it('waits while the session is being checked', () => {
    renderAt('/private', makeAuth({ status: 'loading', user: null }));
    expect(screen.getByRole('status')).toHaveTextContent('Checking your session');
  });

  it('sends signed-out users to /login, remembering where they were going', async () => {
    renderAt('/private', makeAuth({ status: 'anonymous', user: null }));
    expect(await screen.findByText('Login page')).toBeInTheDocument();
    const state = JSON.parse(screen.getByTestId('location-state').textContent ?? 'null');
    expect(state).toMatchObject({ from: { pathname: '/private' } });
  });

  it('shows the page to signed-in users', () => {
    renderAt('/private', makeAuth());
    expect(screen.getByText('Private page')).toBeInTheDocument();
  });
});

describe('RequireAdmin', () => {
  it('sends members back to the dashboard', async () => {
    renderAt('/admin', makeAuth());
    expect(await screen.findByText('Dashboard')).toBeInTheDocument();
  });

  it('lets admins in', () => {
    renderAt('/admin', makeAuth({ user: makeUser({ globalRole: 'admin' }) }));
    expect(screen.getByText('Admin page')).toBeInTheDocument();
  });
});
