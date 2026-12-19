import { generateText, stepCountIs, type ModelMessage, type StepResult } from 'ai';
import { createAgentContext, type AgentContext } from '@/agent/context';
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
import type { ToolResult } from '@/agent/result';
import { createToolTraceCollector } from '@/agent/tool-tracing';
import { MUTATING_AGENT_TOOL_NAMES, buildTaskTools, type TaskToolSet } from '@/agent/tools';
import { getEnv, type AppEnv } from '@/lib/env';
import { ModelUnavailableError } from '@/lib/errors';
import { logger } from '@/lib/logger';
import { toolCallLogService } from '@/services/tool-call-log.service';
import { usageService, type ReportedTokenUsage } from '@/services/usage.service';
import { clampMaxOutputTokens } from '@/validation/chat.schema';

export interface AgentToolExecutionTrace {
  toolCallId: string;
  toolName: string;
  input: unknown;
  result: ToolResult<unknown> | unknown;
}

export interface AgentStepTrace {
  stepIndex: number;
  text: string;
  finishReason: string;
  toolCalls: AgentToolExecutionTrace[];
}

export interface RunAgentParams {
  prompt?: string;
  messages?: ModelMessage[];
  userId: string;
  conversationId?: string;
  requestId: string;
  abortSignal?: AbortSignal;
  now?: Date;
  timeZone?: string;
  maxSteps?: number;
  trackUsage?: boolean;
  envOverride?: AppEnv;
  registryOverride?: ModelRegistry;
}

export interface RunAgentResult {
  text: string;
  steps: AgentStepTrace[];
  stepLimitReached: boolean;
  maxSteps: number;
  roleUsed: RegisteredModelDescriptor['role'];
  modelUsed: string;
  fallbackUsed: boolean;
  fallbackNotification: ModelFallbackNotification | null;
  context: AgentContext;
}

function buildStepTraces(steps: ReadonlyArray<StepResult<TaskToolSet>>): AgentStepTrace[] {
  return steps.map((step, index) => {
    const resultByCallId = new Map<string, unknown>();
    for (const toolResult of step.toolResults) {
      resultByCallId.set(toolResult.toolCallId, toolResult.output);
    }

    const toolCalls: AgentToolExecutionTrace[] = step.toolCalls.map((call) => ({
      toolCallId: call.toolCallId,
      toolName: call.toolName,
      input: call.input,
      result: resultByCallId.get(call.toolCallId),
    }));

    return {
      stepIndex: index + 1,
      text: step.text,
      finishReason: step.finishReason,
      toolCalls,
    };
  });
}

function extractComplexityInput(params: RunAgentParams): {
  promptText: string;
  messageCount: number;
} {
  if (params.prompt !== undefined) {
    return {
      promptText: params.prompt,
      messageCount: 1,
    };
  }
  const msgs = params.messages ?? [];
  const lastMsg = msgs[msgs.length - 1];
  let promptText = '';
  if (lastMsg && typeof lastMsg.content === 'string') {
    promptText = lastMsg.content;
  } else if (lastMsg && Array.isArray(lastMsg.content)) {
    promptText = lastMsg.content
      .filter((part): part is { type: 'text'; text: string } => part.type === 'text')
      .map((part) => part.text)
      .join('\n');
  }
  return {
    promptText,
    messageCount: Math.max(1, msgs.length),
  };
}

/**
 * Executes the Phase 3 bounded AI SDK agent loop (`model -> tool -> result -> model`)
 * with server-injected AgentContext, Zod tool validation, step limits, and budget/usage safety.
 */
export async function runAgent(params: RunAgentParams): Promise<RunAgentResult> {
  const env = params.envOverride ?? getEnv();
  const context = createAgentContext({
    userId: params.userId,
    conversationId: params.conversationId,
    now: params.now,
    timeZone: params.timeZone ?? env.APP_TIMEZONE,
  });

  const maxSteps = Math.max(1, Math.floor(params.maxSteps ?? env.MAX_AGENT_STEPS));
  const maxOutputTokens = clampMaxOutputTokens(env.MAX_OUTPUT_TOKENS);
  const { promptText, messageCount } = extractComplexityInput(params);
  const shouldTrackUsage = params.trackUsage ?? true;

  const complexity = selectModelRoleForComplexity({
    promptText,
    messageCount,
  });
  const configuredRoles = params.registryOverride
    ? params.registryOverride.config.roles
    : resolveModelRoleConfig(env);
  const initialModelId = configuredRoles[complexity.role] || 'unconfigured';

  const reservation = shouldTrackUsage
    ? await usageService.reserveBudgetForChat({
        userId: context.userId,
        requestId: params.requestId,
        modelId: initialModelId,
        modelRole: complexity.role,
        promptText,
        maxOutputTokens,
        now: context.now,
      })
    : null;

  const finalizeSafely = async (args: {
    modelId: string;
    modelRole: RegisteredModelDescriptor['role'];
    status: 'COMPLETED' | 'ABORTED' | 'FAILED';
    fallbackUsed: boolean;
    reportedUsage?: ReportedTokenUsage;
    fallbackInputText?: string;
    fallbackOutputText?: string;
  }) => {
    if (!reservation) {
      return;
    }
    try {
      await usageService.finalizeUsageReservation({
        userId: context.userId,
        reservationId: reservation.reservationId,
        modelId: args.modelId,
        modelRole: args.modelRole,
        status: args.status,
        fallbackUsed: args.fallbackUsed,
        reportedUsage: args.reportedUsage,
        fallbackInputText: args.fallbackInputText,
        fallbackOutputText: args.fallbackOutputText,
        now: context.now,
      });
    } catch (persistErr) {
      logger.error('agent_usage_finalize_failed', {
        requestId: params.requestId,
        reservationId: reservation.reservationId,
        error:
          persistErr instanceof Error
            ? sanitizeProviderErrorMessage(persistErr.message)
            : 'unknown_error',
      });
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

  const baseTools = buildTaskTools(context);
  const traceCollector = createToolTraceCollector(baseTools);
  const tools = traceCollector.tools;
  const systemPrompt = buildAgentSystemPrompt({
    now: context.now,
    timeZone: context.timeZone,
  });

  let fallbackNotification: ModelFallbackNotification | null = null;
  let mutatingToolExecuted = false;
  let stepCounter = 0;

  try {
    const execution = await executeWithModelFallback({
      registry,
      preferredRole: complexity.role,
      onFallback: (notification) => {
        fallbackNotification = notification;
      },
      execute: async (selection) => {
        const promptOrMessages = params.messages
          ? { messages: params.messages }
          : { prompt: promptText };

        return generateText({
          model: selection.model,
          system: systemPrompt,
          ...promptOrMessages,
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
      },
      isMutatingOperation: false,
      hasEmittedOutput: () => mutatingToolExecuted,
    });

    const stepTraces = buildStepTraces(execution.result.steps);
    const lastStep = execution.result.steps[execution.result.steps.length - 1];
    const stepLimitReached =
      execution.result.steps.length >= maxSteps &&
      Boolean(
        lastStep &&
        lastStep.toolCalls.length > 0 &&
        (lastStep.finishReason === 'tool-calls' || !lastStep.text.trim()),
      );

    const finalText = stepLimitReached
      ? `I stopped after reaching the step limit of ${maxSteps} steps; please review the completed tool steps above or continue with a follow-up instruction.`
      : execution.result.text;

    const totalUsage = execution.result.totalUsage;
    const reportedUsage: ReportedTokenUsage | undefined =
      totalUsage &&
      (typeof totalUsage.inputTokens === 'number' || typeof totalUsage.outputTokens === 'number')
        ? {
            inputTokens: totalUsage.inputTokens,
            outputTokens: totalUsage.outputTokens,
            totalTokens: totalUsage.totalTokens,
          }
        : undefined;

    await finalizeSafely({
      modelId: execution.modelUsed,
      modelRole: execution.roleUsed,
      status: 'COMPLETED',
      fallbackUsed: execution.fallbackUsed,
      reportedUsage,
      fallbackInputText: promptText,
      fallbackOutputText: finalText,
    });

    if (shouldTrackUsage) {
      const logEntries = traceCollector.getEntries({
        userId: context.userId,
        conversationId: context.conversationId,
        requestId: params.requestId,
      });
      if (logEntries.length > 0) {
        try {
          await toolCallLogService.recordBatch(logEntries);
        } catch (traceErr) {
          logger.warn('agent_tool_call_log_persist_failed', {
            requestId: params.requestId,
            error:
              traceErr instanceof Error
                ? sanitizeProviderErrorMessage(traceErr.message)
                : 'unknown_error',
          });
        }
      }
    }

    return {
      text: finalText,
      steps: stepTraces,
      stepLimitReached,
      maxSteps,
      roleUsed: execution.roleUsed,
      modelUsed: execution.modelUsed,
      fallbackUsed: execution.fallbackUsed,
      fallbackNotification,
      context,
    };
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
}
