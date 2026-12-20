import { updatePostmortemSchema, upsertPostmortemSchema } from '@opswatch/shared';
import { Router, type RequestHandler } from 'express';
import { currentUser } from '../../middleware/authenticate';
import { validate } from '../../middleware/validate';
import * as postmortems from './postmortems.service';

type Params = { id: string };

const get: RequestHandler<Params> = async (req, res) => {
  const postmortem = await postmortems.getPostmortem(req.params.id);
  res.json({ data: await postmortems.toPostmortemDto(postmortem) });
};

const upsert: RequestHandler<Params> = async (req, res) => {
  const { postmortem, created } = await postmortems.upsertPostmortem(
    req.params.id,
    req.body,
    currentUser(req),
  );
  res.status(created ? 201 : 200).json({ data: await postmortems.toPostmortemDto(postmortem) });
};

const update: RequestHandler<Params> = async (req, res) => {
  const postmortem = await postmortems.updatePostmortem(req.params.id, req.body, currentUser(req));
  res.json({ data: await postmortems.toPostmortemDto(postmortem) });
};

/** Mounted at /incidents/:id/postmortem, which has already authenticated and checked `:id`. */
export const postmortemsRouter = Router({ mergeParams: true });

postmortemsRouter.get('/', get);
postmortemsRouter.put('/', validate({ body: upsertPostmortemSchema }), upsert);
postmortemsRouter.patch('/', validate({ body: updatePostmortemSchema }), update);
