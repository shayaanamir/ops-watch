import {
  createOnCallScheduleSchema,
  currentOnCallQuerySchema,
  idParamsSchema,
  listOnCallSchedulesQuerySchema,
  updateOnCallScheduleSchema,
  type CurrentOnCallQuery,
  type ListOnCallSchedulesQuery,
} from '@opswatch/shared';
import { Router, type RequestHandler } from 'express';
import { authenticate, currentUser } from '../../middleware/authenticate';
import { validate } from '../../middleware/validate';
import { auditContext } from '../audit/audit.service';
import * as oncall from './oncall.service';

type Params = { id: string };

const list: RequestHandler = async (req, res) => {
  res.json({ data: await oncall.listSchedules(req.query as unknown as ListOnCallSchedulesQuery) });
};

const current: RequestHandler = async (req, res) => {
  const { team, at } = req.query as unknown as CurrentOnCallQuery;
  res.json({ data: await oncall.currentOnCall(team, at) });
};

const get: RequestHandler<Params> = async (req, res) => {
  res.json({ data: await oncall.toScheduleDto(await oncall.getSchedule(req.params.id)) });
};

const create: RequestHandler = async (req, res) => {
  const schedule = await oncall.createSchedule(req.body, currentUser(req), auditContext(req));
  res.status(201).json({ data: await oncall.toScheduleDto(schedule) });
};

const update: RequestHandler<Params> = async (req, res) => {
  const schedule = await oncall.updateSchedule(
    req.params.id,
    req.body,
    currentUser(req),
    auditContext(req),
  );
  res.json({ data: await oncall.toScheduleDto(schedule) });
};

const remove: RequestHandler<Params> = async (req, res) => {
  await oncall.deleteSchedule(req.params.id, currentUser(req), auditContext(req));
  res.status(204).end();
};

export const oncallRouter = Router();

oncallRouter.use(authenticate);

// Owner checks need the schedule's team, so they happen in the service.
oncallRouter.get('/current', validate({ query: currentOnCallQuerySchema }), current);
oncallRouter.get('/schedules', validate({ query: listOnCallSchedulesQuerySchema }), list);
oncallRouter.post('/schedules', validate({ body: createOnCallScheduleSchema }), create);
oncallRouter.get('/schedules/:id', validate({ params: idParamsSchema }), get);
oncallRouter.patch(
  '/schedules/:id',
  validate({ params: idParamsSchema, body: updateOnCallScheduleSchema }),
  update,
);
oncallRouter.delete('/schedules/:id', validate({ params: idParamsSchema }), remove);
