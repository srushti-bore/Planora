import { z } from 'zod';
import type { ConversationRole } from '@/db/schema';

export const MAX_CONVERSATION_TITLE_LENGTH = 200;
export const MAX_AUTO_CONVERSATION_TITLE_LENGTH = 80;

export const conversationIdSchema = z.string().uuid('Invalid conversation ID');

export const createConversationSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(1, 'Conversation title cannot be empty')
      .max(
        MAX_CONVERSATION_TITLE_LENGTH,
        `Conversation title cannot exceed ${MAX_CONVERSATION_TITLE_LENGTH} characters`,
      )
      .optional(),
  })
  .strict();

export const renameConversationSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(1, 'Conversation title cannot be empty')
      .max(
        MAX_CONVERSATION_TITLE_LENGTH,
        `Conversation title cannot exceed ${MAX_CONVERSATION_TITLE_LENGTH} characters`,
      ),
  })
  .strict();

export type CreateConversationInput = z.infer<typeof createConversationSchema>;
export type RenameConversationInput = z.infer<typeof renameConversationSchema>;

export interface ConversationDto {
  id: string;
  userId: string;
  title: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ConversationMessageDto {
  id: string;
  conversationId: string;
  role: ConversationRole;
  parts: Array<Record<string, unknown>>;
  createdAt: string;
}

export interface ConversationDetailDto {
  conversation: ConversationDto;
  messages: ConversationMessageDto[];
}

/**
 * Derives a compact, normalized conversation title from the first user prompt.
 */
export function deriveConversationTitleFromPrompt(prompt: string): string | null {
  const normalized = prompt.replace(/\s+/g, ' ').trim();
  if (!normalized) {
    return null;
  }
  if (normalized.length <= MAX_AUTO_CONVERSATION_TITLE_LENGTH) {
    return normalized;
  }
  return `${normalized.slice(0, MAX_AUTO_CONVERSATION_TITLE_LENGTH - 1).trimEnd()}…`;
}

/**
 * Filters transient stream notification data parts before persisting assistant/user UI message parts.
 */
export function extractPersistableMessageParts(
  parts: ReadonlyArray<Record<string, unknown>>,
): Array<Record<string, unknown>> {
  const result: Array<Record<string, unknown>> = [];
  for (const part of parts) {
    if (!part || typeof part !== 'object' || typeof part.type !== 'string') {
      continue;
    }
    if (
      part.type.startsWith('data-') ||
      part.type === 'source-url' ||
      part.type === 'source-document'
    ) {
      continue;
    }
    if (part.type === 'text') {
      if (typeof part.text !== 'string' || part.text.length === 0) {
        continue;
      }
      result.push({ type: 'text', text: part.text });
      continue;
    }
    result.push(part);
  }
  return result;
}
