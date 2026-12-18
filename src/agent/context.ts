import { nowUtc } from '@/lib/dates';
import { getEnv } from '@/lib/env';
import { ValidationError } from '@/lib/errors';

export interface AgentContext {
  readonly userId: string;
  readonly conversationId?: string;
  readonly now: Date;
  readonly timeZone: string;
}

export interface CreateAgentContextParams {
  userId: string;
  conversationId?: string;
  now?: Date;
  timeZone?: string;
}

/**
 * Constructs an immutable per-request AgentContext with server-resolved userId and timezone (`FR-AGENT-007`).
 */
export function createAgentContext(params: CreateAgentContextParams): AgentContext {
  const userId = params.userId.trim();
  if (!userId) {
    throw new ValidationError('Server userId is required for agent execution');
  }

  const timeZone = params.timeZone?.trim() || getEnv().APP_TIMEZONE;
  try {
    Intl.DateTimeFormat(undefined, { timeZone });
  } catch {
    throw new ValidationError(`Invalid agent timezone: ${timeZone}`);
  }

  return Object.freeze({
    userId,
    ...(params.conversationId ? { conversationId: params.conversationId } : {}),
    now: params.now ?? nowUtc(),
    timeZone,
  });
}
