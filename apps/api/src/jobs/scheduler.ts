/**
 * What the rest of the API needs from a job queue. Agenda provides it in the running
 * server (see agenda.ts); until then every call is a no-op, so services can schedule
 * freely and tests that don't start Agenda pay nothing (or swap in a recording fake).
 */
export interface Scheduler {
  schedule(name: string, when: Date, data: Record<string, unknown>): Promise<void>;
  /** Removes pending jobs with this name whose data contains every field given. */
  cancel(name: string, data: Record<string, unknown>): Promise<void>;
}

let scheduler: Scheduler | null = null;

export function setScheduler(next: Scheduler | null): void {
  scheduler = next;
}

export async function scheduleJob(
  name: string,
  when: Date,
  data: Record<string, unknown>,
): Promise<void> {
  await scheduler?.schedule(name, when, data);
}

export async function cancelJobs(name: string, data: Record<string, unknown>): Promise<void> {
  await scheduler?.cancel(name, data);
}
