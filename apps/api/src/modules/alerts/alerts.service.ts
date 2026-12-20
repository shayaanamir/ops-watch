import { REALTIME_EVENTS, type AlertDto, type AlertSource } from '@opswatch/shared';
import { AppError } from '../../errors/AppError';
import { emitToOrg } from '../../realtime/emitter';
import { IncidentModel } from '../incidents/incident.model';
import { createIncident } from '../incidents/incidents.service';
import { addTimelineEvent } from '../incidents/timeline.service';
import {
  SERVICE_NAME_COLLATION,
  ServiceModel,
  type ServiceDocument,
} from '../services/service.model';
import { AlertModel, type AlertDocument } from './alert.model';
import type { NormalizedAlert } from './normalize';

export type AlertOutcome = 'created' | 'attached' | 'resolved' | 'ignored';

export interface AlertResult {
  dedupKey: string;
  outcome: AlertOutcome;
  incident: string | null;
}

/** Matches alerts to services by name, ignoring case, the way service names are unique. */
async function resolveServices(alerts: NormalizedAlert[]): Promise<Map<string, ServiceDocument>> {
  const names = [...new Set(alerts.map((a) => a.service))];
  const byName = new Map<string, ServiceDocument>();
  for (const name of names) {
    if (!name) continue;
    const service = await ServiceModel.findOne({ name }).collation(SERVICE_NAME_COLLATION);
    if (service) byName.set(name, service);
  }
  const unknown = names.filter((n) => !byName.has(n));
  if (unknown.length > 0) {
    // 422 rather than 400: the format was fine, but OpsWatch can't route it.
    throw new AppError(
      422,
      'VALIDATION_ERROR',
      'Alerts must name an existing OpsWatch service',
      unknown.map((name) => ({
        path: 'service',
        message: name ? `Unknown service "${name}"` : 'Missing service name',
      })),
    );
  }
  return byName;
}

async function openIncidentFor(alert: AlertDocument | null): Promise<string | null> {
  if (!alert?.incident) return null;
  const open = await IncidentModel.exists({ _id: alert.incident, status: { $ne: 'resolved' } });
  return open ? String(alert.incident) : null;
}

/**
 * Records one alert and acts on it:
 * - firing, with its incident still open: noted on that incident's timeline;
 * - firing, otherwise: opens a new incident for the service's team;
 * - resolved: noted on the open incident (a responder still resolves it).
 */
async function processAlert(
  source: AlertSource,
  input: NormalizedAlert,
  service: ServiceDocument,
): Promise<AlertResult> {
  const now = new Date();
  // Upsert first, so the unique (source, dedupKey) index settles concurrent first arrivals.
  const previous = await AlertModel.findOneAndUpdate(
    { source, dedupKey: input.dedupKey },
    {
      $set: {
        status: input.status,
        title: input.title,
        description: input.description ?? null,
        severity: input.severity,
        serviceName: input.service,
        service: service._id,
        lastSeenAt: now,
        payload: input.payload,
      },
      $inc: { occurrences: 1 },
      $setOnInsert: { firstSeenAt: now, incident: null, opening: false },
    },
    { upsert: true, new: false },
  );
  const alert = (await AlertModel.findOne({ source, dedupKey: input.dedupKey }))!;
  const openIncident = await openIncidentFor(previous);
  const result = (outcome: AlertOutcome, incident: string | null): AlertResult => ({
    dedupKey: input.dedupKey,
    outcome,
    incident,
  });

  if (input.status === 'resolved') {
    if (!openIncident) return result('ignored', alert.incident ? String(alert.incident) : null);
    await addTimelineEvent({
      incident: openIncident,
      type: 'alert',
      message: `Alert resolved at the source: ${input.title}. The incident stays open until a responder resolves it.`,
      payload: { source, dedupKey: input.dedupKey, status: 'resolved' },
    });
    return result('resolved', openIncident);
  }

  if (openIncident) {
    await addTimelineEvent({
      incident: openIncident,
      type: 'alert',
      message: `Alert fired again (${alert.occurrences} times): ${input.title}`,
      payload: { source, dedupKey: input.dedupKey, occurrences: alert.occurrences },
    });
    return result('attached', openIncident);
  }

  // Claim the right to open an incident; a duplicate arriving at the same moment loses.
  const claimed = await AlertModel.findOneAndUpdate(
    { _id: alert._id, incident: alert.incident ?? null, opening: false },
    { $set: { opening: true } },
  );
  if (!claimed) return result('attached', null);

  try {
    const incident = await createIncident(
      {
        title: input.title,
        description: input.description,
        severity: input.severity,
        team: String(service.team),
        services: [service.id as string],
        assignees: [],
      },
      null,
      { source: 'alert' },
    );
    await addTimelineEvent({
      incident: incident._id,
      type: 'alert',
      message: `Raised by a ${source} alert on ${service.name}`,
      payload: { source, dedupKey: input.dedupKey },
    });
    await alert.updateOne({ incident: incident._id, opening: false });
    return result('created', incident.id as string);
  } catch (err) {
    await alert.updateOne({ opening: false });
    throw err;
  }
}

/**
 * Handles one webhook delivery. Every alert must name a known service; if any doesn't,
 * nothing is processed, so a misconfigured sender sees the error rather than partial results.
 */
export async function ingestAlerts(
  source: AlertSource,
  alerts: NormalizedAlert[],
): Promise<AlertResult[]> {
  const services = await resolveServices(alerts);
  const results: AlertResult[] = [];
  for (const alert of alerts) {
    results.push(await processAlert(source, alert, services.get(alert.service)!));
  }
  for (const r of results) {
    emitToOrg(REALTIME_EVENTS.alertReceived, { incidentId: r.incident });
  }
  return results;
}

export async function listIncidentAlerts(incidentId: string): Promise<AlertDto[]> {
  const alerts = await AlertModel.find({ incident: incidentId }).sort({ lastSeenAt: -1 }).limit(100);
  return alerts.map((a) => ({
    id: a.id as string,
    source: a.source,
    dedupKey: a.dedupKey,
    status: a.status,
    title: a.title,
    severity: a.severity,
    service: a.serviceName,
    incident: a.incident ? String(a.incident) : null,
    occurrences: a.occurrences,
    firstSeenAt: a.firstSeenAt.toISOString(),
    lastSeenAt: a.lastSeenAt.toISOString(),
  }));
}
