import {
  addTimelineNoteSchema,
  changeIncidentStatusSchema,
  createIncidentSchema,
  idParamsSchema,
  incidentActionSchema,
  incidentSummaryQuerySchema,
  listIncidentsQuerySchema,
  listTimelineQuerySchema,
  updateIncidentSchema,
} from '@opswatch/shared';
import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate';
import { validate } from '../../middleware/validate';
import { incidentAlerts } from '../alerts/alerts.routes';
import { postmortemsRouter } from '../postmortems/postmortems.routes';
import * as controller from './incidents.controller';

export const incidentsRouter = Router();

incidentsRouter.use(authenticate);

// Every signed-in user can see and declare incidents. Changing one needs a responder of
// its team (or an admin); that check needs the incident's team, so it lives in the service.
incidentsRouter.get('/', validate({ query: listIncidentsQuerySchema }), controller.list);
incidentsRouter.get('/summary', validate({ query: incidentSummaryQuerySchema }), controller.summary);
incidentsRouter.post('/', validate({ body: createIncidentSchema }), controller.create);
incidentsRouter.get('/:id', validate({ params: idParamsSchema }), controller.get);
incidentsRouter.patch(
  '/:id',
  validate({ params: idParamsSchema, body: updateIncidentSchema }),
  controller.update,
);
incidentsRouter.patch(
  '/:id/status',
  validate({ params: idParamsSchema, body: changeIncidentStatusSchema }),
  controller.changeStatus,
);
incidentsRouter.post(
  '/:id/acknowledge',
  validate({ params: idParamsSchema, body: incidentActionSchema }),
  controller.acknowledge,
);
incidentsRouter.post(
  '/:id/resolve',
  validate({ params: idParamsSchema, body: incidentActionSchema }),
  controller.resolve,
);
incidentsRouter.post('/:id/escalate', validate({ params: idParamsSchema }), controller.escalate);
incidentsRouter.get(
  '/:id/timeline',
  validate({ params: idParamsSchema, query: listTimelineQuerySchema }),
  controller.timeline,
);
incidentsRouter.post(
  '/:id/timeline',
  validate({ params: idParamsSchema, body: addTimelineNoteSchema }),
  controller.addNote,
);
incidentsRouter.get('/:id/alerts', validate({ params: idParamsSchema }), incidentAlerts);
incidentsRouter.use('/:id/postmortem', validate({ params: idParamsSchema }), postmortemsRouter);
