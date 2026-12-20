/**
 * Creates the first admin account from SEED_ADMIN_* in .env.
 *   npm run seed:admin -w @opswatch/api
 *   npm run seed:admin -w @opswatch/api -- --promote-existing   (take over an existing account)
 */
import { emailSchema, passwordSchema } from '@opswatch/shared';
import { z } from 'zod';
import { connectDb, disconnectDb } from '../config/db';
import { env } from '../config/env';
import { logger } from '../config/logger';
import { seedAdmin } from '../modules/users/seedAdmin';

const inputSchema = z.object({
  SEED_ADMIN_NAME: z.string().trim().min(1).default('OpsWatch Admin'),
  SEED_ADMIN_EMAIL: emailSchema,
  SEED_ADMIN_PASSWORD: passwordSchema,
});

async function main(): Promise<void> {
  const parsed = inputSchema.safeParse(process.env);
  if (!parsed.success) {
    const lines = parsed.error.issues.map((i) => `  ${i.path.join('.')}: ${i.message}`);
    throw new Error(`Set these in .env first:\n${lines.join('\n')}`);
  }
  const { SEED_ADMIN_NAME, SEED_ADMIN_EMAIL, SEED_ADMIN_PASSWORD } = parsed.data;

  await connectDb(env.MONGODB_URI);
  try {
    const result = await seedAdmin(
      { name: SEED_ADMIN_NAME, email: SEED_ADMIN_EMAIL, password: SEED_ADMIN_PASSWORD },
      { promoteExisting: process.argv.includes('--promote-existing') },
    );
    if (result === 'refused') {
      throw new Error(
        `An account with ${SEED_ADMIN_EMAIL} already exists and is not an active admin. ` +
          'To make it the admin, run again with --promote-existing: its password becomes ' +
          'SEED_ADMIN_PASSWORD and it is signed out everywhere.',
      );
    }
    const messages = {
      created: 'Admin account created',
      promoted: 'Existing account promoted to admin; password reset and sessions ended',
      unchanged: 'Admin account already exists; nothing to do',
    } as const;
    logger.info({ email: SEED_ADMIN_EMAIL }, messages[result]);
  } finally {
    await disconnectDb();
  }
}

main().catch((err: unknown) => {
  logger.fatal({ err }, err instanceof Error ? err.message : 'Seeding failed');
  process.exitCode = 1;
});
