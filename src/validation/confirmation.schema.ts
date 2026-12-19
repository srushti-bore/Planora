import { z } from 'zod';
import type { RecurrenceScope } from './recurrence.schema';

export type PendingActionStatus = 'PENDING' | 'CONFIRMED' | 'CANCELLED' | 'EXPIRED';

export const DEFAULT_CONFIRMATION_TTL_MS = 10 * 60 * 1000;

export const confirmationIdSchema = z.string().uuid('Invalid confirmation ID');

export const listConfirmationsQuerySchema = z
  .object({
    conversationId: z.string().uuid('Invalid conversation ID').optional(),
    limit: z.coerce.number().int().min(1).max(100).default(25),
  })
  .strict();

export interface PendingActionPayloadDto {
  taskId: string;
  title: string;
  recurrenceScope?: RecurrenceScope;
}

export interface PendingActionDto {
  id: string;
  userId: string;
  conversationId: string | null;
  actionType: string;
  payload: PendingActionPayloadDto;
  status: PendingActionStatus;
  createdAt: string;
  expiresAt: string;
  resolvedAt: string | null;
}

export interface ConfirmActionResponseDto {
  action: PendingActionDto;
  deletedTaskId: string;
}

export interface CancelActionResponseDto {
  action: PendingActionDto;
}
