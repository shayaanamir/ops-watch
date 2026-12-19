import { model, Schema, type Types } from 'mongoose';
import { toJSONOptions } from '../../db/toJSON';

export interface FieldChange {
  from: unknown;
  to: unknown;
}

/** Who changed what, and when. Written by services; never edited. */
export interface IAuditLog {
  actor?: Types.ObjectId;
  /** e.g. `team.created`, `user.updated`. */
  action: string;
  entity: string;
  entityId: Types.ObjectId;
  diff?: Record<string, FieldChange>;
  ip?: string;
  createdAt: Date;
}

const auditLogSchema = new Schema<IAuditLog>(
  {
    actor: { type: Schema.Types.ObjectId, ref: 'User' },
    action: { type: String, required: true },
    entity: { type: String, required: true },
    entityId: { type: Schema.Types.ObjectId, required: true },
    diff: { type: Schema.Types.Mixed },
    ip: { type: String, maxlength: 64 },
  },
  { timestamps: { createdAt: true, updatedAt: false }, toJSON: toJSONOptions },
);

auditLogSchema.index({ entity: 1, entityId: 1, createdAt: -1 });
auditLogSchema.index({ createdAt: -1 });

export const AuditLogModel = model<IAuditLog>('AuditLog', auditLogSchema);
