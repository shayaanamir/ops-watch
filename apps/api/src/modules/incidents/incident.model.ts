import {
  INCIDENT_SOURCES,
  INCIDENT_STATUSES,
  SEVERITIES,
  type IncidentSource,
  type IncidentStatus,
  type Severity,
} from '@opswatch/shared';
import { model, Schema, type HydratedDocument, type Types } from 'mongoose';

export interface IIncident {
  number: number;
  title: string;
  description?: string | null;
  severity: Severity;
  status: IncidentStatus;
  source: IncidentSource;
  team: Types.ObjectId;
  services: Types.ObjectId[];
  commander?: Types.ObjectId | null;
  assignees: Types.ObjectId[];
  /** Null when raised by an alert rather than a person. */
  createdBy?: Types.ObjectId | null;
  /** How many escalation steps have fired (Phase 4). */
  escalationLevel: number;
  triggeredAt: Date;
  acknowledgedAt?: Date | null;
  resolvedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export type IncidentDocument = HydratedDocument<IIncident>;

const incidentSchema = new Schema<IIncident>(
  {
    number: { type: Number, required: true, unique: true },
    title: { type: String, required: true, trim: true, maxlength: 200 },
    description: { type: String, trim: true, maxlength: 5000, default: null },
    severity: { type: String, enum: SEVERITIES, required: true },
    status: { type: String, enum: INCIDENT_STATUSES, required: true, default: 'triggered' },
    source: { type: String, enum: INCIDENT_SOURCES, required: true, default: 'manual' },
    team: { type: Schema.Types.ObjectId, ref: 'Team', required: true },
    services: { type: [{ type: Schema.Types.ObjectId, ref: 'Service' }], default: [] },
    commander: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    assignees: { type: [{ type: Schema.Types.ObjectId, ref: 'User' }], default: [] },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    escalationLevel: { type: Number, required: true, default: 0 },
    triggeredAt: { type: Date, required: true, default: () => new Date() },
    acknowledgedAt: { type: Date, default: null },
    resolvedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

incidentSchema.index({ team: 1, status: 1, createdAt: -1 });
incidentSchema.index({ status: 1, createdAt: -1 });
incidentSchema.index({ services: 1 });

export const IncidentModel = model<IIncident>('Incident', incidentSchema);

export function incidentRef(number: number): string {
  return `INC-${number}`;
}
