import { fireEvent, screen, waitFor } from '@testing-library/react';
import { Route } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../lib/apiError';
import { makeAuth, renderWithProviders } from '../../test/render';
import { LoginPage } from './LoginPage';

function renderLogin(login = vi.fn().mockResolvedValue(undefined), state?: unknown) {
  const auth = makeAuth({ status: 'anonymous', user: null, login });
  const utils = renderWithProviders(<LoginPage />, {
    auth,
    path: '/login',
    route: { pathname: '/login', state },
    extraRoutes: (
      <>
        <Route path="/" element={<p>Dashboard</p>} />
        <Route path="/teams" element={<p>Teams page</p>} />
      </>
    ),
  });
  return { ...utils, login };
}

function fill(email: string, password: string) {
  fireEvent.change(screen.getByLabelText('Email'), { target: { value: email } });
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: password } });
  fireEvent.click(screen.getByRole('button', { name: 'Log in' }));
}

describe('LoginPage', () => {
  it('checks the form before calling the API', async () => {
    const { login } = renderLogin();
    fill('not-an-email', '');

    expect(await screen.findByLabelText('Email')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByLabelText('Password')).toHaveAttribute('aria-invalid', 'true');
    expect(login).not.toHaveBeenCalled();
  });

  it('shows the server message when the credentials are wrong', async () => {
    const login = vi
      .fn()
      .mockRejectedValue(new ApiError(401, 'UNAUTHORIZED', 'Invalid email or password'));
    renderLogin(login);
    fill('ada@example.com', 'wrong-password1');

    expect(await screen.findByRole('alert')).toHaveTextContent('Invalid email or password');
  });

  it('signs in and returns to the page the user wanted', async () => {
    const { login } = renderLogin(undefined, { from: { pathname: '/teams' } });
    fill('Ada@Example.com', 'analytical1');

    await waitFor(() => expect(screen.getByText('Teams page')).toBeInTheDocument());
    expect(login).toHaveBeenCalledWith({ email: 'ada@example.com', password: 'analytical1' });
  });
});
