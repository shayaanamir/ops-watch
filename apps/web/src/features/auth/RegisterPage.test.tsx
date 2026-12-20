import { fireEvent, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../lib/apiError';
import { makeAuth, renderWithProviders } from '../../test/render';
import type { AuthContextValue } from './AuthContext';
import { RegisterPage } from './RegisterPage';

function renderRegister(register: AuthContextValue['register']) {
  const auth = makeAuth({ status: 'anonymous', user: null, register });
  renderWithProviders(<RegisterPage />, { auth, path: '/register', route: '/register' });
}

function submit(password = 'analytical1') {
  fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Ada' } });
  fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'ada@example.com' } });
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: password } });
  fireEvent.click(screen.getByRole('button', { name: 'Create account' }));
}

describe('RegisterPage', () => {
  it('explains why sign-up was refused instead of a generic permission error', async () => {
    const register = vi
      .fn<AuthContextValue['register']>()
      .mockRejectedValue(
        new ApiError(403, 'FORBIDDEN', 'Sign-up is limited to approved email domains'),
      );
    renderRegister(register);
    submit();
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Sign-up is limited to approved email domains',
    );
  });

  it('refuses a password bcrypt would cut short, before calling the API', async () => {
    const register = vi.fn<AuthContextValue['register']>();
    renderRegister(register);
    submit(`a1${'x'.repeat(71)}`);
    expect(await screen.findByLabelText('Password')).toHaveAttribute('aria-invalid', 'true');
    expect(register).not.toHaveBeenCalled();
  });
});
