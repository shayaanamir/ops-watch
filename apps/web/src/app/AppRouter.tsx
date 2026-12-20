import { createBrowserRouter, RouterProvider } from 'react-router';
import { RouteError } from '../components/RouteError';
import { AuditLogPage } from '../features/admin/AuditLogPage';
import { UsersPage } from '../features/admin/UsersPage';
import { LoginPage } from '../features/auth/LoginPage';
import { RegisterPage } from '../features/auth/RegisterPage';
import { RequireAdmin, RequireAuth } from '../features/auth/RouteGuards';
import { NotFoundPage } from '../features/home/NotFoundPage';
import { DashboardPage } from '../features/incidents/DashboardPage';
import { IncidentDetailPage } from '../features/incidents/IncidentDetailPage';
import { OnCallPage } from '../features/oncall/OnCallPage';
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
          { index: true, element: <DashboardPage /> },
          { path: 'incidents/:id', element: <IncidentDetailPage /> },
          { path: 'oncall', element: <OnCallPage /> },
          { path: 'services', element: <ServicesPage /> },
          { path: 'teams', element: <TeamsPage /> },
          { path: 'teams/:id', element: <TeamDetailPage /> },
          {
            element: <RequireAdmin />,
            children: [
              { path: 'admin/users', element: <UsersPage /> },
              { path: 'admin/audit', element: <AuditLogPage /> },
            ],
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
