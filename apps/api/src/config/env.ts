import { existsSync } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';

const PLACEHOLDER = 'change-me';

const optionalSecret = z
  .string()
  .optional()
  .transform((v) => (v ? v : undefined));

export const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().min(1).max(65535).default(4000),
    LOG_LEVEL: z
      .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
      .default('info'),
    MONGODB_URI: z
      .string()
      .regex(/^mongodb(\+srv)?:\/\//, 'Must start with mongodb:// or mongodb+srv://')
      .default('mongodb://localhost:27017/opswatch'),
    JWT_ACCESS_SECRET: z.string().min(32, 'Must be at least 32 characters'),
    ACCESS_TOKEN_TTL: z
      .string()
      .regex(/^\d+[smhd]$/, 'Use a number followed by s, m, h or d, e.g. 15m')
      .default('15m'),
    REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().min(1).max(90).default(7),
    CORS_ORIGINS: z
      .string()
      .transform((s) =>
        s
          .split(',')
          .map((o) => o.trim())
          .filter(Boolean),
      )
      .default(['http://localhost:5173']),
    /** Number of reverse proxies in front of the API (Express "trust proxy" hops). */
    TRUST_PROXY: z.coerce.number().int().min(0).max(10).default(0),
    WEBHOOK_SECRET_GENERIC: optionalSecret,
    WEBHOOK_SECRET_ALERTMANAGER: optionalSecret,
  })
  .superRefine((env, ctx) => {
    if (env.NODE_ENV !== 'production') return;
    if (env.JWT_ACCESS_SECRET.startsWith(PLACEHOLDER)) {
      ctx.addIssue({
        code: 'custom',
        path: ['JWT_ACCESS_SECRET'],
        message: 'Replace the example value before running in production',
      });
    }
    for (const key of ['WEBHOOK_SECRET_GENERIC', 'WEBHOOK_SECRET_ALERTMANAGER'] as const) {
      if (env[key] === PLACEHOLDER) {
        ctx.addIssue({
          code: 'custom',
          path: [key],
          message: 'Replace the example value before running in production',
        });
      }
    }
  });

export type Env = z.infer<typeof envSchema>;

/** Validates configuration, failing fast with every problem listed. */
export function parseEnv(source: NodeJS.ProcessEnv): Env {
  const result = envSchema.safeParse(source);
  if (!result.success) {
    const lines = result.error.issues.map((i) => `  ${i.path.join('.')}: ${i.message}`).join('\n');
    throw new Error(`Invalid environment configuration:\n${lines}`);
  }
  return result.data;
}

/** Loads the first .env found: this workspace's, then the repository root's. Never in tests. */
function loadDotEnv(): void {
  if (process.env.NODE_ENV === 'test') return;
  const candidates = [
    path.resolve(process.cwd(), '.env'),
    path.resolve(process.cwd(), '../../.env'),
  ];
  const found = candidates.find((file) => existsSync(file));
  if (found) process.loadEnvFile(found);
}

loadDotEnv();

export const env = parseEnv(process.env);
