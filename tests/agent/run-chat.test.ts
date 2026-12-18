import { APICallError } from 'ai';
import { MockLanguageModelV4, MockProviderV4 } from 'ai/test';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createModelRegistry } from '@/agent/model';
import { buildPhase2SystemPrompt } from '@/agent/prompts';
import { runChat } from '@/agent/run-chat';
import { POST as chatPostRoute } from '@/app/api/chat/route';
import { parseEnv, resetEnvCache, type AppEnv } from '@/lib/env';
import { BudgetExceededError, ModelUnavailableError } from '@/lib/errors';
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
});
