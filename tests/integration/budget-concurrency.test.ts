import { eq } from 'drizzle-orm';
import { MockLanguageModelV4, MockProviderV4 } from 'ai/test';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createModelRegistry } from '@/agent/model';
import { runChat } from '@/agent/run-chat';
import { GET as getTasksRoute, POST as createTaskRoute } from '@/app/api/tasks/route';
import { closeDb, getDb } from '@/db/client';
import { tasks, usageRecords } from '@/db/schema';
import * as currentUser from '@/lib/current-user';
import { LOCAL_USER_ID } from '@/lib/current-user';
import { parseEnv } from '@/lib/env';
import { BudgetExceededError } from '@/lib/errors';
import { usageRepository } from '@/repositories/usage.repository';
import { chatRequestSchema } from '@/validation/chat.schema';

describe('WP-2I Concurrent Budget Enforcement & Abort Integrity (planora_test)', () => {
  beforeEach(async () => {
    vi.restoreAllMocks();
    vi.spyOn(currentUser, 'requireCurrentUserId').mockResolvedValue(LOCAL_USER_ID);
    const db = getDb();
    await db.delete(usageRecords).where(eq(usageRecords.userId, LOCAL_USER_ID));
    await db.delete(tasks).where(eq(tasks.userId, LOCAL_USER_ID));
  });

  afterAll(async () => {
    const db = getDb();
    await db.delete(usageRecords).where(eq(usageRecords.userId, LOCAL_USER_ID));
    await db.delete(tasks).where(eq(tasks.userId, LOCAL_USER_ID));
    await closeDb();
  });

  it('prevents concurrent runChat calls from exceeding ₹25 and leaves Classic Mode tasks operational', async () => {
    // Leave ₹0.50 remaining before ₹25 ceiling
    const seed = await usageRepository.createReservation({
      userId: LOCAL_USER_ID,
      requestId: 'req-conc-seed',
      modelId: 'gemini-free-fast',
      modelRole: 'FAST',
      estimatedCostInr: '24.500000',
    });
    await usageRepository.finalizeRecord(LOCAL_USER_ID, seed.id, {
      status: 'COMPLETED',
      inputTokens: 1000,
      outputTokens: 1000,
      totalTokens: 2000,
      usageSource: 'PROVIDER_REPORTED',
      estimatedCostInr: '24.500000',
      fallbackUsed: false,
    });

    const env = parseEnv({
      DATABASE_URL: process.env.DATABASE_URL,
      AI_PROVIDER: 'google',
      AI_MODEL_FAST: 'gemini-free-fast',
      GEMINI_API_KEY: 'dummy-test-key',
      APP_TIMEZONE: 'Asia/Kolkata',
      MAX_OUTPUT_TOKENS: '4096',
    });

    let modelCalls = 0;
    const registry = createModelRegistry({
      env,
      verifiedModels: ['gemini-free-fast'],
      providerOverride: new MockProviderV4({
        languageModels: {
          'gemini-free-fast': new MockLanguageModelV4({
            provider: 'google.generative-ai',
            modelId: 'gemini-free-fast',
            doStream: async () => {
              modelCalls += 1;
              // Hold active stream open while the 9 concurrent requests execute budget preflight.
              await new Promise((resolve) => setTimeout(resolve, 600));
              return {
                stream: new ReadableStream({
                  start(c) {
                    c.enqueue({ type: 'stream-start', warnings: [] });
                    c.enqueue({ type: 'text-start', id: 't1' });
                    c.enqueue({ type: 'text-delta', id: 't1', delta: 'OK' });
                    c.enqueue({ type: 'text-end', id: 't1' });
                    c.enqueue({
                      type: 'finish',
                      finishReason: { unified: 'stop', raw: 'stop' },
                      usage: {
                        inputTokens: { total: 10, noCache: 10, cacheRead: 0, cacheWrite: 0 },
                        outputTokens: { total: 5, text: 5, reasoning: 0 },
                      },
                    });
                    c.close();
                  },
                }),
              };
            },
          }),
        },
      }),
    });

    const results = await Promise.allSettled(
      Array.from({ length: 10 }, async (_, idx) => {
        const res = await runChat({
          input: chatRequestSchema.parse({
            messages: [
              { id: `u-${idx}`, role: 'user', parts: [{ type: 'text', text: 'A'.repeat(3900) }] },
            ],
          }),
          userId: LOCAL_USER_ID,
          requestId: `req-conc-${idx}`,
          envOverride: env,
          registryOverride: registry,
        });
        await res.text();
        return res.status;
      }),
    );

    const succeeded = results.filter((r) => r.status === 'fulfilled');
    const blocked = results.filter((r) => r.status === 'rejected');
    expect(succeeded).toHaveLength(1);
    expect(modelCalls).toBe(1);
    expect(blocked).toHaveLength(9);
    for (const item of blocked) {
      expect(item.reason).toBeInstanceOf(BudgetExceededError);
    }

    // Classic Mode remains untouched and operational
    const taskRes = await createTaskRoute(
      new Request('http://localhost:3000/api/tasks', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ title: 'WP-2I classic task verification' }),
      }),
    );
    expect(taskRes.status).toBe(201);
    const listRes = await getTasksRoute(new Request('http://localhost:3000/api/tasks'));
    expect((await listRes.json()).tasks).toHaveLength(1);
  });

  it('persists ABORTED usage cleanly when stream is cancelled mid-flight', async () => {
    const env = parseEnv({
      DATABASE_URL: process.env.DATABASE_URL,
      AI_PROVIDER: 'google',
      AI_MODEL_FAST: 'gemini-free-fast',
      GEMINI_API_KEY: 'dummy-test-key',
      APP_TIMEZONE: 'Asia/Kolkata',
    });
    const abortController = new AbortController();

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
                  c.enqueue({ type: 'text-delta', id: 't1', delta: 'Aborted chunk' });
                  abortController.abort();
                  c.enqueue({ type: 'text-end', id: 't1' });
                  c.close();
                },
              }),
            }),
          }),
        },
      }),
    });

    const response = await runChat({
      input: chatRequestSchema.parse({
        messages: [{ id: 'u-abort', role: 'user', parts: [{ type: 'text', text: 'Hi' }] }],
      }),
      userId: LOCAL_USER_ID,
      requestId: 'req-abort-db',
      abortSignal: abortController.signal,
      envOverride: env,
      registryOverride: registry,
    });
    await response.text();

    const rows = await usageRepository.listFinalizedByUser(LOCAL_USER_ID);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.status).toBe('ABORTED');
  });
});
