import { POSTMORTEM_STATUSES, type PostmortemStatus } from '@opswatch/shared';
import { model, Schema, type HydratedDocument, type Types } from 'mongoose';

export interface IActionItem {
  text: string;
  owner?: Types.ObjectId | null;
  dueDate?: Date | null;
  done: boolean;
}

/** One per incident: what happened, why, and what we'll do about it. */
export interface IPostmortem {
  incident: Types.ObjectId;
  summary: string;
  rootCause: string;
  impact: string;
  actionItems: IActionItem[];
  status: PostmortemStatus;
  publishedAt?: Date | null;
  updatedBy?: Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

export type PostmortemDocument = HydratedDocument<IPostmortem>;

const actionItemSchema = new Schema<IActionItem>(
  {
    text: { type: String, required: true, trim: true, maxlength: 500 },
    owner: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    dueDate: { type: Date, default: null },
    done: { type: Boolean, default: false },
  },
  { _id: false },
);

const postmortemSchema = new Schema<IPostmortem>(
  {
    incident: { type: Schema.Types.ObjectId, ref: 'Incident', required: true, unique: true },
    summary: { type: String, default: '', maxlength: 10000 },
    rootCause: { type: String, default: '', maxlength: 10000 },
    impact: { type: String, default: '', maxlength: 10000 },
    actionItems: { type: [actionItemSchema], default: [] },
    status: { type: String, enum: POSTMORTEM_STATUSES, required: true, default: 'draft' },
    publishedAt: { type: Date, default: null },
    updatedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true },
);

export const PostmortemModel = model<IPostmortem>('Postmortem', postmortemSchema);
