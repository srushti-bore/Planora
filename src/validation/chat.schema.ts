import type { UIMessage } from 'ai';
import { z } from 'zod';

export type FallbackNotificationReason = 'rate_limit' | 'provider_unavailable' | 'timeout';

export interface ModelFallbackNotificationDto {
  previousModel: string;
  backupModel: string;
  reason: FallbackNotificationReason;
}

export interface BudgetWarningNotificationDto {
  status: 'WARNING';
  budgetInr: number;
  spentInr: number;
  thresholdPct: number;
  message: string;
}

export type PlanoraChatDataParts = {
  'model-fallback': ModelFallbackNotificationDto;
  'budget-warning': BudgetWarningNotificationDto;
};

export type PlanoraChatUIMessage = UIMessage<unknown, PlanoraChatDataParts>;

export const MAX_CHAT_MESSAGE_CHARS = 4000;
export const MAX_CHAT_MESSAGES_PAYLOAD = 100;
export const MAX_CHAT_OUTPUT_TOKENS_CEILING = 4096;

export const MUTATING_TASK_TOOL_NAMES: ReadonlySet<string> = new Set([
  'createTask',
  'updateTask',
  'completeTask',
]);

export interface ParsedToolEnvelope {
  ok: boolean;
  confirmationRequired: boolean;
  confirmationId?: string;
  taskId?: string;
  title?: string;
  recurrenceScope?: string;
  expiresAt?: string;
  data?: Record<string, unknown>;
  errorCode?: string;
  errorMessage?: string;
}

/**
 * Safely parses an unknown tool execution output into a typed envelope summary for UI rendering.
 */
export function parseToolOutputEnvelope(output: unknown): ParsedToolEnvelope | null {
  if (!output || typeof output !== 'object' || Array.isArray(output)) {
    return null;
  }
  const record = output as Record<string, unknown>;
  if (record.ok === true) {
    const data =
      record.data && typeof record.data === 'object' && !Array.isArray(record.data)
        ? (record.data as Record<string, unknown>)
        : undefined;
    const confirmationRequired = data?.status === 'confirmation_required';
    return {
      ok: true,
      confirmationRequired,
      confirmationId: typeof data?.confirmationId === 'string' ? data.confirmationId : undefined,
      taskId: typeof data?.taskId === 'string' ? data.taskId : undefined,
      title: typeof data?.title === 'string' ? data.title : undefined,
      recurrenceScope: typeof data?.recurrenceScope === 'string' ? data.recurrenceScope : undefined,
      expiresAt: typeof data?.expiresAt === 'string' ? data.expiresAt : undefined,
      data,
    };
  }
  if (record.ok === false) {
    const errObj =
      record.error && typeof record.error === 'object' && !Array.isArray(record.error)
        ? (record.error as Record<string, unknown>)
        : undefined;
    return {
      ok: false,
      confirmationRequired: false,
      errorCode: typeof errObj?.code === 'string' ? errObj.code : 'TOOL_ERROR',
      errorMessage: typeof errObj?.message === 'string' ? errObj.message : 'Tool execution failed.',
    };
  }
  return null;
}

export const chatTextPartSchema = z
  .object({
    type: z.literal('text'),
    text: z.string().max(MAX_CHAT_MESSAGE_CHARS, 'Message text exceeds maximum allowed length'),
  })
  .passthrough();

export const chatIncomingMessageSchema = z
  .object({
    id: z.string().min(1).max(128).optional(),
    role: z.enum(['user', 'assistant']),
    parts: z.array(z.record(z.string(), z.unknown())).min(1, 'Message parts cannot be empty'),
  })
  .passthrough();

export type ChatIncomingMessage = z.infer<typeof chatIncomingMessageSchema>;

/**
 * Extracts concatenated trimmed text from a UI message's text parts.
 */
export function extractMessageText(message: Pick<ChatIncomingMessage, 'parts'>): string {
  const chunks: string[] = [];
  for (const part of message.parts) {
    if (part.type === 'text' && typeof part.text === 'string') {
      chunks.push(part.text);
    }
  }
  return chunks.join('\n').trim();
}

export const chatRequestSchema = z
  .object({
    conversationId: z.string().uuid('Invalid conversation ID').optional(),
    messages: z
      .array(chatIncomingMessageSchema)
      .min(1, 'At least one message is required')
      .max(MAX_CHAT_MESSAGES_PAYLOAD, 'Too many messages in request'),
  })
  .strict()
  .superRefine((data, ctx) => {
    for (let i = 0; i < data.messages.length; i += 1) {
      const msg = data.messages[i];
      if (!msg) continue;
      const text = extractMessageText(msg);
      if (text.length > MAX_CHAT_MESSAGE_CHARS) {
        ctx.addIssue({
          code: 'custom',
          path: ['messages', i, 'parts'],
          message: `Message text must not exceed ${MAX_CHAT_MESSAGE_CHARS} characters`,
        });
      }
      if (msg.role === 'user' && text.length === 0) {
        ctx.addIssue({
          code: 'custom',
          path: ['messages', i, 'parts'],
          message: 'User message must contain non-empty text',
        });
      }
    }

    const lastMessage = data.messages[data.messages.length - 1];
    if (lastMessage && lastMessage.role !== 'user') {
      ctx.addIssue({
        code: 'custom',
        path: ['messages'],
        message: 'The final message in the request must be a user message',
      });
    }
  });

export type ChatRequestInput = z.infer<typeof chatRequestSchema>;

/**
 * Bounds incoming UI messages to the most recent MAX_HISTORY_MESSAGES window (FR-AGENT-012).
 */
export function applyChatHistoryWindow<T extends ChatIncomingMessage>(
  messages: readonly T[],
  maxHistoryMessages: number,
): T[] {
  const limit =
    Number.isFinite(maxHistoryMessages) && maxHistoryMessages >= 1
      ? Math.floor(maxHistoryMessages)
      : 1;
  if (messages.length <= limit) {
    return [...messages];
  }
  return messages.slice(messages.length - limit);
}

/**
 * Extracts trimmed prompt text from the latest user message in a validated chat request.
 */
export function extractLatestUserPromptText(messages: readonly ChatIncomingMessage[]): string {
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const msg = messages[i];
    if (msg && msg.role === 'user') {
      return extractMessageText(msg);
    }
  }
  return '';
}

/**
 * Clamps configured output token cap to a safe positive integer within the server ceiling.
 */
export function clampMaxOutputTokens(
  configuredTokens: number,
  ceiling: number = MAX_CHAT_OUTPUT_TOKENS_CEILING,
): number {
  if (!Number.isFinite(configuredTokens) || configuredTokens < 1) {
    return 1024;
  }
  return Math.min(Math.floor(configuredTokens), ceiling);
}
