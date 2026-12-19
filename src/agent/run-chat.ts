import {
  convertToModelMessages,
  createUIMessageStream,
  stepCountIs,
  streamText,
  toUIMessageStream,
  type LanguageModelUsage,
  type TextStreamPart,
  type UIMessage,
} from 'ai';
import {
  createBudgetWarningChunk,
  createChatStreamResponse,
  createModelFallbackChunk,
  formatStreamErrorMessage,
  type PlanoraChatUIMessage,
} from '@/agent/chat-contract';
import { createAgentContext } from '@/agent/context';
import {
  createModelRegistry,
  executeWithModelFallback,
  selectModelRoleForComplexity,
  type ModelFallbackNotification,
  type ModelRegistry,
  type RegisteredModelDescriptor,
} from '@/agent/model';
import { buildAgentSystemPrompt } from '@/agent/prompts';
import {
  mapProviderError,
  resolveModelRoleConfig,
  sanitizeProviderErrorMessage,
} from '@/agent/provider';
import { createToolTraceCollector } from '@/agent/tool-tracing';
import { buildTaskTools, MUTATING_AGENT_TOOL_NAMES, type TaskToolSet } from '@/agent/tools';
import { getEnv, type AppEnv } from '@/lib/env';
import { ModelUnavailableError } from '@/lib/errors';
import { logger } from '@/lib/logger';
import { conversationService } from '@/services/conversation.service';
import { toolCallLogService } from '@/services/tool-call-log.service';
import { usageService, type ReportedTokenUsage } from '@/services/usage.service';
import {
  applyChatHistoryWindow,
  clampMaxOutputTokens,
  extractLatestUserPromptText,
  extractMessageText,
  type ChatIncomingMessage,
  type ChatRequestInput,
} from '@/validation/chat.schema';
import { extractPersistableMessageParts } from '@/validation/conversation.schema';

export interface RunChatParams {
  input: ChatRequestInput;
  userId: string;
  requestId: string;
  abortSignal?: AbortSignal;
  now?: Date;
  envOverride?: AppEnv;
  registryOverride?: ModelRegistry;
}

type ChatTextStreamPart = TextStreamPart<TaskToolSet>;
type ChatStreamTextResult = ReturnType<typeof streamText<TaskToolSet>>;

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
      if (
        value.type === 'text-delta' ||
        value.type === 'tool-input-start' ||
        value.type === 'tool-call' ||
        value.type === 'finish'
      ) {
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
 * Executes the tool-enabled streaming chat backend pipeline:
 * 1. Apply bounded history window and output token clamp.
 * 2. Perform concurrency-safe ₹25 budget reservation BEFORE provider invocation.
 * 3. Build Free-Tier Gemini model registry and select FAST/ADVANCED role.
 * 4. Construct server-injected AgentContext, 7 task tools, and tool-enabled system prompt.
 * 5. Stream Gemini response with stepCountIs(MAX_AGENT_STEPS) and bounded 1-hop fallback before output/mutation starts.
 * 6. Emit tool parts, fallback/budget-warning UI stream parts, and finalize usage_records safely.
 */
export async function runChat(params: RunChatParams): Promise<Response> {
  const env = params.envOverride ?? getEnv();
  const now = params.now ?? new Date();
  const conversationId = params.input.conversationId;
  const maxOutputTokens = clampMaxOutputTokens(env.MAX_OUTPUT_TOKENS);
  const maxSteps =
    Number.isFinite(env.MAX_AGENT_STEPS) && env.MAX_AGENT_STEPS >= 1
      ? Math.floor(env.MAX_AGENT_STEPS)
      : 1;

  let persistedHistoryMessages: ChatIncomingMessage[] | null = null;
  if (conversationId) {
    const contextWindow = await conversationService.loadContextWindow(
      params.userId,
      conversationId,
      env.MAX_HISTORY_MESSAGES,
    );
    persistedHistoryMessages = contextWindow.messages.map((msg) => ({
      id: msg.id,
      role: msg.role,
      parts: msg.parts,
    }));
  }

  const latestUserMessage = params.input.messages[params.input.messages.length - 1]!;
  const trailingPersisted =
    persistedHistoryMessages && persistedHistoryMessages.length > 0
      ? persistedHistoryMessages[persistedHistoryMessages.length - 1]
      : undefined;
  const isDuplicateTrailingUserTurn =
    Boolean(trailingPersisted) &&
    trailingPersisted!.role === 'user' &&
    extractMessageText(trailingPersisted!) === extractMessageText(latestUserMessage);

  const rawMessagesForWindow: ChatIncomingMessage[] = persistedHistoryMessages
    ? isDuplicateTrailingUserTurn
      ? [...persistedHistoryMessages]
      : [...persistedHistoryMessages, latestUserMessage]
    : params.input.messages;
  const windowedMessages = applyChatHistoryWindow(rawMessagesForWindow, env.MAX_HISTORY_MESSAGES);
  const promptText = extractLatestUserPromptText(windowedMessages);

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

  const context = createAgentContext({
    userId: params.userId,
    conversationId,
    now,
    timeZone: env.APP_TIMEZONE,
  });
  const baseTools = buildTaskTools(context);
  const traceCollector = createToolTraceCollector(baseTools);
  const tools = traceCollector.tools;
  const systemPrompt = buildAgentSystemPrompt({
    now: context.now,
    timeZone: context.timeZone,
  });
  const modelMessages = await convertToModelMessages(
    windowedMessages as unknown as Array<Omit<UIMessage, 'id'>>,
    { tools },
  );

  let fallbackNotification: ModelFallbackNotification | null = null;
  let mutatingToolExecuted = false;
  let stepCounter = 0;
  let primedExecution: Awaited<ReturnType<typeof executeWithModelFallback<PrimedStreamResult>>>;

  try {
    primedExecution = await executeWithModelFallback<PrimedStreamResult>({
      registry,
      preferredRole: complexity.role,
      isMutatingOperation: false,
      hasEmittedOutput: () => mutatingToolExecuted,
      onFallback: (notification) => {
        fallbackNotification = notification;
      },
      execute: async (selection) => {
        const result = streamText<TaskToolSet>({
          model: selection.model,
          system: systemPrompt,
          messages: modelMessages,
          tools,
          stopWhen: stepCountIs(maxSteps),
          maxOutputTokens,
          maxRetries: 0,
          abortSignal: params.abortSignal,
          onStepFinish: (step) => {
            stepCounter += 1;
            traceCollector.recordStep(step, stepCounter);
            for (const call of step.toolCalls) {
              if (MUTATING_AGENT_TOOL_NAMES.has(call.toolName)) {
                mutatingToolExecuted = true;
              }
            }
          },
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

  if (conversationId && !isDuplicateTrailingUserTurn) {
    const persistableUserParts = extractPersistableMessageParts(latestUserMessage.parts);
    await conversationService.appendMessage({
      userId: params.userId,
      conversationId,
      role: 'user',
      parts:
        persistableUserParts.length > 0
          ? persistableUserParts
          : [{ type: 'text', text: promptText }],
      autoTitleFromPrompt: promptText,
      createdAt: now,
    });
  }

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
    originalMessages: conversationId
      ? (windowedMessages as unknown as PlanoraChatUIMessage[])
      : undefined,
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
    onEnd: async ({ responseMessage, isAborted: sdkAborted, outcome }) => {
      const interruptedOrFailed =
        sdkAborted ||
        streamAborted ||
        Boolean(params.abortSignal?.aborted) ||
        streamErrored ||
        outcome.status === 'failed';

      let savedMessageId: string | null = null;
      if (conversationId) {
        const rawParts = Array.isArray(responseMessage?.parts)
          ? (responseMessage.parts as unknown as Array<Record<string, unknown>>)
          : [];
        const allPersistable = extractPersistableMessageParts(rawParts);
        // FIND-5-01 fix: never save incomplete interrupted prose as a normal assistant turn; preserve completed tool results only
        const partsToPersist = interruptedOrFailed
          ? allPersistable.filter(
              (part) =>
                typeof part.type === 'string' &&
                (part.type === 'dynamic-tool' || part.type.startsWith('tool-')) &&
                part.state === 'output-available',
            )
          : allPersistable;

        if (partsToPersist.length > 0) {
          try {
            const saved = await conversationService.appendMessage({
              userId: params.userId,
              conversationId,
              role: 'assistant',
              parts: partsToPersist,
              createdAt: new Date(),
            });
            savedMessageId = saved.message.id;
          } catch (persistErr) {
            logger.error('conversation_assistant_persist_failed', {
              requestId: params.requestId,
              conversationId,
              error:
                persistErr instanceof Error
                  ? sanitizeProviderErrorMessage(persistErr.message)
                  : 'unknown_error',
            });
          }
        }
      }

      const traceEntries = traceCollector.getEntries({
        userId: params.userId,
        conversationId,
        messageId: savedMessageId,
        requestId: params.requestId,
      });
      if (traceEntries.length > 0) {
        try {
          await toolCallLogService.recordBatch(traceEntries);
        } catch (traceErr) {
          logger.warn('chat_tool_call_log_persist_failed', {
            requestId: params.requestId,
            conversationId,
            error:
              traceErr instanceof Error
                ? sanitizeProviderErrorMessage(traceErr.message)
                : 'unknown_error',
          });
        }
      }
    },
    execute: async ({ writer }) => {
      if (fallbackNotification) {
        writer.write(createModelFallbackChunk(fallbackNotification));
      }

      const converted = toUIMessageStream<TaskToolSet, PlanoraChatUIMessage>({
        stream: replayedTextStream,
        tools,
      });
      writer.merge(converted);

      let reportedUsage: ReportedTokenUsage | undefined;
      let stepsUsed = stepCounter;
      try {
        const [rawUsage, steps] = await Promise.all([
          streamResult.totalUsage ?? streamResult.usage,
          streamResult.steps,
        ]);
        reportedUsage = toReportedUsage(rawUsage);
        if (Array.isArray(steps) && steps.length > 0) {
          stepsUsed = steps.length;
          const lastStep = steps[steps.length - 1];
          const hitStepLimit =
            steps.length >= maxSteps &&
            Boolean(lastStep && lastStep.toolCalls.length > 0 && !accumulatedText.trim());
          if (hitStepLimit && !streamAborted && !streamErrored) {
            const limitText = `I stopped after reaching the limit of ${maxSteps} steps; please review the completed tool steps above or continue with a follow-up.`;
            accumulatedText = limitText;
            const limitId = `step-limit-${params.requestId}`;
            writer.write({ type: 'text-start', id: limitId });
            writer.write({ type: 'text-delta', id: limitId, delta: limitText });
            writer.write({ type: 'text-end', id: limitId });
          }
        }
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

      logger.info('ai_chat_run_completed', {
        requestId: params.requestId,
        conversationId: conversationId ?? null,
        modelId: modelUsed,
        modelRole: roleUsed,
        status: terminalStatus,
        stepsUsed,
        maxSteps,
        toolCallsLogged: stepCounter,
        totalTokens: reportedUsage?.totalTokens ?? null,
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
