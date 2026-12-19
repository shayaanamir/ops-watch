import { GLOBAL_ROLES, type AuthUser, type GlobalRole } from '@opswatch/shared';
import { model, Schema, type HydratedDocument } from 'mongoose';
import { toJSONOptions } from '../../db/toJSON';

export interface IUser {
  name: string;
  email: string;
  /** bcrypt hash. Not selected unless asked for with `.select('+passwordHash')`. */
  passwordHash: string;
  globalRole: GlobalRole;
  isActive: boolean;
  lastLoginAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

export type UserDocument = HydratedDocument<IUser>;

const userSchema = new Schema<IUser>(
  {
    name: { type: String, required: true, trim: true, maxlength: 100 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true, select: false },
    globalRole: { type: String, enum: GLOBAL_ROLES, default: 'member', required: true },
    isActive: { type: Boolean, default: true, required: true },
    lastLoginAt: { type: Date },
  },
  {
    timestamps: true,
    toJSON: {
      ...toJSONOptions,
      transform: (_doc: unknown, ret: Record<string, unknown>) => {
        delete ret._id;
        delete ret.passwordHash;
        return ret;
      },
    },
  },
);

export const UserModel = model<IUser>('User', userSchema);

/** The public shape of a user. Built field by field so nothing sensitive can leak. */
export function toAuthUser(user: UserDocument): AuthUser {
  return {
    id: user.id as string,
    name: user.name,
    email: user.email,
    globalRole: user.globalRole,
    isActive: user.isActive,
    lastLoginAt: user.lastLoginAt ? user.lastLoginAt.toISOString() : null,
    createdAt: user.createdAt.toISOString(),
  };
}
