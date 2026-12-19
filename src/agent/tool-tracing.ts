import type { StepResult } from 'ai';
import type { TaskToolSet } from '@/agent/tools';
import type { CreateToolCallLogInput, ToolCallLogStatus } from '@/validation/trace.schema';

function toPlainObject(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return value === undefined ? {} : { value };
  }
  return value as Record<string, unknown>;
}

function resolveToolLogStatus(output: unknown): ToolCallLogStatus {
  if (!output || typeof output !== 'object' || Array.isArray(output)) {
    return 'success';
  }
  const record = output as { ok?: unknown };
  if (record.ok === false) {
    return 'error';
  }
  return 'success';
}

export interface ToolTraceCollector {
  tools: TaskToolSet;
  recordStep: (step: StepResult<TaskToolSet>, stepIndex: number) => void;
  getEntries: (meta: {
    userId: string;
    conversationId?: string | null;
    messageId?: string | null;
    requestId: string;
  }) => CreateToolCallLogInput[];
}

/**
 * Wraps TaskToolSet execution purely for timing & structured tool_call_logs telemetry (`FR-CHAT-004`, `NFR-OBS-001`).
 */
export function createToolTraceCollector(baseTools: TaskToolSet): ToolTraceCollector {
  const durationByCallId = new Map<string, number>();
  const collected: Array<
    Omit<CreateToolCallLogInput, 'userId' | 'conversationId' | 'messageId' | 'requestId'>
  > = [];

  const wrappedTools = {} as Record<string, unknown>;
  for (const [name, definition] of Object.entries(baseTools)) {
    const origExecute = definition.execute;
    if (!origExecute) {
      wrappedTools[name] = definition;
      continue;
    }

    wrappedTools[name] = {
      ...definition,
      execute: async (input: never, options: { toolCallId?: string } & Record<string, unknown>) => {
        const startedAt = Date.now();
        try {
          return await (origExecute as (arg: unknown, opts: unknown) => Promise<unknown>)(
            input,
            options,
          );
        } finally {
          if (options?.toolCallId) {
            durationByCallId.set(options.toolCallId, Math.max(0, Date.now() - startedAt));
          }
        }
      },
    };
  }

  return {
    tools: wrappedTools as TaskToolSet,
    recordStep(step, stepIndex) {
      const resultByCallId = new Map<string, unknown>();
      for (const toolResult of step.toolResults) {
        resultByCallId.set(toolResult.toolCallId, toolResult.output);
      }
      const createdAt = new Date();
      for (const call of step.toolCalls) {
        const output = resultByCallId.get(call.toolCallId);
        collected.push({
          stepIndex,
          toolName: call.toolName,
          arguments: toPlainObject(call.input),
          result: toPlainObject(output),
          status: resolveToolLogStatus(output),
          durationMs: durationByCallId.get(call.toolCallId) ?? 0,
          createdAt,
        });
      }
    },
    getEntries(meta) {
      return collected.map((item) => ({
        userId: meta.userId,
        conversationId: meta.conversationId ?? null,
        messageId: meta.messageId ?? null,
        requestId: meta.requestId,
        ...item,
      }));
    },
  };
}
