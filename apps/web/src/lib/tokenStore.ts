type Listener = (token: string | null) => void;

let accessToken: string | null = null;
const listeners = new Set<Listener>();

/**
 * Holds the short-lived access token in memory only, never in localStorage, so injected
 * scripts cannot read it from storage. The refresh token lives in an httpOnly cookie.
 */
export const tokenStore = {
  get: (): string | null => accessToken,
  set: (token: string | null): void => {
    accessToken = token;
    listeners.forEach((listener) => listener(token));
  },
  clear: (): void => tokenStore.set(null),
  subscribe: (listener: Listener): (() => void) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
};
