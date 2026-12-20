import {
  ALERT_SOURCES,
  ALERT_STATUSES,
  SEVERITIES,
  type AlertSource,
  type AlertStatus,
  type Severity,
} from '@opswatch/shared';
import { model, Schema, type HydratedDocument, type Types } from 'mongoose';

/** One alert from a monitoring tool, identified by (source, dedupKey) across repeats. */
export interface IAlert {
  source: AlertSource;
  dedupKey: string;
  status: AlertStatus;
  title: string;
  description?: string | null;
  severity: Severity;
  /** The service name as the sender gave it, and the service it matched. */
  serviceName: string;
  service: Types.ObjectId;
  /** The incident it raised or was attached to most recently. */
  incident?: Types.ObjectId | null;
  /** Set while one request is opening an incident for it, so a duplicate can't open a second. */
  opening: boolean;
  occurrences: number;
  firstSeenAt: Date;
  lastSeenAt: Date;
  payload: Record<string, unknown>;
  createdAt: Date;
  updatedAt: Date;
}

export type AlertDocument = HydratedDocument<IAlert>;

const alertSchema = new Schema<IAlert>(
  {
    source: { type: String, enum: ALERT_SOURCES, required: true },
    dedupKey: { type: String, required: true, maxlength: 200 },
    status: { type: String, enum: ALERT_STATUSES, required: true },
    title: { type: String, required: true, maxlength: 200 },
    description: { type: String, maxlength: 5000, default: null },
    severity: { type: String, enum: SEVERITIES, required: true },
    serviceName: { type: String, required: true },
    service: { type: Schema.Types.ObjectId, ref: 'Service', required: true },
    incident: { type: Schema.Types.ObjectId, ref: 'Incident', default: null },
    opening: { type: Boolean, default: false },
    // No default: the ingest upsert's `$inc` sets it (to 1 on first arrival).
    occurrences: { type: Number, required: true },
    firstSeenAt: { type: Date, required: true },
    lastSeenAt: { type: Date, required: true },
    payload: { type: Schema.Types.Mixed, default: {} },
  },
  { timestamps: true, minimize: false },
);

alertSchema.index({ source: 1, dedupKey: 1 }, { unique: true });
alertSchema.index({ incident: 1, lastSeenAt: -1 });

export const AlertModel = model<IAlert>('Alert', alertSchema);
