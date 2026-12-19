import type { ListUsersQuery } from '@opswatch/shared';
import type { RequestHandler } from 'express';
import { currentUser } from '../../middleware/authenticate';
import { auditContext } from '../audit/audit.service';
import { toAuthUser } from './user.model';
import * as usersService from './users.service';

export const list: RequestHandler = async (req, res) => {
  const query = req.query as unknown as ListUsersQuery;
  res.json(await usersService.listUsers(query, currentUser(req)));
};

export const get: RequestHandler<{ id: string }> = async (req, res) => {
  res.json({ data: toAuthUser(await usersService.getUser(req.params.id)) });
};

export const create: RequestHandler = async (req, res) => {
  const user = await usersService.createUser(req.body, auditContext(req));
  res.status(201).json({ data: toAuthUser(user) });
};

export const update: RequestHandler<{ id: string }> = async (req, res) => {
  const user = await usersService.updateUser(req.params.id, req.body, auditContext(req));
  res.json({ data: toAuthUser(user) });
};
