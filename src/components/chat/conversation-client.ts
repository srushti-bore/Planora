import { getToolName, isToolUIPart } from 'ai';
import {
  MUTATING_TASK_TOOL_NAMES,
  parseToolOutputEnvelope,
  type PlanoraChatUIMessage,
} from '@/validation/chat.schema';
import type {
  ConversationDetailDto,
  ConversationDto,
  ConversationMessageDto,
} from '@/validation/conversation.schema';

export const CONVERSATIONS_URL = '/api/conversations';
export const ACTIVE_CONVERSATION_STORAGE_KEY = 'planora:activeConversationId';

async function readConversationError(response: Response): Promise<string> {
  try {
    const payload = (await response.json()) as { error?: { message?: string } };
    if (payload?.error?.message) {
      return payload.error.message;
    }
  } catch {
    // Ignore non-JSON payloads
  }
  return `Request failed with status ${response.status}`;
}

export async function fetchConversations(): Promise<ConversationDto[]> {
  const response = await fetch(CONVERSATIONS_URL, { cache: 'no-store' });
  if (!response.ok) {
    throw new Error(await readConversationError(response));
  }
  const data = (await response.json()) as { conversations?: ConversationDto[] };
  return Array.isArray(data?.conversations) ? data.conversations : [];
}

export async function createConversation(title?: string): Promise<ConversationDto | null> {
  const response = await fetch(CONVERSATIONS_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(title ? { title } : {}),
  });
  if (!response.ok) {
    throw new Error(await readConversationError(response));
  }
  const data = (await response.json()) as { conversation?: ConversationDto };
  return data?.conversation ?? null;
}

export async function fetchConversationDetail(id: string): Promise<ConversationDetailDto> {
  const response = await fetch(`${CONVERSATIONS_URL}/${encodeURIComponent(id)}`, {
    cache: 'no-store',
  });
  if (!response.ok) {
    throw new Error(await readConversationError(response));
  }
  return (await response.json()) as ConversationDetailDto;
}

export async function renameConversation(id: string, title: string): Promise<ConversationDto> {
  const response = await fetch(`${CONVERSATIONS_URL}/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ title }),
  });
  if (!response.ok) {
    throw new Error(await readConversationError(response));
  }
  const data = (await response.json()) as { conversation: ConversationDto };
  return data.conversation;
}

export async function deleteConversation(id: string): Promise<void> {
  const response = await fetch(`${CONVERSATIONS_URL}/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
  if (!response.ok) {
    throw new Error(await readConversationError(response));
  }
}

export function toPlanoraChatUIMessages(
  messages: ReadonlyArray<ConversationMessageDto>,
): PlanoraChatUIMessage[] {
  return messages.map((msg) => ({
    id: msg.id,
    role: msg.role,
    parts: msg.parts as unknown as PlanoraChatUIMessage['parts'],
  }));
}

/**
 * Scans assistant messages for newly completed mutating tool invocations, marking seen toolCallIds.
 */
export function hasNewSuccessfulMutatingTool(
  messages: ReadonlyArray<PlanoraChatUIMessage>,
  seenToolCallIds: Set<string>,
): boolean {
  let detected = false;
  for (const message of messages) {
    if (message.role !== 'assistant') {
      continue;
    }
    for (const part of message.parts) {
      if (!isToolUIPart(part) || part.state !== 'output-available') {
        continue;
      }
      if (seenToolCallIds.has(part.toolCallId)) {
        continue;
      }
      if (!MUTATING_TASK_TOOL_NAMES.has(getToolName(part))) {
        continue;
      }
      if (parseToolOutputEnvelope(part.output)?.ok) {
        seenToolCallIds.add(part.toolCallId);
        detected = true;
      }
    }
  }
  return detected;
}
