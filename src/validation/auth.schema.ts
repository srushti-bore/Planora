import { z } from 'zod';

export const SESSION_COOKIE_NAME = 'planora_session';

const normalizedEmailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .email('Please enter a valid email address')
  .max(255, 'Email must be at most 255 characters');

export const registerSchema = z
  .object({
    email: normalizedEmailSchema,
    name: z
      .string()
      .trim()
      .min(1, 'Name is required')
      .max(100, 'Name must be at most 100 characters'),
    password: z
      .string()
      .min(8, 'Password must be at least 8 characters')
      .max(128, 'Password must be at most 128 characters'),
  })
  .strict();

export const loginSchema = z
  .object({
    email: normalizedEmailSchema,
    password: z
      .string()
      .min(1, 'Password is required')
      .max(128, 'Password must be at most 128 characters'),
  })
  .strict();

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;

export interface AuthUserDto {
  id: string;
  email: string;
  name: string;
}
