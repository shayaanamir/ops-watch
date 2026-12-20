import { MongoBackend } from '@agendajs/mongo-backend';
import { Agenda } from 'agenda';
import { logger } from '../config/logger';
import { ESCALATION_JOB, runEscalation, type EscalationJobData } from './escalation';
import { setScheduler } from './scheduler';

export interface StartJobsOptions {
  /** How often Agenda looks for due jobs. Escalation delays are minutes, so 10s is plenty. */
  processEvery?: string | number;
}

/**
 * Starts Agenda and routes `scheduleJob`/`cancelJobs` to it. Jobs are stored in the
 * `jobs` collection of the API's database, so they survive restarts: one that came due
 * while the API was down runs when it is back.
 *
 * Agenda gets its own connection from the same URI, rather than sharing Mongoose's:
 * the two bring different copies of the MongoDB driver, which shouldn't share objects.
 */
export async function startJobs(
  mongoUri: string,
  { processEvery = '10 seconds' }: StartJobsOptions = {},
): Promise<Agenda> {
  const agenda = new Agenda({
    backend: new MongoBackend({ address: mongoUri, collection: 'jobs' }),
    name: 'opswatch-api',
    processEvery,
  });

  agenda.define<EscalationJobData>(ESCALATION_JOB, async (job) => {
    const result = await runEscalation(job.attrs.data);
    logger.info({ ...job.attrs.data, result }, 'Escalation job ran');
  });
  agenda.on('fail', (err: unknown, job: { attrs: { name: string; data: unknown } }) => {
    logger.error({ err, job: job.attrs.name, data: job.attrs.data }, 'Job failed');
  });

  await agenda.start();
  setScheduler({
    schedule: async (name, when, data) => {
      await agenda.schedule(when, name, data);
    },
    cancel: async (name, data) => {
      await agenda.cancel({ name, data });
    },
  });
  logger.info('Job scheduler started');
  return agenda;
}

/**
 * Stops picking up jobs and closes Agenda's connection. A job running right now is
 * unlocked and runs again later, which is safe: a step checks the incident's level first.
 */
export async function stopJobs(agenda: Agenda): Promise<void> {
  setScheduler(null);
  await agenda.stop(true);
}
