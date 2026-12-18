import {
  UI_MESSAGE_STREAM_HEADERS,
  createUIMessageStreamResponse,
  type InferUIMessageChunk,
} from 'ai';
import type { ModelFallbackNotification } from '@/agent/model';
import { mapProviderError } from '@/agent/provider';
import { BudgetExceededError } from '@/lib/errors';
import type { PlanoraChatDataParts, PlanoraChatUIMessage } from '@/validation/chat.schema';
import type { UsageSummaryDto } from '@/validation/usage.schema';

export type { PlanoraChatDataParts, PlanoraChatUIMessage };
export type PlanoraChatStreamChunk = InferUIMessageChunk<PlanoraChatUIMessage>;

export const CHAT_STREAM_HEADERS = UI_MESSAGE_STREAM_HEADERS;

export function createModelFallbackChunk(
  notification: ModelFallbackNotification,
): PlanoraChatStreamChunk {
  return {
    type: 'data-model-fallback',
    data: {
      previousModel: notification.previousModel,
      backupModel: notification.backupModel,
      reason: notification.reason,
    },
  };
}

export function createBudgetWarningChunk(summary: UsageSummaryDto): PlanoraChatStreamChunk {
  return {
    type: 'data-budget-warning',
    data: {
      status: 'WARNING',
      budgetInr: summary.budgetInr,
      spentInr: summary.spentInr,
      thresholdPct: summary.warningThresholdPct,
      message: `Estimated AI usage reached ₹${summary.spentInr.toFixed(2)} of your ₹${summary.budgetInr} monthly budget (${summary.percentUsed.toFixed(0)}%).`,
    },
  };
}

/**
 * Maps mid-stream errors to a friendly sanitized message suitable for UI stream error chunks.
 */
export function formatStreamErrorMessage(err: unknown): string {
  if (err instanceof BudgetExceededError) {
    return err.message;
  }
  const mapped = mapProviderError(err);
  return mapped.appError.message;
}

/**
 * Wraps a UI message ReadableStream in a Response carrying AI SDK v7 UI stream headers + x-request-id.
 */
export function createChatStreamResponse(params: {
  stream: ReadableStream<PlanoraChatStreamChunk>;
  requestId: string;
  status?: number;
}): Response {
  return createUIMessageStreamResponse({
    stream: params.stream,
    status: params.status ?? 200,
    headers: {
      'x-request-id': params.requestId,
    },
  });
}
