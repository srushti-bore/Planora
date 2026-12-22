import { APICallError } from 'ai';
import { MockLanguageModelV4, MockProviderV4 } from 'ai/test';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createModelRegistry } from '@/agent/model';
import { buildAgentSystemPrompt, buildPhase2SystemPrompt } from '@/agent/prompts';
import { runChat } from '@/agent/run-chat';
import { POST as chatPostRoute } from '@/app/api/chat/route';
import * as currentUser from '@/lib/current-user';
import { parseEnv, resetEnvCache, type AppEnv } from '@/lib/env';
import { BudgetExceededError, ModelUnavailableError } from '@/lib/errors';
import { taskService } from '@/services/task.service';
import { usageService } from '@/services/usage.service';
import { chatRequestSchema } from '@/validation/chat.schema';

const ORIGINAL_ENV = { ...process.env };

function makeEnv(overrides: Partial<Record<string, string>> = {}): AppEnv {
  return parseEnv({
    DATABASE_URL: 'postgresql://user:pass@localhost:5432/planora_dev',
    AI_PROVIDER: 'google',
    APP_TIMEZONE: 'Asia/Kolkata',
    MAX_HISTORY_MESSAGES: '4',
    MAX_OUTPUT_TOKENS: '512',
    ...overrides,
  });
}

function makeStreamingModel(modelId: string, chunks: string[]) {
  return new MockLanguageModelV4({
    provider: 'google.generative-ai',
    modelId,
    doStream: async () => ({
      stream: new ReadableStream({
        start(controller) {
          controller.enqueue({ type: 'stream-start', warnings: [] });
          controller.enqueue({ type: 'text-start', id: 't-1' });
          for (const delta of chunks) {
            controller.enqueue({ type: 'text-delta', id: 't-1', delta });
          }
          controller.enqueue({ type: 'text-end', id: 't-1' });
          controller.enqueue({
            type: 'finish',
            finishReason: { unified: 'stop', raw: 'stop' },
            usage: {
              inputTokens: { total: 15, noCache: 15, cacheRead: 0, cacheWrite: 0 },
              outputTokens: { total: 8, text: 8, reasoning: 0 },
            },
          });
          controller.close();
        },
      }),
    }),
  });
}

function makeFailingStreamModel(modelId: string, error: Error) {
  return new MockLanguageModelV4({
    provider: 'google.generative-ai',
    modelId,
    doStream: async () => {
      throw error;
    },
  });
}

describe('WP-2G Chat Backend Integration (mocked unit/agent suite)', () => {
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

  it('builds Phase 2 system prompt with date/time/timezone, adaptive language, untrusted data, and no-tools honesty', () => {
    const prompt = buildPhase2SystemPrompt({
      now: new Date('2026-12-18T08:30:00.000Z'),
      timeZone: 'Asia/Kolkata',
    });

    expect(prompt).toContain('Asia/Kolkata');
    expect(prompt).toContain('2026-12-18T08:30:00.000Z');
    expect(prompt).toContain('English, Hinglish, or Hindi');
    expect(prompt).toContain('strictly as data');
    expect(prompt).toContain('NOT connected in this phase');
  });

  it('streams mocked Gemini reply, records usage, and emits data-budget-warning when >= 80%', async () => {
    vi.spyOn(usageService, 'reserveBudgetForChat').mockResolvedValueOnce({
      reservationId: 'res-1',
      reservedCostInr: 0.05,
      summaryAtReserve: {
        timeZone: 'Asia/Kolkata',
        monthKey: '2026-12',
        resetsAt: '2026-12-31T18:30:00.000Z',
        budgetInr: 25,
        warningThresholdInr: 20,
        warningThresholdPct: 80,
        spentInr: 19.9,
        remainingInr: 5.1,
        percentUsed: 79.6,
        status: 'OK',
        disclaimer: 'Est',
      },
    });

    const finalizeSpy = vi.spyOn(usageService, 'finalizeUsageReservation').mockResolvedValueOnce({
      record: {
        id: 'res-1',
        userId: 'local-user',
        requestId: 'req-chat-1',
        modelId: 'gemini-free-fast',
        modelRole: 'FAST',
        status: 'COMPLETED',
        inputTokens: 15,
        outputTokens: 8,
        totalTokens: 23,
        usageSource: 'PROVIDER_REPORTED',
        estimatedCostInr: '0.200000',
        fallbackUsed: false,
        createdAt: '2026-12-18T08:30:00.000Z',
      },
      summary: {
        timeZone: 'Asia/Kolkata',
        monthKey: '2026-12',
        resetsAt: '2026-12-31T18:30:00.000Z',
        budgetInr: 25,
        warningThresholdInr: 20,
        warningThresholdPct: 80,
        spentInr: 20.1,
        remainingInr: 4.9,
        percentUsed: 80.4,
        status: 'WARNING',
        disclaimer: 'Est',
      },
    });

    const env = makeEnv({
      AI_MODEL_FAST: 'gemini-free-fast',
      AI_MODEL_ADVANCED: 'gemini-free-adv',
      AI_MODEL_FALLBACK: 'gemini-free-fb',
      GEMINI_API_KEY: 'dummy-test-key',
    });

    const registry = createModelRegistry({
      env,
      verifiedModels: ['gemini-free-fast', 'gemini-free-adv', 'gemini-free-fb'],
      providerOverride: new MockProviderV4({
        languageModels: {
          'gemini-free-fast': makeStreamingModel('gemini-free-fast', ['Namaste ', 'Planora!']),
          'gemini-free-adv': makeStreamingModel('gemini-free-adv', ['Adv']),
          'gemini-free-fb': makeStreamingModel('gemini-free-fb', ['FB']),
        },
      }),
    });

    const input = chatRequestSchema.parse({
      messages: [{ id: 'u1', role: 'user', parts: [{ type: 'text', text: 'Hi there' }] }],
    });

    const response = await runChat({
      input,
      userId: 'local-user',
      requestId: 'req-chat-1',
      envOverride: env,
      registryOverride: registry,
    });

    expect(response.status).toBe(200);
    expect(response.headers.get('x-request-id')).toBe('req-chat-1');
    const body = await response.text();
    expect(body).toContain('Namaste ');
    expect(body).toContain('Planora!');
    expect(body).toContain('data-budget-warning');

    expect(finalizeSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        status: 'COMPLETED',
        modelId: 'gemini-free-fast',
        modelRole: 'FAST',
        fallbackUsed: false,
      }),
    );
  });

  it('triggers 1-hop fallback notification when primary fails pre-output', async () => {
    vi.spyOn(usageService, 'reserveBudgetForChat').mockResolvedValueOnce({
      reservationId: 'res-fb-1',
      reservedCostInr: 0.05,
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
    const finalizeSpy = vi.spyOn(usageService, 'finalizeUsageReservation').mockResolvedValueOnce({
      record: {
        id: 'res-fb-1',
        userId: 'local-user',
        requestId: 'req-fb-1',
        modelId: 'gemini-free-fb',
        modelRole: 'FALLBACK',
        status: 'COMPLETED',
        inputTokens: 15,
        outputTokens: 8,
        totalTokens: 23,
        usageSource: 'PROVIDER_REPORTED',
        estimatedCostInr: '0.020000',
        fallbackUsed: true,
        createdAt: '2026-12-18T08:30:00.000Z',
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

    const env = makeEnv({
      AI_MODEL_FAST: 'gemini-free-fast',
      AI_MODEL_ADVANCED: 'gemini-free-adv',
      AI_MODEL_FALLBACK: 'gemini-free-fb',
      GEMINI_API_KEY: 'dummy-test-key',
    });

    const registry = createModelRegistry({
      env,
      verifiedModels: ['gemini-free-fast', 'gemini-free-adv', 'gemini-free-fb'],
      providerOverride: new MockProviderV4({
        languageModels: {
          'gemini-free-fast': makeFailingStreamModel(
            'gemini-free-fast',
            new APICallError({
              message: 'Quota exceeded',
              url: 'https://generativelanguage.googleapis.com/v1beta',
              requestBodyValues: {},
              statusCode: 429,
              responseHeaders: {},
              responseBody: '{}',
              isRetryable: true,
            }),
          ),
          'gemini-free-adv': makeStreamingModel('gemini-free-adv', ['Adv']),
          'gemini-free-fb': makeStreamingModel('gemini-free-fb', ['Backup reply ok']),
        },
      }),
    });

    const input = chatRequestSchema.parse({
      messages: [{ id: 'u1', role: 'user', parts: [{ type: 'text', text: 'Quick hello' }] }],
    });

    const response = await runChat({
      input,
      userId: 'local-user',
      requestId: 'req-fb-1',
      envOverride: env,
      registryOverride: registry,
    });

    expect(response.status).toBe(200);
    const body = await response.text();
    expect(body).toContain('data-model-fallback');
    expect(body).toContain('gemini-free-fast');
    expect(body).toContain('gemini-free-fb');
    expect(body).toContain('Backup reply ok');
    expect(finalizeSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        modelId: 'gemini-free-fb',
        modelRole: 'FALLBACK',
        fallbackUsed: true,
      }),
    );
  });

  it('blocks request via 429 BUDGET_EXCEEDED BEFORE invoking provider and returns sanitized 503 when provider fails', async () => {
    vi.spyOn(currentUser, 'requireCurrentUserId').mockResolvedValue('local-user');
    vi.spyOn(usageService, 'reserveBudgetForChat').mockRejectedValueOnce(
      new BudgetExceededError(undefined, { budgetInr: 25, spentInr: 25, remainingInr: 0 }),
    );

    const routeBudgetRes = await chatPostRoute(
      new Request('http://localhost:3000/api/chat', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          messages: [{ id: 'u1', role: 'user', parts: [{ type: 'text', text: 'Hello' }] }],
        }),
      }),
    );
    expect(routeBudgetRes.status).toBe(429);
    const budgetBody = await routeBudgetRes.json();
    expect(budgetBody.error.code).toBe('BUDGET_EXCEEDED');

    // When reserve passes but model registry fails (missing key / unverified), returns sanitized 503 and finalizes FAILED
    vi.spyOn(usageService, 'reserveBudgetForChat').mockResolvedValueOnce({
      reservationId: 'res-fail-1',
      reservedCostInr: 0.01,
      summaryAtReserve: {
        timeZone: 'Asia/Kolkata',
        monthKey: '2026-12',
        resetsAt: '2026-12-31T18:30:00.000Z',
        budgetInr: 25,
        warningThresholdInr: 20,
        warningThresholdPct: 80,
        spentInr: 0.01,
        remainingInr: 24.99,
        percentUsed: 0.04,
        status: 'OK',
        disclaimer: 'Est',
      },
    });
    const failFinalizeSpy = vi
      .spyOn(usageService, 'finalizeUsageReservation')
      .mockResolvedValueOnce({
        record: {
          id: 'res-fail-1',
          userId: 'local-user',
          requestId: 'req-fail-1',
          modelId: 'unconfigured',
          modelRole: 'FAST',
          status: 'FAILED',
          inputTokens: 0,
          outputTokens: 0,
          totalTokens: 0,
          usageSource: 'ESTIMATED_FALLBACK',
          estimatedCostInr: '0.000000',
          fallbackUsed: false,
          createdAt: '2026-12-18T08:30:00.000Z',
        },
        summary: {
          timeZone: 'Asia/Kolkata',
          monthKey: '2026-12',
          resetsAt: '2026-12-31T18:30:00.000Z',
          budgetInr: 25,
          warningThresholdInr: 20,
          warningThresholdPct: 80,
          spentInr: 0,
          remainingInr: 25,
          percentUsed: 0,
          status: 'OK',
          disclaimer: 'Est',
        },
      });

    const badEnv = makeEnv({ GEMINI_API_KEY: '' });
    await expect(
      runChat({
        input: chatRequestSchema.parse({
          messages: [{ id: 'u1', role: 'user', parts: [{ type: 'text', text: 'Hello' }] }],
        }),
        userId: 'local-user',
        requestId: 'req-fail-1',
        envOverride: badEnv,
      }),
    ).rejects.toThrow(ModelUnavailableError);
    expect(failFinalizeSpy).toHaveBeenCalledWith(expect.objectContaining({ status: 'FAILED' }));
  });

  it('persists ABORTED usage via ESTIMATED_FALLBACK on stream cancellation and never leaks secrets', async () => {
    const secretKey = 'AIzaSySecretKeyLeakCheck99999999';
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    vi.spyOn(usageService, 'reserveBudgetForChat').mockResolvedValueOnce({
      reservationId: 'res-abort-1',
      reservedCostInr: 0.01,
      summaryAtReserve: {
        timeZone: 'Asia/Kolkata',
        monthKey: '2026-12',
        resetsAt: '2026-12-31T18:30:00.000Z',
        budgetInr: 25,
        warningThresholdInr: 20,
        warningThresholdPct: 80,
        spentInr: 0.01,
        remainingInr: 24.99,
        percentUsed: 0.04,
        status: 'OK',
        disclaimer: 'Est',
      },
    });
    const abortFinalizeSpy = vi
      .spyOn(usageService, 'finalizeUsageReservation')
      .mockResolvedValueOnce({
        record: {
          id: 'res-abort-1',
          userId: 'local-user',
          requestId: 'req-abort-1',
          modelId: 'gemini-free-fast',
          modelRole: 'FAST',
          status: 'ABORTED',
          inputTokens: 2,
          outputTokens: 2,
          totalTokens: 4,
          usageSource: 'ESTIMATED_FALLBACK',
          estimatedCostInr: '0.001000',
          fallbackUsed: false,
          createdAt: '2026-12-18T08:30:00.000Z',
        },
        summary: {
          timeZone: 'Asia/Kolkata',
          monthKey: '2026-12',
          resetsAt: '2026-12-31T18:30:00.000Z',
          budgetInr: 25,
          warningThresholdInr: 20,
          warningThresholdPct: 80,
          spentInr: 0.001,
          remainingInr: 24.999,
          percentUsed: 0.004,
          status: 'OK',
          disclaimer: 'Est',
        },
      });

    const controller = new AbortController();
    const env = makeEnv({
      AI_MODEL_FAST: 'gemini-free-fast',
      GEMINI_API_KEY: secretKey,
    });
    const registry = createModelRegistry({
      env,
      verifiedModels: ['gemini-free-fast'],
      providerOverride: new MockProviderV4({
        languageModels: {
          'gemini-free-fast': new MockLanguageModelV4({
            provider: 'google.generative-ai',
            modelId: 'gemini-free-fast',
            doStream: async () => ({
              stream: new ReadableStream({
                start(c) {
                  c.enqueue({ type: 'stream-start', warnings: [] });
                  c.enqueue({ type: 'text-start', id: 't1' });
                  c.enqueue({ type: 'text-delta', id: 't1', delta: 'Partial ' });
                },
                cancel() {
                  // aborted by reader
                },
              }),
            }),
          }),
        },
      }),
    });

    const response = await runChat({
      input: chatRequestSchema.parse({
        messages: [{ id: 'u1', role: 'user', parts: [{ type: 'text', text: 'Cancel test' }] }],
      }),
      userId: 'local-user',
      requestId: 'req-abort-1',
      abortSignal: controller.signal,
      envOverride: env,
      registryOverride: registry,
    });

    const reader = response.body?.getReader();
    expect(reader).toBeDefined();
    await reader!.read();
    controller.abort();
    await reader!.cancel();

    // Give async cancel/finalize microtasks a tick
    await new Promise((r) => setTimeout(r, 20));
    expect(abortFinalizeSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        status: 'ABORTED',
        fallbackOutputText: expect.stringContaining('Partial'),
      }),
    );

    for (const call of [...warnSpy.mock.calls, ...errorSpy.mock.calls]) {
      expect(JSON.stringify(call)).not.toContain(secretKey);
    }
  });

  it('connects validated task tools to runChat, executes Hinglish multi-step tool loop, and persists totalUsage', async () => {
    const prompt = buildAgentSystemPrompt({
      now: new Date('2026-12-18T08:30:00.000Z'),
      timeZone: 'Asia/Kolkata',
    });
    expect(prompt).toContain('English, Hinglish, or Hindi');

    vi.spyOn(usageService, 'reserveBudgetForChat').mockResolvedValueOnce({
      reservationId: 'res-tools-1',
      reservedCostInr: 0.05,
      summaryAtReserve: {
        timeZone: 'Asia/Kolkata',
        monthKey: '2026-12',
        resetsAt: '2026-12-31T18:30:00.000Z',
        budgetInr: 25,
        warningThresholdInr: 20,
        warningThresholdPct: 80,
        spentInr: 1.0,
        remainingInr: 24.0,
        percentUsed: 4,
        status: 'OK',
        disclaimer: 'Est',
      },
    });
    const finalizeSpy = vi.spyOn(usageService, 'finalizeUsageReservation').mockResolvedValueOnce({
      record: {
        id: 'res-tools-1',
        userId: 'local-user',
        requestId: 'req-tools-1',
        modelId: 'gemini-free-fast',
        modelRole: 'FAST',
        status: 'COMPLETED',
        inputTokens: 40,
        outputTokens: 25,
        totalTokens: 65,
        usageSource: 'PROVIDER_REPORTED',
        estimatedCostInr: '0.005000',
        fallbackUsed: false,
        createdAt: '2026-12-18T08:30:00.000Z',
      },
      summary: {
        timeZone: 'Asia/Kolkata',
        monthKey: '2026-12',
        resetsAt: '2026-12-31T18:30:00.000Z',
        budgetInr: 25,
        warningThresholdInr: 20,
        warningThresholdPct: 80,
        spentInr: 1.005,
        remainingInr: 23.995,
        percentUsed: 4.02,
        status: 'OK',
        disclaimer: 'Est',
      },
    });

    const createTaskSpy = vi.spyOn(taskService, 'create').mockResolvedValueOnce({
      id: '11111111-1111-4111-8111-111111111111',
      userId: 'local-user',
      title: 'Milk lana',
      description: null,
      completed: false,
      dueDate: '2026-12-19T11:30:00.000Z',
      priority: 'MEDIUM',
      projectId: null,
      project: null,
      tags: [],
      subtaskSummary: { total: 0, completed: 0 },
      recurrence: null,
      createdAt: '2026-12-18T08:30:00.000Z',
      updatedAt: '2026-12-18T08:30:00.000Z',
    });

    let callIndex = 0;
    const toolModel = new MockLanguageModelV4({
      provider: 'google.generative-ai',
      modelId: 'gemini-free-fast',
      doStream: async () => {
        callIndex += 1;
        if (callIndex === 1) {
          return {
            stream: new ReadableStream({
              start(controller) {
                controller.enqueue({ type: 'stream-start', warnings: [] });
                controller.enqueue({
                  type: 'tool-call',
                  toolCallId: 'call-create-1',
                  toolName: 'createTask',
                  input: JSON.stringify({
                    title: 'Milk lana',
                    dueDate: '2026-12-19T11:30:00.000Z',
                  }),
                });
                controller.enqueue({
                  type: 'finish',
                  finishReason: { unified: 'tool-calls', raw: 'tool-calls' },
                  usage: {
                    inputTokens: { total: 20, noCache: 20, cacheRead: 0, cacheWrite: 0 },
                    outputTokens: { total: 10, text: 10, reasoning: 0 },
                  },
                });
                controller.close();
              },
            }),
          };
        }
        return {
          stream: new ReadableStream({
            start(controller) {
              controller.enqueue({ type: 'stream-start', warnings: [] });
              controller.enqueue({ type: 'text-start', id: 't-reply' });
              controller.enqueue({
                type: 'text-delta',
                id: 't-reply',
                delta: 'Milk lana kal shaam 5 baje ke liye add kar diya hai.',
              });
              controller.enqueue({ type: 'text-end', id: 't-reply' });
              controller.enqueue({
                type: 'finish',
                finishReason: { unified: 'stop', raw: 'stop' },
                usage: {
                  inputTokens: { total: 20, noCache: 20, cacheRead: 0, cacheWrite: 0 },
                  outputTokens: { total: 15, text: 15, reasoning: 0 },
                },
              });
              controller.close();
            },
          }),
        };
      },
    });

    const env = makeEnv({
      AI_MODEL_FAST: 'gemini-free-fast',
      GEMINI_API_KEY: 'AIzaSyFakeRunChatToolsTestKey123',
      MAX_AGENT_STEPS: '5',
    });
    const registry = createModelRegistry({
      env,
      verifiedModels: ['gemini-free-fast'],
      providerOverride: new MockProviderV4({
        languageModels: { 'gemini-free-fast': toolModel },
      }),
    });

    const response = await runChat({
      input: chatRequestSchema.parse({
        messages: [
          {
            id: 'u-hinglish',
            role: 'user',
            parts: [{ type: 'text', text: 'kal 5 baje milk lana add kar' }],
          },
        ],
      }),
      userId: 'local-user',
      requestId: 'req-tools-1',
      envOverride: env,
      registryOverride: registry,
    });

    const bodyText = await response.text();
    expect(createTaskSpy).toHaveBeenCalledWith(
      'local-user',
      expect.objectContaining({
        title: 'Milk lana',
      }),
      'Asia/Kolkata',
      expect.any(Date),
    );
    expect(bodyText).toContain('tool-output-available');
    expect(bodyText).toContain('Milk lana kal shaam 5 baje ke liye add kar diya hai.');
    expect(finalizeSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        status: 'COMPLETED',
        reportedUsage: expect.objectContaining({
          inputTokens: 40,
          outputTokens: 25,
        }),
      }),
    );
  });

  it('enforces D-015 in streaming chat: does NOT invoke fallback model after a mutating tool executes', async () => {
    vi.spyOn(usageService, 'reserveBudgetForChat').mockResolvedValueOnce({
      reservationId: 'res-d015-1',
      reservedCostInr: 0.05,
      summaryAtReserve: {
        timeZone: 'Asia/Kolkata',
        monthKey: '2026-12',
        resetsAt: '2026-12-31T18:30:00.000Z',
        budgetInr: 25,
        warningThresholdInr: 20,
        warningThresholdPct: 80,
        spentInr: 1.0,
        remainingInr: 24.0,
        percentUsed: 4,
        status: 'OK',
        disclaimer: 'Est',
      },
    });
    vi.spyOn(usageService, 'finalizeUsageReservation').mockResolvedValue({
      record: {
        id: 'res-d015-1',
        userId: 'local-user',
        requestId: 'req-d015-1',
        modelId: 'gemini-free-fast',
        modelRole: 'FAST',
        status: 'FAILED',
        inputTokens: 0,
        outputTokens: 0,
        totalTokens: 0,
        usageSource: 'ESTIMATED_FALLBACK',
        estimatedCostInr: '0.001000',
        fallbackUsed: false,
        createdAt: '2026-12-18T08:30:00.000Z',
      },
      summary: {
        timeZone: 'Asia/Kolkata',
        monthKey: '2026-12',
        resetsAt: '2026-12-31T18:30:00.000Z',
        budgetInr: 25,
        warningThresholdInr: 20,
        warningThresholdPct: 80,
        spentInr: 1.001,
        remainingInr: 23.999,
        percentUsed: 4.004,
        status: 'OK',
        disclaimer: 'Est',
      },
    });

    const createTaskSpy = vi.spyOn(taskService, 'create').mockResolvedValueOnce({
      id: '22222222-2222-4222-8222-222222222222',
      userId: 'local-user',
      title: 'Once only',
      description: null,
      completed: false,
      dueDate: null,
      priority: 'MEDIUM',
      projectId: null,
      project: null,
      tags: [],
      subtaskSummary: { total: 0, completed: 0 },
      recurrence: null,
      createdAt: '2026-12-18T08:30:00.000Z',
      updatedAt: '2026-12-18T08:30:00.000Z',
    });

    let primaryCalls = 0;
    let backupCalls = 0;

    const primaryModel = new MockLanguageModelV4({
      provider: 'google.generative-ai',
      modelId: 'gemini-free-fast',
      doStream: async () => {
        primaryCalls += 1;
        if (primaryCalls === 1) {
          return {
            stream: new ReadableStream({
              start(controller) {
                controller.enqueue({ type: 'stream-start', warnings: [] });
                controller.enqueue({
                  type: 'tool-call',
                  toolCallId: 'call-create-once',
                  toolName: 'createTask',
                  input: JSON.stringify({ title: 'Once only' }),
                });
                controller.enqueue({
                  type: 'finish',
                  finishReason: { unified: 'tool-calls', raw: 'tool-calls' },
                  usage: {
                    inputTokens: { total: 10, noCache: 10, cacheRead: 0, cacheWrite: 0 },
                    outputTokens: { total: 5, text: 5, reasoning: 0 },
                  },
                });
                controller.close();
              },
            }),
          };
        }
        throw new APICallError({
          message: 'Transient 503 after step 1 mutation',
          url: 'https://generativelanguage.googleapis.com/v1beta',
          requestBodyValues: {},
          statusCode: 503,
          isRetryable: true,
        });
      },
    });

    const backupModel = new MockLanguageModelV4({
      provider: 'google.generative-ai',
      modelId: 'gemini-free-fallback',
      doStream: async () => {
        backupCalls += 1;
        return {
          stream: new ReadableStream({
            start(c) {
              c.enqueue({ type: 'stream-start', warnings: [] });
              c.enqueue({
                type: 'finish',
                finishReason: { unified: 'stop', raw: 'stop' },
                usage: {
                  inputTokens: { total: 0, noCache: 0, cacheRead: 0, cacheWrite: 0 },
                  outputTokens: { total: 0, text: 0, reasoning: 0 },
                },
              });
              c.close();
            },
          }),
        };
      },
    });

    const env = makeEnv({
      AI_MODEL_FAST: 'gemini-free-fast',
      AI_MODEL_FALLBACK: 'gemini-free-fallback',
      GEMINI_API_KEY: 'AIzaSyFakeD015Key123',
      MAX_AGENT_STEPS: '5',
    });
    const registry = createModelRegistry({
      env,
      verifiedModels: ['gemini-free-fast', 'gemini-free-fallback'],
      providerOverride: new MockProviderV4({
        languageModels: {
          'gemini-free-fast': primaryModel,
          'gemini-free-fallback': backupModel,
        },
      }),
    });

    const res = await runChat({
      input: chatRequestSchema.parse({
        messages: [{ id: 'u-mut', role: 'user', parts: [{ type: 'text', text: 'Add Once only' }] }],
      }),
      userId: 'local-user',
      requestId: 'req-d015-1',
      envOverride: env,
      registryOverride: registry,
    });

    const streamOutput = await res.text();
    expect(createTaskSpy).toHaveBeenCalledTimes(1);
    expect(backupCalls).toBe(0);
    expect(streamOutput).toContain('tool-output-available');
  });

  it('streams a user-friendly step-limit notice when MAX_AGENT_STEPS is reached without final text (DEF-3-01)', async () => {
    vi.spyOn(usageService, 'reserveBudgetForChat').mockResolvedValueOnce({
      reservationId: 'res-step-limit',
      reservedCostInr: 0.05,
      summaryAtReserve: {
        timeZone: 'Asia/Kolkata',
        monthKey: '2026-12',
        resetsAt: '2026-12-31T18:30:00.000Z',
        budgetInr: 25,
        warningThresholdInr: 20,
        warningThresholdPct: 80,
        spentInr: 0.1,
        remainingInr: 24.9,
        percentUsed: 0.4,
        status: 'OK',
        disclaimer: 'Est',
      },
    });
    vi.spyOn(usageService, 'finalizeUsageReservation').mockResolvedValueOnce({
      record: {
        id: 'rec-step-limit',
        userId: 'local-user',
        requestId: 'req-step-limit',
        modelId: 'gemini-free-fast',
        modelRole: 'FAST',
        status: 'COMPLETED',
        inputTokens: 20,
        outputTokens: 10,
        totalTokens: 30,
        usageSource: 'PROVIDER_REPORTED',
        estimatedCostInr: '0.010000',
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
        spentInr: 0.11,
        remainingInr: 24.89,
        percentUsed: 0.44,
        status: 'OK',
        disclaimer: 'Est',
      },
    });

    vi.spyOn(taskService, 'getPending').mockResolvedValue([]);

    let stepCalls = 0;
    const loopModel = new MockLanguageModelV4({
      provider: 'google.generative-ai',
      modelId: 'gemini-free-fast',
      doStream: async () => {
        stepCalls += 1;
        return {
          stream: new ReadableStream({
            start(controller) {
              controller.enqueue({ type: 'stream-start', warnings: [] });
              controller.enqueue({
                type: 'tool-call',
                toolCallId: `loop-${stepCalls}`,
                toolName: 'getPendingTasks',
                input: JSON.stringify({}),
              });
              controller.enqueue({
                type: 'finish',
                finishReason: { unified: 'tool-calls', raw: 'tool-calls' },
                usage: {
                  inputTokens: { total: 10, noCache: 10, cacheRead: 0, cacheWrite: 0 },
                  outputTokens: { total: 5, text: 5, reasoning: 0 },
                },
              });
              controller.close();
            },
          }),
        };
      },
    });

    const env = makeEnv({
      AI_MODEL_FAST: 'gemini-free-fast',
      GEMINI_API_KEY: 'AIzaSyFakeStepLimitKey123',
      MAX_AGENT_STEPS: '2',
    });
    const registry = createModelRegistry({
      env,
      verifiedModels: ['gemini-free-fast'],
      providerOverride: new MockProviderV4({
        languageModels: { 'gemini-free-fast': loopModel },
      }),
    });

    const res = await runChat({
      input: chatRequestSchema.parse({
        messages: [{ id: 'u-step', role: 'user', parts: [{ type: 'text', text: 'Loop check' }] }],
      }),
      userId: 'local-user',
      requestId: 'req-step-limit',
      envOverride: env,
      registryOverride: registry,
    });

    const output = await res.text();
    expect(stepCalls).toBe(2);
    expect(output).toContain('I stopped after reaching the limit of 2 steps');
  });
});
