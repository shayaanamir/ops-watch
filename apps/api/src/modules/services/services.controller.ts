import type { ListServicesQuery } from '@opswatch/shared';
import type { RequestHandler } from 'express';
import { currentUser } from '../../middleware/authenticate';
import { auditContext } from '../audit/audit.service';
import * as servicesService from './services.service';

type Params = { id: string };

export const list: RequestHandler = async (req, res) => {
  res.json(await servicesService.listServices(req.query as unknown as ListServicesQuery));
};

export const get: RequestHandler<Params> = async (req, res) => {
  const service = await servicesService.getService(req.params.id);
  res.json({ data: await servicesService.toServiceDto(service) });
};

export const create: RequestHandler = async (req, res) => {
  const service = await servicesService.createService(
    req.body,
    currentUser(req),
    auditContext(req),
  );
  res.status(201).json({ data: await servicesService.toServiceDto(service) });
};

export const update: RequestHandler<Params> = async (req, res) => {
  const service = await servicesService.updateService(
    req.params.id,
    req.body,
    currentUser(req),
    auditContext(req),
  );
  res.json({ data: await servicesService.toServiceDto(service) });
};

export const remove: RequestHandler<Params> = async (req, res) => {
  await servicesService.deleteService(req.params.id, currentUser(req), auditContext(req));
  res.status(204).end();
};
