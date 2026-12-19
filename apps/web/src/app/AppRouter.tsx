import { createBrowserRouter, RouterProvider } from 'react-router';
import { RouteError } from '../components/RouteError';
import { UsersPage } from '../features/admin/UsersPage';
import { LoginPage } from '../features/auth/LoginPage';
import { RegisterPage } from '../features/auth/RegisterPage';
import { RequireAdmin, RequireAuth } from '../features/auth/RouteGuards';
import { HomePage } from '../features/home/HomePage';
import { NotFoundPage } from '../features/home/NotFoundPage';
import { ServicesPage } from '../features/services/ServicesPage';
import { TeamDetailPage } from '../features/teams/TeamDetailPage';
import { TeamsPage } from '../features/teams/TeamsPage';
import { Layout } from './Layout';

const router = createBrowserRouter([
  { path: '/login', element: <LoginPage />, errorElement: <RouteError /> },
  { path: '/register', element: <RegisterPage />, errorElement: <RouteError /> },
  {
    element: <RequireAuth />,
    // Any error thrown while rendering a page lands here.
    errorElement: <RouteError />,
    children: [
      {
        element: <Layout />,
        children: [
          { index: true, element: <HomePage /> },
          { path: 'services', element: <ServicesPage /> },
          { path: 'teams', element: <TeamsPage /> },
          { path: 'teams/:id', element: <TeamDetailPage /> },
          {
            element: <RequireAdmin />,
            children: [{ path: 'admin/users', element: <UsersPage /> }],
          },
          { path: '*', element: <NotFoundPage /> },
        ],
      },
    ],
  },
]);

export function AppRouter() {
  return <RouterProvider router={router} />;
}
