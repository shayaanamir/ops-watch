import { TEAM_ROLES, type TeamRole } from '@opswatch/shared';
import { model, Schema, type HydratedDocument, type Types } from 'mongoose';

export interface ITeamMember {
  user: Types.ObjectId;
  role: TeamRole;
  addedAt: Date;
}

export interface ITeam {
  name: string;
  slug: string;
  description?: string | null;
  members: ITeamMember[];
  createdAt: Date;
  updatedAt: Date;
}

export type TeamDocument = HydratedDocument<ITeam>;

const memberSchema = new Schema<ITeamMember>(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    role: { type: String, enum: TEAM_ROLES, required: true },
    addedAt: { type: Date, default: () => new Date(), required: true },
  },
  { _id: false },
);

const teamSchema = new Schema<ITeam>(
  {
    name: { type: String, required: true, trim: true, maxlength: 100 },
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true },
    description: { type: String, trim: true, maxlength: 500, default: null },
    members: { type: [memberSchema], default: [] },
  },
  { timestamps: true },
);

teamSchema.index({ 'members.user': 1 });

export const TeamModel = model<ITeam>('Team', teamSchema);
