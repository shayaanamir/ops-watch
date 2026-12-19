/** Base URL of the OpsWatch API (no trailing slash), from VITE_API_URL in the root .env. */
export const API_URL = (import.meta.env.VITE_API_URL ?? 'http://localhost:4000').replace(/\/$/, '');
