import {
  listAuditLogsQuerySchema,
  type AuditLogDto,
  type ListAuditLogsQuery,
} from '@opswatch/shared';
import { Router, type RequestHandler } from 'express';
import type { QueryFilter } from 'mongoose';
import { authenticate } from '../../middleware/authenticate';
import { authorize } from '../../middleware/authorize';
import { validate } from '../../middleware/validate';
import { pageMeta, skipFor } from '../../utils/pagination';
import { loadUserSummaries, unknownUser } from '../users/userSummaries';
import { AuditLogModel, type IAuditLog } from './auditLog.model';

const list: RequestHandler = async (req, res) => {
  const query = req.query as unknown as ListAuditLogsQuery;
  const filter: QueryFilter<IAuditLog> = {};
  if (query.entity) filter.entity = query.entity;
  if (query.entityId) filter.entityId = query.entityId;
  if (query.actor) filter.actor = query.actor;

  const [logs, total] = await Promise.all([
    AuditLogModel.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip(skipFor(query))
      .limit(query.limit),
    AuditLogModel.countDocuments(filter),
  ]);
  const actors = await loadUserSummaries(logs.flatMap((l) => (l.actor ? [l.actor] : [])));
  const data: AuditLogDto[] = logs.map((l) => ({
    id: l.id as string,
    actor: l.actor ? (actors.get(String(l.actor)) ?? unknownUser(String(l.actor))) : null,
    action: l.action,
    entity: l.entity,
    entityId: String(l.entityId),
    diff: l.diff ?? null,
    ip: l.ip ?? null,
    createdAt: l.createdAt.toISOString(),
  }));
  res.json({ data, meta: pageMeta(query, total) });
};

/** Admins only: who changed users, teams and services. */
export const auditRouter = Router();

auditRouter.get(
  '/',
  authenticate,
  authorize('admin'),
  validate({ query: listAuditLogsQuerySchema }),
  list,
);
