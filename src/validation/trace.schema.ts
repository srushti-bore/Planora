import { z } from 'zod';

export type ToolCallLogStatus = 'success' | 'error';

export interface CreateToolCallLogInput {
  userId: string;
  conversationId?: string | null;
  messageId?: string | null;
  requestId: string;
  stepIndex: number;
  toolName: string;
  arguments: Record<string, unknown>;
  result: Record<string, unknown>;
  status: ToolCallLogStatus;
  durationMs: number;
  createdAt?: Date;
}

export const listTracesQuerySchema = z
  .object({
    conversationId: z.string().uuid('Invalid conversation ID').optional(),
    limit: z.coerce.number().int().min(1).max(200).default(50),
  })
  .strict();

export type ListTracesQuery = z.infer<typeof listTracesQuerySchema>;

export interface ToolCallLogDto {
  id: string;
  userId: string;
  conversationId: string | null;
  messageId: string | null;
  requestId: string;
  stepIndex: number;
  toolName: string;
  arguments: Record<string, unknown>;
  result: Record<string, unknown>;
  status: ToolCallLogStatus;
  durationMs: number;
  createdAt: string;
}
