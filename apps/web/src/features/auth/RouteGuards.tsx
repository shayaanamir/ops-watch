import { Navigate, Outlet, useLocation } from 'react-router';
import { Spinner } from '../../components/Feedback';
import { useAuth } from './AuthContext';

/** Signed-in users only; everyone else goes to /login and comes back afterwards. */
export function RequireAuth() {
  const { status } = useAuth();
  const location = useLocation();
  if (status === 'loading') {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Spinner label="Checking your session…" />
      </div>
    );
  }
  if (status === 'anonymous') return <Navigate to="/login" replace state={{ from: location }} />;
  return <Outlet />;
}

/** Admins only. Use inside RequireAuth. */
export function RequireAdmin() {
  const { user } = useAuth();
  if (user?.globalRole !== 'admin') return <Navigate to="/" replace />;
  return <Outlet />;
}
