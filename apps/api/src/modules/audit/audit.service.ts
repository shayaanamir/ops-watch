import type { Request } from 'express';
import { logger } from '../../config/logger';
import { AuditLogModel, type FieldChange } from './auditLog.model';

/** Who is acting, passed from controllers into services. */
export interface AuditContext {
  actorId?: string;
  ip?: string;
}

export function auditContext(req: Request): AuditContext {
  return { actorId: req.user?.id, ip: req.ip };
}

interface AuditEntry {
  action: string;
  entity: string;
  entityId: string;
  diff?: Record<string, FieldChange>;
}

/**
 * Records an audit entry. The change it describes has already happened, so a failure here
 * is logged rather than turned into an error for the user.
 */
export async function recordAudit(ctx: AuditContext, entry: AuditEntry): Promise<void> {
  try {
    await AuditLogModel.create({ actor: ctx.actorId, ip: ctx.ip, ...entry });
  } catch (err) {
    logger.error({ err, entry }, 'Failed to write audit log');
  }
}

/** The fields that differ between `before` and `after`, limited to `fields`. */
export function diffFields(
  before: Record<string, unknown>,
  after: Record<string, unknown>,
  fields: readonly string[],
): Record<string, FieldChange> | undefined {
  const diff: Record<string, FieldChange> = {};
  for (const field of fields) {
    const from = before[field];
    const to = after[field];
    if (JSON.stringify(from) !== JSON.stringify(to)) diff[field] = { from, to };
  }
  return Object.keys(diff).length > 0 ? diff : undefined;
}
