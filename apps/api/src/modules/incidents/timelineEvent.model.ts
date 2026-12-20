import { TIMELINE_EVENT_TYPES, type TimelineEventType } from '@opswatch/shared';
import { model, Schema, type HydratedDocument, type Types } from 'mongoose';

/** One entry in an incident's history. Append-only. */
export interface ITimelineEvent {
  incident: Types.ObjectId;
  type: TimelineEventType;
  actor?: Types.ObjectId | null;
  /** Human-readable summary, e.g. "Status changed from triggered to acknowledged". */
  message: string;
  /** Structured details, e.g. `{ from, to }`. */
  payload: Record<string, unknown>;
  createdAt: Date;
}

export type TimelineEventDocument = HydratedDocument<ITimelineEvent>;

const timelineEventSchema = new Schema<ITimelineEvent>(
  {
    incident: { type: Schema.Types.ObjectId, ref: 'Incident', required: true },
    type: { type: String, enum: TIMELINE_EVENT_TYPES, required: true },
    actor: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    message: { type: String, required: true, maxlength: 6000 },
    payload: { type: Schema.Types.Mixed, default: {} },
  },
  { timestamps: { createdAt: true, updatedAt: false }, minimize: false },
);

timelineEventSchema.index({ incident: 1, createdAt: 1, _id: 1 });

export const TimelineEventModel = model<ITimelineEvent>('TimelineEvent', timelineEventSchema);
