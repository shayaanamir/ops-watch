import { webhookParamsSchema, type AlertSource } from '@opswatch/shared';
import { Router, type RequestHandler } from 'express';
import { webhookLimiter } from '../../middleware/rateLimiters';
import { validate } from '../../middleware/validate';
import { getIncident } from '../incidents/incidents.service';
import { ingestAlerts, listIncidentAlerts } from './alerts.service';
import { normalizeAlerts } from './normalize';
import { claimSignature } from './replay';
import { SIGNATURE_HEADER, verifyWebhook } from './signature';

const receive: RequestHandler<{ source: AlertSource }> = async (req, res) => {
  const { source } = req.params;
  // Authenticate before looking at the body, so strangers get 401, not validation hints.
  verifyWebhook(source, req);
  // A signed generic request is accepted once; Alertmanager can't sign, so has no signature.
  const signature = source === 'generic' ? req.get(SIGNATURE_HEADER) : undefined;
  const release = signature ? await claimSignature(signature) : undefined;
  let results;
  try {
    results = await ingestAlerts(source, normalizeAlerts(source, req.body));
  } catch (err) {
    await release?.();
    throw err;
  }
  res.status(202).json({ data: { results } });
};

/**
 * Webhooks from monitoring tools. No user session: each request proves itself with its
 * source's secret instead (see signature.ts).
 */
export const integrationsRouter = Router();

integrationsRouter.post(
  '/:source/webhook',
  webhookLimiter,
  validate({ params: webhookParamsSchema }),
  receive,
);

/** GET /incidents/:id/alerts, mounted by the incidents router behind its authentication. */
export const incidentAlerts: RequestHandler<{ id: string }> = async (req, res) => {
  await getIncident(req.params.id);
  res.json({ data: await listIncidentAlerts(req.params.id) });
};
