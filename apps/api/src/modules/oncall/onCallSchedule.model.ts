import { model, Schema, type HydratedDocument, type Types } from 'mongoose';

export interface IOverride {
  user: Types.ObjectId;
  from: Date;
  to: Date;
}

export interface IEscalationStep {
  delayMinutes: number;
  targetType: 'user' | 'schedule';
  targetUser?: Types.ObjectId | null;
}

/** A team's on-call rotation and escalation policy. One per team. */
export interface IOnCallSchedule {
  name: string;
  team: Types.ObjectId;
  timezone: string;
  rotation: {
    users: Types.ObjectId[];
    shiftLengthHours: number;
    startsAt: Date;
  };
  overrides: IOverride[];
  escalationPolicy: IEscalationStep[];
  createdAt: Date;
  updatedAt: Date;
}

export type OnCallScheduleDocument = HydratedDocument<IOnCallSchedule>;

const overrideSchema = new Schema<IOverride>(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    from: { type: Date, required: true },
    to: { type: Date, required: true },
  },
  { _id: false },
);

const stepSchema = new Schema<IEscalationStep>(
  {
    delayMinutes: { type: Number, required: true, min: 1 },
    targetType: { type: String, enum: ['user', 'schedule'], required: true },
    targetUser: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { _id: false },
);

const onCallScheduleSchema = new Schema<IOnCallSchedule>(
  {
    name: { type: String, required: true, trim: true, maxlength: 100 },
    team: { type: Schema.Types.ObjectId, ref: 'Team', required: true, unique: true },
    timezone: { type: String, required: true, default: 'UTC' },
    rotation: {
      users: { type: [{ type: Schema.Types.ObjectId, ref: 'User' }], required: true },
      shiftLengthHours: { type: Number, required: true, min: 1 },
      startsAt: { type: Date, required: true },
    },
    overrides: { type: [overrideSchema], default: [] },
    escalationPolicy: { type: [stepSchema], default: [] },
  },
  { timestamps: true },
);

export const OnCallScheduleModel = model<IOnCallSchedule>('OnCallSchedule', onCallScheduleSchema);
