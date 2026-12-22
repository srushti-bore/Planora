import { eq } from 'drizzle-orm';
import { MockLanguageModelV4, MockProviderV4 } from 'ai/test';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createModelRegistry } from '@/agent/model';
import { runChat } from '@/agent/run-chat';
import { POST as chatPostRoute } from '@/app/api/chat/route';
import { closeDb, getDb } from '@/db/client';
import { usageRecords } from '@/db/schema';
import * as currentUser from '@/lib/current-user';
import { LOCAL_USER_ID } from '@/lib/current-user';
import { parseEnv } from '@/lib/env';
import { usageRepository } from '@/repositories/usage.repository';
import { chatRequestSchema } from '@/validation/chat.schema';

describe('WP-2G Chat Backend Integration against PostgreSQL (planora_test)', () => {
  beforeEach(async () => {
    vi.restoreAllMocks();
    vi.spyOn(currentUser, 'requireCurrentUserId').mockResolvedValue(LOCAL_USER_ID);
    const db = getDb();
    await db.delete(usageRecords).where(eq(usageRecords.userId, LOCAL_USER_ID));
  });

  afterAll(async () => {
    const db = getDb();
    await db.delete(usageRecords).where(eq(usageRecords.userId, LOCAL_USER_ID));
    await closeDb();
  });

  it('rejects invalid payloads (400) and blocks at ₹25 (429 BUDGET_EXCEEDED) on POST /api/chat', async () => {
    const badRes = await chatPostRoute(
      new Request('http://localhost:3000/api/chat', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ messages: [] }),
      }),
    );
    expect(badRes.status).toBe(400);
    expect((await badRes.json()).error.code).toBe('VALIDATION_ERROR');

    // Seed ₹25 spend
    const seed = await usageRepository.createReservation({
      userId: LOCAL_USER_ID,
      requestId: 'req-chat-block-seed',
      modelId: 'gemini-free-fast',
      modelRole: 'FAST',
      estimatedCostInr: '25.000000',
    });
    await usageRepository.finalizeRecord(LOCAL_USER_ID, seed.id, {
      status: 'COMPLETED',
      inputTokens: 1000,
      outputTokens: 1000,
      totalTokens: 2000,
      usageSource: 'PROVIDER_REPORTED',
      estimatedCostInr: '25.000000',
      fallbackUsed: false,
    });

    const blockedRes = await chatPostRoute(
      new Request('http://localhost:3000/api/chat', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          messages: [{ id: 'u1', role: 'user', parts: [{ type: 'text', text: 'Hi' }] }],
        }),
      }),
    );
    expect(blockedRes.status).toBe(429);
    expect((await blockedRes.json()).error.code).toBe('BUDGET_EXCEEDED');
  });

  it('persists finalized usage_records in PostgreSQL and keeps server overhead < 500ms (NFR-PERF-002)', async () => {
    const env = parseEnv({
      DATABASE_URL: process.env.DATABASE_URL,
      AI_PROVIDER: 'google',
      AI_MODEL_FAST: 'gemini-free-fast',
      GEMINI_API_KEY: 'dummy-test-key',
      APP_TIMEZONE: 'Asia/Kolkata',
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
                  c.enqueue({ type: 'text-delta', id: 't1', delta: 'DB persisted reply' });
                  c.enqueue({ type: 'text-end', id: 't1' });
                  c.enqueue({
                    type: 'finish',
                    finishReason: { unified: 'stop', raw: 'stop' },
                    usage: {
                      inputTokens: { total: 20, noCache: 20, cacheRead: 0, cacheWrite: 0 },
                      outputTokens: { total: 10, text: 10, reasoning: 0 },
                    },
                  });
                  c.close();
                },
              }),
            }),
          }),
        },
      }),
    });

    const t0 = performance.now();
    const res = await runChat({
      input: chatRequestSchema.parse({
        messages: [{ id: 'u1', role: 'user', parts: [{ type: 'text', text: 'Hello DB' }] }],
      }),
      userId: LOCAL_USER_ID,
      requestId: 'req-chat-db-1',
      envOverride: env,
      registryOverride: registry,
    });
    const overheadMs = performance.now() - t0;
    expect(overheadMs).toBeLessThan(500);

    const text = await res.text();
    expect(text).toContain('DB persisted reply');

    const rows = await usageRepository.listFinalizedByUser(LOCAL_USER_ID);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.status).toBe('COMPLETED');
    expect(rows[0]?.totalTokens).toBe(30);
    expect(Number.parseFloat(rows[0]?.estimatedCostInr ?? '0')).toBeGreaterThan(0);
  });
});
