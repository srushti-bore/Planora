import {
  convertToModelMessages,
  createUIMessageStream,
  streamText,
  toUIMessageStream,
  type LanguageModelUsage,
  type TextStreamPart,
  type ToolSet,
  type UIMessage,
} from 'ai';
import {
  createBudgetWarningChunk,
  createChatStreamResponse,
  createModelFallbackChunk,
  formatStreamErrorMessage,
  type PlanoraChatUIMessage,
} from '@/agent/chat-contract';
import {
  createModelRegistry,
  executeWithModelFallback,
  selectModelRoleForComplexity,
  type ModelFallbackNotification,
  type ModelRegistry,
  type RegisteredModelDescriptor,
} from '@/agent/model';
import { buildPhase2SystemPrompt } from '@/agent/prompts';
import {
  mapProviderError,
  resolveModelRoleConfig,
  sanitizeProviderErrorMessage,
} from '@/agent/provider';
import { getEnv, type AppEnv } from '@/lib/env';
import { ModelUnavailableError } from '@/lib/errors';
import { logger } from '@/lib/logger';
import { usageService, type ReportedTokenUsage } from '@/services/usage.service';
import {
  applyChatHistoryWindow,
  clampMaxOutputTokens,
  extractLatestUserPromptText,
  type ChatRequestInput,
} from '@/validation/chat.schema';

export interface RunChatParams {
  input: ChatRequestInput;
  userId: string;
  requestId: string;
  abortSignal?: AbortSignal;
  now?: Date;
  envOverride?: AppEnv;
  registryOverride?: ModelRegistry;
}

type ChatTextStreamPart = TextStreamPart<ToolSet>;
type ChatStreamTextResult = ReturnType<typeof streamText<ToolSet>>;

interface PrimedStreamResult {
  streamResult: ChatStreamTextResult;
  prefetchedParts: ChatTextStreamPart[];
  reader: ReadableStreamDefaultReader<ChatTextStreamPart>;
}

/**
 * Reads stream parts up to the first text-delta or finish event before sending HTTP 200 headers.
 * Throws pre-output provider/stream errors so bounded 1-hop fallback or HTTP 503 can occur cleanly.
 */
async function primeStreamTextResult(
  streamResult: ChatStreamTextResult,
): Promise<PrimedStreamResult> {
  const reader = streamResult.stream.getReader();
  const prefetchedParts: ChatTextStreamPart[] = [];

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) {
        break;
      }
      if (value.type === 'error') {
        throw value.error;
      }
      prefetchedParts.push(value);
      if (value.type === 'text-delta' || value.type === 'finish') {
        break;
      }
    }
    return { streamResult, prefetchedParts, reader };
  } catch (err) {
    await reader.cancel().catch(() => {});
    throw err;
  }
}

function toReportedUsage(usage: LanguageModelUsage | undefined): ReportedTokenUsage | undefined {
  if (!usage) {
    return undefined;
  }
  if (typeof usage.inputTokens !== 'number' && typeof usage.outputTokens !== 'number') {
    return undefined;
  }
  return {
    inputTokens: usage.inputTokens,
    outputTokens: usage.outputTokens,
    totalTokens: usage.totalTokens,
  };
}

/**
 * Executes the Phase 2 chat backend pipeline:
 * 1. Apply bounded history window and output token clamp.
 * 2. Perform concurrency-safe ₹25 budget reservation BEFORE provider invocation.
 * 3. Build Free-Tier Gemini model registry and select FAST/ADVANCED role.
 * 4. Construct Phase 2 system prompt (date/time/APP_TIMEZONE, adaptive language, untrusted data, no tools).
 * 5. Stream Gemini response with bounded 1-hop fallback before output starts.
 * 6. Emit fallback/budget-warning UI stream parts and finalize usage_records safely.
 */
export async function runChat(params: RunChatParams): Promise<Response> {
  const env = params.envOverride ?? getEnv();
  const now = params.now ?? new Date();
  const windowedMessages = applyChatHistoryWindow(params.input.messages, env.MAX_HISTORY_MESSAGES);
  const promptText = extractLatestUserPromptText(windowedMessages);
  const maxOutputTokens = clampMaxOutputTokens(env.MAX_OUTPUT_TOKENS);

  const complexity = selectModelRoleForComplexity({
    promptText,
    messageCount: windowedMessages.length,
  });
  const configuredRoles = params.registryOverride
    ? params.registryOverride.config.roles
    : resolveModelRoleConfig(env);
  const initialModelId = configuredRoles[complexity.role] || 'unconfigured';

  // Step 3: Concurrency-safe budget preflight BEFORE provider bootstrap or Gemini invocation
  const reservation = await usageService.reserveBudgetForChat({
    userId: params.userId,
    requestId: params.requestId,
    modelId: initialModelId,
    modelRole: complexity.role,
    promptText,
    maxOutputTokens,
    now,
  });

  let reservationFinalized = false;
  const finalizeSafely = async (args: {
    modelId: string;
    modelRole: RegisteredModelDescriptor['role'];
    status: 'COMPLETED' | 'ABORTED' | 'FAILED';
    fallbackUsed: boolean;
    reportedUsage?: ReportedTokenUsage;
    fallbackInputText?: string;
    fallbackOutputText?: string;
  }) => {
    if (reservationFinalized) {
      return null;
    }
    reservationFinalized = true;
    try {
      return await usageService.finalizeUsageReservation({
        userId: params.userId,
        reservationId: reservation.reservationId,
        modelId: args.modelId,
        modelRole: args.modelRole,
        status: args.status,
        fallbackUsed: args.fallbackUsed,
        reportedUsage: args.reportedUsage,
        fallbackInputText: args.fallbackInputText,
        fallbackOutputText: args.fallbackOutputText,
        now,
      });
    } catch (persistErr) {
      logger.error('ai_usage_finalize_failed', {
        requestId: params.requestId,
        reservationId: reservation.reservationId,
        error:
          persistErr instanceof Error
            ? sanitizeProviderErrorMessage(persistErr.message)
            : 'unknown_error',
      });
      return null;
    }
  };

  let registry: ModelRegistry;
  try {
    registry = params.registryOverride ?? createModelRegistry({ env });
  } catch (err) {
    await finalizeSafely({
      modelId: initialModelId,
      modelRole: complexity.role,
      status: 'FAILED',
      fallbackUsed: false,
      fallbackInputText: '',
      fallbackOutputText: '',
    });
    throw err;
  }

  const systemPrompt = buildPhase2SystemPrompt({
    now,
    timeZone: env.APP_TIMEZONE,
  });
  const modelMessages = await convertToModelMessages(
    windowedMessages as unknown as Array<Omit<UIMessage, 'id'>>,
  );

  let fallbackNotification: ModelFallbackNotification | null = null;
  let primedExecution: Awaited<ReturnType<typeof executeWithModelFallback<PrimedStreamResult>>>;

  try {
    primedExecution = await executeWithModelFallback<PrimedStreamResult>({
      registry,
      preferredRole: complexity.role,
      isMutatingOperation: false,
      onFallback: (notification) => {
        fallbackNotification = notification;
      },
      execute: async (selection) => {
        const result = streamText({
          model: selection.model,
          system: systemPrompt,
          messages: modelMessages,
          maxOutputTokens,
          maxRetries: 0,
          abortSignal: params.abortSignal,
        });
        return primeStreamTextResult(result);
      },
    });
  } catch (err) {
    await finalizeSafely({
      modelId: initialModelId,
      modelRole: complexity.role,
      status: params.abortSignal?.aborted ? 'ABORTED' : 'FAILED',
      fallbackUsed: fallbackNotification !== null,
      fallbackInputText: promptText,
      fallbackOutputText: '',
    });
    if (err instanceof ModelUnavailableError) {
      throw err;
    }
    throw mapProviderError(err).appError;
  }

  const {
    result: { streamResult, prefetchedParts, reader },
    roleUsed,
    modelUsed,
    fallbackUsed,
  } = primedExecution;

  let accumulatedText = '';
  for (const part of prefetchedParts) {
    if (part.type === 'text-delta') {
      accumulatedText += part.text;
    }
  }

  let streamErrored = false;
  let streamAborted = Boolean(params.abortSignal?.aborted);

  const replayedTextStream = new ReadableStream<ChatTextStreamPart>({
    async start(controller) {
      for (const part of prefetchedParts) {
        controller.enqueue(part);
      }
    },
    async pull(controller) {
      try {
        const { value, done } = await reader.read();
        if (done) {
          controller.close();
          return;
        }
        if (value.type === 'text-delta') {
          accumulatedText += value.text;
        }
        if (value.type === 'error') {
          streamErrored = true;
          logger.error('ai_stream_error', {
            requestId: params.requestId,
            modelId: modelUsed,
            error:
              value.error instanceof Error
                ? sanitizeProviderErrorMessage(value.error.message)
                : 'unknown_error',
          });
          controller.enqueue({
            ...value,
            error: new Error(formatStreamErrorMessage(value.error)),
          });
          return;
        }
        if (value.type === 'abort') {
          streamAborted = true;
        }
        controller.enqueue(value);
      } catch (err) {
        if (params.abortSignal?.aborted) {
          streamAborted = true;
        } else {
          streamErrored = true;
        }
        controller.error(err);
      }
    },
    async cancel() {
      streamAborted = true;
      await reader.cancel().catch(() => {});
    },
  });

  const uiStream = createUIMessageStream<PlanoraChatUIMessage>({
    onError: (err) => {
      if (params.abortSignal?.aborted) {
        streamAborted = true;
      } else {
        streamErrored = true;
      }
      logger.error('ai_stream_error', {
        requestId: params.requestId,
        modelId: modelUsed,
        error: err instanceof Error ? sanitizeProviderErrorMessage(err.message) : 'unknown_error',
      });
      return formatStreamErrorMessage(err);
    },
    execute: async ({ writer }) => {
      if (fallbackNotification) {
        writer.write(createModelFallbackChunk(fallbackNotification));
      }

      const converted = toUIMessageStream<ToolSet, PlanoraChatUIMessage>({
        stream: replayedTextStream,
      });
      writer.merge(converted);

      let reportedUsage: ReportedTokenUsage | undefined;
      try {
        const rawUsage = await streamResult.usage;
        reportedUsage = toReportedUsage(rawUsage);
      } catch {
        // Usage unavailable on aborted/failed stream -> finalizeSafely applies ESTIMATED_FALLBACK
      }

      const isAborted = streamAborted || Boolean(params.abortSignal?.aborted);
      const terminalStatus: 'COMPLETED' | 'ABORTED' | 'FAILED' = isAborted
        ? 'ABORTED'
        : streamErrored
          ? 'FAILED'
          : 'COMPLETED';

      const finalized = await finalizeSafely({
        modelId: modelUsed,
        modelRole: roleUsed,
        status: terminalStatus,
        fallbackUsed,
        reportedUsage,
        fallbackInputText: promptText,
        fallbackOutputText: accumulatedText,
      });

      if (finalized && finalized.summary.status === 'WARNING') {
        writer.write(createBudgetWarningChunk(finalized.summary));
      }
    },
  });

  return createChatStreamResponse({
    stream: uiStream,
    requestId: params.requestId,
  });
}
