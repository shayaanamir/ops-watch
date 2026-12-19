import { createBrowserRouter, RouterProvider } from 'react-router';
import { RouteError } from '../components/RouteError';
import { HomePage } from '../features/home/HomePage';
import { NotFoundPage } from '../features/home/NotFoundPage';
import { Layout } from './Layout';

const router = createBrowserRouter([
  {
    element: <Layout />,
    // Any error thrown while rendering a page lands here, inside the layout.
    errorElement: <RouteError />,
    children: [
      { index: true, element: <HomePage /> },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
]);

export function AppRouter() {
  return <RouterProvider router={router} />;
}
