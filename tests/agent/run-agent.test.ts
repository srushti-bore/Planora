import { APICallError } from 'ai';
import { MockLanguageModelV4, MockProviderV4 } from 'ai/test';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createModelRegistry } from '@/agent/model';
import { runAgent } from '@/agent/run-agent';
import { parseEnv, resetEnvCache, type AppEnv } from '@/lib/env';
import { BudgetExceededError, NotFoundError } from '@/lib/errors';
import { taskService } from '@/services/task.service';
import { usageService } from '@/services/usage.service';
import type { TaskDto } from '@/validation/task.schema';

const ORIGINAL_ENV = { ...process.env };

function makeEnv(overrides: Partial<Record<string, string>> = {}): AppEnv {
  return parseEnv({
    DATABASE_URL: 'postgresql://user:pass@localhost:5432/planora_dev',
    AI_PROVIDER: 'google',
    AI_MODEL_FAST: 'gemini-free-fast',
    AI_MODEL_ADVANCED: 'gemini-free-adv',
    AI_MODEL_FALLBACK: 'gemini-free-fb',
    GEMINI_API_KEY: 'dummy-test-key',
    APP_TIMEZONE: 'Asia/Kolkata',
    MAX_AGENT_STEPS: '8',
    MAX_OUTPUT_TOKENS: '512',
    ...overrides,
  });
}

function makeTaskDto(overrides: Partial<TaskDto> = {}): TaskDto {
  return {
    id: '22222222-2222-4222-8222-222222222222',
    userId: 'local-user',
    title: 'buy milk',
    description: null,
    completed: false,
    dueDate: '2026-12-19T11:30:00.000Z',
    priority: 'MEDIUM',
    projectId: null,
    project: null,
    tags: [],
    subtaskSummary: { total: 0, completed: 0 },
    recurrence: null,
    createdAt: '2026-12-18T10:00:00.000Z',
    updatedAt: '2026-12-18T10:00:00.000Z',
    ...overrides,
  };
}

function makeUsage() {
  return {
    inputTokens: { total: 30, noCache: 30, cacheRead: 0, cacheWrite: 0 },
    outputTokens: { total: 15, text: 15, reasoning: 0 },
  };
}

function stubBudgetPass() {
  vi.spyOn(usageService, 'reserveBudgetForChat').mockResolvedValueOnce({
    reservationId: 'res-agent-1',
    reservedCostInr: 0.04,
    summaryAtReserve: {
      timeZone: 'Asia/Kolkata',
      monthKey: '2026-12',
      resetsAt: '2026-12-31T18:30:00.000Z',
      budgetInr: 25,
      warningThresholdInr: 20,
      warningThresholdPct: 80,
      spentInr: 1,
      remainingInr: 24,
      percentUsed: 4,
      status: 'OK',
      disclaimer: 'Est',
    },
  });
  return vi.spyOn(usageService, 'finalizeUsageReservation').mockResolvedValueOnce({
    record: {
      id: 'res-agent-1',
      userId: 'local-user',
      requestId: 'req-agent-1',
      modelId: 'gemini-free-fast',
      modelRole: 'FAST',
      status: 'COMPLETED',
      inputTokens: 30,
      outputTokens: 15,
      totalTokens: 45,
      usageSource: 'PROVIDER_REPORTED',
      estimatedCostInr: '0.020000',
      fallbackUsed: false,
      createdAt: '2026-12-18T10:00:00.000Z',
    },
    summary: {
      timeZone: 'Asia/Kolkata',
      monthKey: '2026-12',
      resetsAt: '2026-12-31T18:30:00.000Z',
      budgetInr: 25,
      warningThresholdInr: 20,
      warningThresholdPct: 80,
      spentInr: 1.02,
      remainingInr: 23.98,
      percentUsed: 4.08,
      status: 'OK',
      disclaimer: 'Est',
    },
  });
}

describe('Phase 3 Agent Runner Loop Scenarios (FR-AGENT-003–007)', () => {
  beforeEach(() => {
    process.env = {
      ...ORIGINAL_ENV,
      DATABASE_URL: 'postgresql://user:pass@localhost:5432/planora_dev',
      AI_PROVIDER: 'google',
      APP_TIMEZONE: 'Asia/Kolkata',
    };
    resetEnvCache();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    process.env = { ...ORIGINAL_ENV };
    resetEnvCache();
  });

  it('executes a single tool call (createTask) and returns full step trace + usage persistence', async () => {
    const finalizeSpy = stubBudgetPass();
    const createdTask = makeTaskDto();
    vi.spyOn(taskService, 'create').mockResolvedValueOnce(createdTask);

    let step = 0;
    const fastModel = new MockLanguageModelV4({
      provider: 'google.generative-ai',
      modelId: 'gemini-free-fast',
      doGenerate: async () => {
        step += 1;
        if (step === 1) {
          return {
            content: [
              {
                type: 'tool-call',
                toolCallId: 'call-1',
                toolName: 'createTask',
                input: JSON.stringify({
                  title: 'buy milk',
                  dueDate: '2026-12-19T17:00:00+05:30',
                  priority: 'MEDIUM',
                }),
              },
            ],
            finishReason: { unified: 'tool-calls', raw: 'tool_calls' },
            usage: makeUsage(),
            warnings: [],
          };
        }
        return {
          content: [{ type: 'text', text: 'Task "buy milk" added for tomorrow at 5:00 PM.' }],
          finishReason: { unified: 'stop', raw: 'stop' },
          usage: makeUsage(),
          warnings: [],
        };
      },
    });

    const env = makeEnv();
    const registry = createModelRegistry({
      env,
      verifiedModels: ['gemini-free-fast', 'gemini-free-adv', 'gemini-free-fb'],
      providerOverride: new MockProviderV4({
        languageModels: {
          'gemini-free-fast': fastModel,
          'gemini-free-adv': fastModel,
          'gemini-free-fb': fastModel,
        },
      }),
    });

    const res = await runAgent({
      prompt: 'add task buy milk tomorrow 5pm',
      userId: 'local-user',
      requestId: 'req-single',
      envOverride: env,
      registryOverride: registry,
    });

    expect(res.steps).toHaveLength(2);
    expect(res.steps[0]?.toolCalls[0]).toMatchObject({
      toolName: 'createTask',
      result: { ok: true, data: createdTask },
    });
    expect(res.text).toContain('buy milk');
    expect(res.stepLimitReached).toBe(false);
    expect(finalizeSpy).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'COMPLETED', fallbackUsed: false }),
    );
  });

  it('executes two sequential tool calls (getAllTasks -> completeTask)', async () => {
    const milkTask = makeTaskDto();
    const completedMilk = makeTaskDto({ completed: true });
    vi.spyOn(taskService, 'list').mockResolvedValueOnce([milkTask]);
    const completeSpy = vi
      .spyOn(taskService, 'completeOccurrence')
      .mockResolvedValueOnce({ task: completedMilk, nextOccurrence: null });

    let step = 0;
    const model = new MockLanguageModelV4({
      provider: 'google.generative-ai',
      modelId: 'gemini-free-fast',
      doGenerate: async () => {
        step += 1;
        if (step === 1) {
          return {
            content: [
              {
                type: 'tool-call',
                toolCallId: 'seq-1',
                toolName: 'getAllTasks',
                input: JSON.stringify({ search: 'milk', status: 'pending' }),
              },
            ],
            finishReason: { unified: 'tool-calls', raw: 'tool_calls' },
            usage: makeUsage(),
            warnings: [],
          };
        }
        if (step === 2) {
          return {
            content: [
              {
                type: 'tool-call',
                toolCallId: 'seq-2',
                toolName: 'completeTask',
                input: JSON.stringify({ id: milkTask.id }),
              },
            ],
            finishReason: { unified: 'tool-calls', raw: 'tool_calls' },
            usage: makeUsage(),
            warnings: [],
          };
        }
        return {
          content: [{ type: 'text', text: 'Completed task "buy milk".' }],
          finishReason: { unified: 'stop', raw: 'stop' },
          usage: makeUsage(),
          warnings: [],
        };
      },
    });

    const env = makeEnv();
    const registry = createModelRegistry({
      env,
      verifiedModels: ['gemini-free-fast', 'gemini-free-adv', 'gemini-free-fb'],
      providerOverride: new MockProviderV4({
        languageModels: {
          'gemini-free-fast': model,
          'gemini-free-adv': model,
          'gemini-free-fb': model,
        },
      }),
    });

    const res = await runAgent({
      prompt: 'complete the milk task',
      userId: 'local-user',
      requestId: 'req-seq',
      trackUsage: false,
      envOverride: env,
      registryOverride: registry,
    });

    expect(completeSpy).toHaveBeenCalledWith('local-user', milkTask.id, res.context.now);
    expect(res.steps).toHaveLength(3);
    expect(res.steps[0]?.toolCalls[0]?.toolName).toBe('getAllTasks');
    expect(res.steps[1]?.toolCalls[0]?.toolName).toBe('completeTask');
    expect(res.text).toBe('Completed task "buy milk".');
  });

  it('supports parallel tool calls in a single step', async () => {
    const t1 = makeTaskDto({ title: 'Call Rahul' });
    vi.spyOn(taskService, 'create').mockResolvedValueOnce(t1);
    vi.spyOn(taskService, 'getPending').mockResolvedValueOnce([t1]);

    let step = 0;
    const model = new MockLanguageModelV4({
      provider: 'google.generative-ai',
      modelId: 'gemini-free-fast',
      doGenerate: async () => {
        step += 1;
        if (step === 1) {
          return {
            content: [
              {
                type: 'tool-call',
                toolCallId: 'par-1',
                toolName: 'createTask',
                input: JSON.stringify({ title: 'Call Rahul', priority: 'MEDIUM' }),
              },
              {
                type: 'tool-call',
                toolCallId: 'par-2',
                toolName: 'getPendingTasks',
                input: JSON.stringify({ limit: 5 }),
              },
            ],
            finishReason: { unified: 'tool-calls', raw: 'tool_calls' },
            usage: makeUsage(),
            warnings: [],
          };
        }
        return {
          content: [{ type: 'text', text: 'Created Call Rahul and checked pending tasks (1).' }],
          finishReason: { unified: 'stop', raw: 'stop' },
          usage: makeUsage(),
          warnings: [],
        };
      },
    });

    const env = makeEnv();
    const registry = createModelRegistry({
      env,
      verifiedModels: ['gemini-free-fast', 'gemini-free-adv', 'gemini-free-fb'],
      providerOverride: new MockProviderV4({
        languageModels: {
          'gemini-free-fast': model,
          'gemini-free-adv': model,
          'gemini-free-fb': model,
        },
      }),
    });

    const res = await runAgent({
      prompt: 'add Call Rahul and check pending list',
      userId: 'local-user',
      requestId: 'req-par',
      trackUsage: false,
      envOverride: env,
      registryOverride: registry,
    });

    expect(res.steps[0]?.toolCalls).toHaveLength(2);
    expect(res.steps[0]?.toolCalls.map((c) => c.toolName)).toEqual([
      'createTask',
      'getPendingTasks',
    ]);
    expect(res.steps[0]?.toolCalls.every((c) => (c.result as { ok: boolean }).ok)).toBe(true);
  });

  it('surfaces tool error envelopes honestly and enforces MAX_AGENT_STEPS limit', async () => {
    vi.spyOn(taskService, 'getById').mockRejectedValue(new NotFoundError('Task not found'));
    vi.spyOn(taskService, 'getPending').mockResolvedValue([]);

    let errStep = 0;
    const errorModel = new MockLanguageModelV4({
      provider: 'google.generative-ai',
      modelId: 'gemini-free-fast',
      doGenerate: async () => {
        errStep += 1;
        if (errStep === 1) {
          return {
            content: [
              {
                type: 'tool-call',
                toolCallId: 'err-1',
                toolName: 'getTaskById',
                input: JSON.stringify({ id: '99999999-9999-4999-8999-999999999999' }),
              },
            ],
            finishReason: { unified: 'tool-calls', raw: 'tool_calls' },
            usage: makeUsage(),
            warnings: [],
          };
        }
        return {
          content: [{ type: 'text', text: 'I could not find that task.' }],
          finishReason: { unified: 'stop', raw: 'stop' },
          usage: makeUsage(),
          warnings: [],
        };
      },
    });

    const env = makeEnv({ MAX_AGENT_STEPS: '2' });
    const errRegistry = createModelRegistry({
      env,
      verifiedModels: ['gemini-free-fast', 'gemini-free-adv', 'gemini-free-fb'],
      providerOverride: new MockProviderV4({
        languageModels: {
          'gemini-free-fast': errorModel,
          'gemini-free-adv': errorModel,
          'gemini-free-fb': errorModel,
        },
      }),
    });

    const errRes = await runAgent({
      prompt: 'show task 999',
      userId: 'local-user',
      requestId: 'req-err',
      trackUsage: false,
      envOverride: env,
      registryOverride: errRegistry,
    });
    expect(errRes.steps[0]?.toolCalls[0]?.result).toEqual({
      ok: false,
      error: { code: 'NOT_FOUND', message: 'Task not found' },
    });
    expect(errRes.text).toContain('could not find');

    // Step limit test: continuous tool calls terminate cleanly at MAX_AGENT_STEPS (2)
    let loopCalls = 0;
    const loopModel = new MockLanguageModelV4({
      provider: 'google.generative-ai',
      modelId: 'gemini-free-fast',
      doGenerate: async () => {
        loopCalls += 1;
        return {
          content: [
            {
              type: 'tool-call',
              toolCallId: `loop-${loopCalls}`,
              toolName: 'getPendingTasks',
              input: JSON.stringify({ limit: 5 }),
            },
          ],
          finishReason: { unified: 'tool-calls', raw: 'tool_calls' },
          usage: makeUsage(),
          warnings: [],
        };
      },
    });

    const loopRegistry = createModelRegistry({
      env,
      verifiedModels: ['gemini-free-fast', 'gemini-free-adv', 'gemini-free-fb'],
      providerOverride: new MockProviderV4({
        languageModels: {
          'gemini-free-fast': loopModel,
          'gemini-free-adv': loopModel,
          'gemini-free-fb': loopModel,
        },
      }),
    });

    const loopRes = await runAgent({
      prompt: 'keep checking pending tasks',
      userId: 'local-user',
      requestId: 'req-limit',
      maxSteps: 2,
      trackUsage: false,
      envOverride: env,
      registryOverride: loopRegistry,
    });
    expect(loopCalls).toBe(2);
    expect(loopRes.steps).toHaveLength(2);
    expect(loopRes.stepLimitReached).toBe(true);
    expect(loopRes.text).toContain('step limit of 2 steps');
  });

  it('enforces ₹25 budget preflight and never falls back after a mutating tool executes', async () => {
    vi.spyOn(usageService, 'reserveBudgetForChat').mockRejectedValueOnce(new BudgetExceededError());

    const env = makeEnv();
    await expect(
      runAgent({
        prompt: 'add task test',
        userId: 'local-user',
        requestId: 'req-budget-stop',
        envOverride: env,
      }),
    ).rejects.toBeInstanceOf(BudgetExceededError);

    // Mutating step followed by retryable 503 error on step 2 must NOT run fallback (D-015)
    vi.spyOn(taskService, 'create').mockResolvedValueOnce(makeTaskDto());
    let primaryStep = 0;
    let fallbackCalled = false;

    const mutatingThenFailModel = new MockLanguageModelV4({
      provider: 'google.generative-ai',
      modelId: 'gemini-free-fast',
      doGenerate: async () => {
        primaryStep += 1;
        if (primaryStep === 1) {
          return {
            content: [
              {
                type: 'tool-call',
                toolCallId: 'mut-1',
                toolName: 'createTask',
                input: JSON.stringify({ title: 'Do not duplicate', priority: 'MEDIUM' }),
              },
            ],
            finishReason: { unified: 'tool-calls', raw: 'tool_calls' },
            usage: makeUsage(),
            warnings: [],
          };
        }
        throw new APICallError({
          message: 'Temporary 503 on step 2',
          url: 'https://generativelanguage.googleapis.com/v1beta',
          requestBodyValues: {},
          statusCode: 503,
          responseHeaders: {},
          responseBody: '{}',
          isRetryable: true,
        });
      },
    });

    const fbModel = new MockLanguageModelV4({
      provider: 'google.generative-ai',
      modelId: 'gemini-free-fb',
      doGenerate: async () => {
        fallbackCalled = true;
        throw new Error('Must not retry after mutation');
      },
    });

    const registry = createModelRegistry({
      env,
      verifiedModels: ['gemini-free-fast', 'gemini-free-adv', 'gemini-free-fb'],
      providerOverride: new MockProviderV4({
        languageModels: {
          'gemini-free-fast': mutatingThenFailModel,
          'gemini-free-adv': mutatingThenFailModel,
          'gemini-free-fb': fbModel,
        },
      }),
    });

    await expect(
      runAgent({
        prompt: 'add task Do not duplicate',
        userId: 'local-user',
        requestId: 'req-no-mut-retry',
        trackUsage: false,
        envOverride: env,
        registryOverride: registry,
      }),
    ).rejects.toThrow();

    expect(fallbackCalled).toBe(false);
  });
});
