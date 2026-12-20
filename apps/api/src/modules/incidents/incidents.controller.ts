import type {
  AddTimelineNoteInput,
  IncidentSummaryQuery,
  ListIncidentsQuery,
  ListTimelineQuery,
} from '@opswatch/shared';
import type { RequestHandler } from 'express';
import { currentUser } from '../../middleware/authenticate';
import { toIncidentDto, toTimelineDtos } from './incidents.dto';
import * as incidents from './incidents.service';
import { addTimelineEvent, listTimeline } from './timeline.service';

type Params = { id: string };

export const list: RequestHandler = async (req, res) => {
  res.json(await incidents.listIncidents(req.query as unknown as ListIncidentsQuery));
};

export const summary: RequestHandler = async (req, res) => {
  const { team } = req.query as unknown as IncidentSummaryQuery;
  res.json({ data: await incidents.summarizeOpenIncidents(team) });
};

export const create: RequestHandler = async (req, res) => {
  const incident = await incidents.createIncident(req.body, currentUser(req));
  res.status(201).json({ data: await toIncidentDto(incident) });
};

export const get: RequestHandler<Params> = async (req, res) => {
  res.json({ data: await toIncidentDto(await incidents.getIncident(req.params.id)) });
};

export const update: RequestHandler<Params> = async (req, res) => {
  const incident = await incidents.updateIncident(req.params.id, req.body, currentUser(req));
  res.json({ data: await toIncidentDto(incident) });
};

export const changeStatus: RequestHandler<Params> = async (req, res) => {
  const { status, note } = req.body;
  const incident = await incidents.changeStatus(req.params.id, status, note, currentUser(req));
  res.json({ data: await toIncidentDto(incident) });
};

export const acknowledge: RequestHandler<Params> = async (req, res) => {
  const incident = await incidents.acknowledge(req.params.id, req.body.note, currentUser(req));
  res.json({ data: await toIncidentDto(incident) });
};

export const resolve: RequestHandler<Params> = async (req, res) => {
  const incident = await incidents.resolve(req.params.id, req.body.note, currentUser(req));
  res.json({ data: await toIncidentDto(incident) });
};

export const escalate: RequestHandler<Params> = async (req, res) => {
  const incident = await incidents.escalateIncident(req.params.id, currentUser(req));
  res.json({ data: await toIncidentDto(incident) });
};

export const timeline: RequestHandler<Params> = async (req, res) => {
  await incidents.getIncident(req.params.id);
  const query = req.query as unknown as ListTimelineQuery;
  res.json(await listTimeline(req.params.id, query));
};

export const addNote: RequestHandler<Params> = async (req, res) => {
  const actor = currentUser(req);
  const { incident } = await incidents.getIncidentForChange(req.params.id, actor);
  const { message } = req.body as AddTimelineNoteInput;
  const event = await addTimelineEvent({
    incident: incident._id,
    type: 'note',
    actorId: actor.id,
    message,
  });
  const [dto] = await toTimelineDtos([event]);
  res.status(201).json({ data: dto });
};
