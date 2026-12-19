import { isRouteErrorResponse, useRouteError } from 'react-router';
import { ErrorFallback } from './ErrorFallback';

/** Router-level error page, for errors outside any page's own ErrorBoundary. */
export function RouteError() {
  const error = useRouteError();
  const message = isRouteErrorResponse(error)
    ? `${error.status} ${error.statusText}`
    : 'An unexpected error occurred.';
  return (
    <div className="mx-auto max-w-xl p-8">
      <ErrorFallback message={message} onRetry={() => window.location.reload()} />
    </div>
  );
}
