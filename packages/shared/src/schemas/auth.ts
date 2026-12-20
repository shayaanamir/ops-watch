import { z } from 'zod';
import { GLOBAL_ROLES } from '../constants';
import { paginationQuerySchema, trimmedString } from './common';

export const emailSchema = z.string().trim().toLowerCase().pipe(z.email());

/** bcrypt ignores everything after the first 72 bytes, so longer passwords are refused. */
export const MAX_PASSWORD_BYTES = 72;

/** At least 10 characters with a letter and a digit, at most 72 bytes (UTF-8). */
export const passwordSchema = z
  .string()
  .min(10, 'Must be at least 10 characters')
  .refine(
    (s) => new TextEncoder().encode(s).length <= MAX_PASSWORD_BYTES,
    'Must be at most 72 bytes (72 plain letters, fewer with accents or symbols)',
  )
  .regex(/[A-Za-z]/, 'Must contain a letter')
  .regex(/\d/, 'Must contain a number');

export const registerSchema = z.object({
  name: trimmedString(100),
  email: emailSchema,
  password: passwordSchema,
});
export type RegisterInput = z.infer<typeof registerSchema>;

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1).max(128),
});
export type LoginInput = z.infer<typeof loginSchema>;

export const createUserSchema = registerSchema.extend({
  globalRole: z.enum(GLOBAL_ROLES).default('member'),
});
export type CreateUserInput = z.infer<typeof createUserSchema>;

export const updateUserSchema = z
  .object({
    name: trimmedString(100),
    globalRole: z.enum(GLOBAL_ROLES),
    isActive: z.boolean(),
  })
  .partial();
export type UpdateUserInput = z.infer<typeof updateUserSchema>;

export const listUsersQuerySchema = paginationQuerySchema.extend({
  /** Matches name or email, case-insensitively. */
  q: z.string().trim().max(100).optional(),
  /** Admins only: include deactivated accounts. */
  includeInactive: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true'),
});
export type ListUsersQuery = z.infer<typeof listUsersQuerySchema>;
