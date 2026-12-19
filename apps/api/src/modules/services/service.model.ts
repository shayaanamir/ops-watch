import {
  SERVICE_STATUSES,
  SERVICE_TIERS,
  type ServiceStatus,
  type ServiceTier,
} from '@opswatch/shared';
import { model, Schema, type HydratedDocument, type Types } from 'mongoose';

export interface IService {
  name: string;
  team: Types.ObjectId;
  description?: string | null;
  tier: ServiceTier;
  runbookUrl?: string | null;
  status: ServiceStatus;
  createdAt: Date;
  updatedAt: Date;
}

export type ServiceDocument = HydratedDocument<IService>;

/** Case-insensitive comparison, used for the unique name index and name lookups. */
export const SERVICE_NAME_COLLATION = { locale: 'en', strength: 2 } as const;

const serviceSchema = new Schema<IService>(
  {
    name: { type: String, required: true, trim: true, maxlength: 100 },
    team: { type: Schema.Types.ObjectId, ref: 'Team', required: true, index: true },
    description: { type: String, trim: true, maxlength: 500, default: null },
    tier: { type: String, enum: SERVICE_TIERS, required: true, default: 'tier2' },
    runbookUrl: { type: String, trim: true, default: null },
    status: { type: String, enum: SERVICE_STATUSES, required: true, default: 'operational' },
  },
  { timestamps: true },
);

// Names are unique across all teams, ignoring case: alert webhooks find a service by name.
serviceSchema.index({ name: 1 }, { unique: true, collation: SERVICE_NAME_COLLATION });
serviceSchema.index({ team: 1, status: 1 });

export const ServiceModel = model<IService>('Service', serviceSchema);
