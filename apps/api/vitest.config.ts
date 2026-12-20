import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
    // Values the env schema requires; real secrets are never needed in tests.
    env: {
      NODE_ENV: 'test',
      JWT_ACCESS_SECRET: 'test-access-secret-that-is-at-least-32-chars',
      CORS_ORIGINS: 'http://localhost:5173',
      WEBHOOK_SECRET_GENERIC: 'test-generic-secret-that-is-at-least-32-chars',
      WEBHOOK_SECRET_ALERTMANAGER: 'test-alertmanager-secret-at-least-32-chars',
    },
    // Starting an in-memory MongoDB can be slow, especially the first (downloading) run.
    hookTimeout: 120_000,
    testTimeout: 20_000,
  },
});
