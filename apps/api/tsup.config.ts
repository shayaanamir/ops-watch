import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ['src/server.ts'],
  format: ['esm'],
  platform: 'node',
  target: 'node20',
  sourcemap: true,
  clean: true,
  // The shared workspace package ships TypeScript source, so bundle it into the API build.
  noExternal: ['@opswatch/shared'],
});
