import type { Location } from 'react-router';

/** Where to go after signing in: the page that sent the user to /login, else the dashboard. */
export function redirectTarget(location: Location): string {
  const from = (location.state as { from?: Partial<Location> } | null)?.from;
  if (!from?.pathname || from.pathname === '/login' || from.pathname === '/register') return '/';
  return `${from.pathname}${from.search ?? ''}${from.hash ?? ''}`;
}
