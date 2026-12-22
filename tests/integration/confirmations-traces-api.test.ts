import { APICallError } from 'ai';
import { MockLanguageModelV4, MockProviderV4 } from 'ai/test';
import { eq } from 'drizzle-orm';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createAgentContext } from '@/agent/context';
import { createModelRegistry } from '@/agent/model';
import { runChat } from '@/agent/run-chat';
import { buildTaskTools } from '@/agent/tools';
import { POST as cancelConfirmationRoute } from '@/app/api/confirmations/[id]/cancel/route';
import { POST as confirmConfirmationRoute } from '@/app/api/confirmations/[id]/confirm/route';
import { GET as listConfirmationsRoute } from '@/app/api/confirmations/route';
import { GET as listTracesRoute } from '@/app/api/traces/route';
import { closeDb, getDb } from '@/db/client';
import {
  conversations,
  messages,
  pendingActions,
  tasks,
  toolCallLogs,
  usageRecords,
} from '@/db/schema';
import * as currentUser from '@/lib/current-user';
import { LOCAL_USER_ID } from '@/lib/current-user';
import { parseEnv } from '@/lib/env';
import { NotFoundError } from '@/lib/errors';
import { confirmationRepository } from '@/repositories/confirmation.repository';
import { conversationRepository } from '@/repositories/conversation.repository';
import { toolCallLogRepository } from '@/repositories/tool-call-log.repository';
import { taskService } from '@/services/task.service';
import { chatRequestSchema } from '@/validation/chat.schema';

function makeTestEnv(maxSteps = '5') {
  return parseEnv({
    DATABASE_URL: 'postgresql://user:pass@localhost:5432/planora_dev',
    AI_PROVIDER: 'google',
    APP_TIMEZONE: 'Asia/Kolkata',
    GEMINI_API_KEY: 'AIzaSyFakePhase6IntegrationKey123',
    AI_MODEL_FAST: 'gemini-free-fast',
    MAX_HISTORY_MESSAGES: '30',
    MAX_OUTPUT_TOKENS: '512',
    MAX_AGENT_STEPS: maxSteps,
  });
}

describe('Phase 6 Confirmations, Traces & FIND-5-01 Integration Tests (planora_test)', () => {
  const OTHER_USER = 'other-tenant-user-p6';

  async function cleanupTestRows() {
    const db = getDb();
    await db.delete(toolCallLogs).where(eq(toolCallLogs.userId, LOCAL_USER_ID));
    await db.delete(toolCallLogs).where(eq(toolCallLogs.userId, OTHER_USER));
    await db.delete(pendingActions).where(eq(pendingActions.userId, LOCAL_USER_ID));
    await db.delete(pendingActions).where(eq(pendingActions.userId, OTHER_USER));
    await db.delete(conversations).where(eq(conversations.userId, LOCAL_USER_ID));
    await db.delete(conversations).where(eq(conversations.userId, OTHER_USER));
    await db.delete(tasks).where(eq(tasks.userId, LOCAL_USER_ID));
    await db.delete(tasks).where(eq(tasks.userId, OTHER_USER));
    await db.delete(usageRecords).where(eq(usageRecords.userId, LOCAL_USER_ID));
  }

  beforeEach(async () => {
    vi.restoreAllMocks();
    vi.spyOn(currentUser, 'requireCurrentUserId').mockResolvedValue(LOCAL_USER_ID);
    await cleanupTestRows();
  });

  afterAll(async () => {
    await cleanupTestRows();
    await closeDb();
  });

  it('creates pending_actions on deleteTask without deleting, handles concurrent single-use confirm (200 vs 409), cancel, expiry (409), and cross-user 404 isolation', async () => {
    const conv = await conversationRepository.create(LOCAL_USER_ID, 'Delete test');
    const targetTask = await taskService.create(LOCAL_USER_ID, {
      title: 'Keep until confirmed',
      priority: 'HIGH',
    });

    const tools = buildTaskTools(
      createAgentContext({
        userId: LOCAL_USER_ID,
        conversationId: conv.id,
        now: new Date(),
        timeZone: 'Asia/Kolkata',
      }),
    );

    const toolRes = (await tools.deleteTask.execute!(
      { id: targetTask.id },
      { toolCallId: 'tc-del-1', messages: [], context: {} },
    )) as { ok: true; data: { confirmationId: string; status: string; deleted: boolean } };

    expect(toolRes).toMatchObject({ ok: true });
    expect(toolRes.data.status).toBe('confirmation_required');
    expect(toolRes.data.deleted).toBe(false);

    const stillPresent = await taskService.getById(LOCAL_USER_ID, targetTask.id);
    expect(stillPresent.id).toBe(targetTask.id);

    // Seed an OTHER_USER pending action & trace row to verify strict cross-user isolation
    const otherTask = await taskService.create(OTHER_USER, {
      title: 'Other user protected task',
      priority: 'MEDIUM',
    });
    const otherPending = await confirmationRepository.create({
      userId: OTHER_USER,
      actionType: 'DELETE_TASK',
      payload: { taskId: otherTask.id, title: otherTask.title, recurrenceScope: 'occurrence' },
      createdAt: new Date(),
      expiresAt: new Date(Date.now() + 600_000),
    });

    const listRes = await listConfirmationsRoute(
      new Request(`http://localhost:3000/api/confirmations?conversationId=${conv.id}`),
    );
    expect(listRes.status).toBe(200);
    const listed = (await listRes.json()).actions as Array<{ id: string }>;
    expect(listed.map((a) => a.id)).toEqual([toolRes.data.confirmationId]);
    expect(listed.map((a) => a.id)).not.toContain(otherPending.id);

    // Cross-user confirm/cancel must return 404
    const crossConfirmRes = await confirmConfirmationRoute(
      new Request(`http://localhost:3000/api/confirmations/${otherPending.id}/confirm`, {
        method: 'POST',
      }),
      { params: Promise.resolve({ id: otherPending.id }) },
    );
    expect(crossConfirmRes.status).toBe(404);

    const crossCancelRes = await cancelConfirmationRoute(
      new Request(`http://localhost:3000/api/confirmations/${otherPending.id}/cancel`, {
        method: 'POST',
      }),
      { params: Promise.resolve({ id: otherPending.id }) },
    );
    expect(crossCancelRes.status).toBe(404);

    // Concurrent double-confirm: PostgreSQL FOR UPDATE enforces single-use atomicity
    const [r1, r2] = await Promise.all([
      confirmConfirmationRoute(
        new Request(
          `http://localhost:3000/api/confirmations/${toolRes.data.confirmationId}/confirm`,
          { method: 'POST' },
        ),
        { params: Promise.resolve({ id: toolRes.data.confirmationId }) },
      ),
      confirmConfirmationRoute(
        new Request(
          `http://localhost:3000/api/confirmations/${toolRes.data.confirmationId}/confirm`,
          { method: 'POST' },
        ),
        { params: Promise.resolve({ id: toolRes.data.confirmationId }) },
      ),
    ]);

    const statuses = [r1.status, r2.status].sort((a, b) => a - b);
    expect(statuses).toEqual([200, 409]);

    await expect(taskService.getById(LOCAL_USER_ID, targetTask.id)).rejects.toThrow(NotFoundError);

    // Cancel flow keeps task intact and blocks subsequent confirm with 409
    const cancelTask = await taskService.create(LOCAL_USER_ID, {
      title: 'Do not delete on cancel',
      priority: 'LOW',
    });
    const cancelPending = await confirmationRepository.create({
      userId: LOCAL_USER_ID,
      actionType: 'DELETE_TASK',
      payload: { taskId: cancelTask.id, title: cancelTask.title, recurrenceScope: 'occurrence' },
      createdAt: new Date(),
      expiresAt: new Date(Date.now() + 600_000),
    });

    const cancelRes = await cancelConfirmationRoute(
      new Request(`http://localhost:3000/api/confirmations/${cancelPending.id}/cancel`, {
        method: 'POST',
      }),
      { params: Promise.resolve({ id: cancelPending.id }) },
    );
    expect(cancelRes.status).toBe(200);
    expect((await cancelRes.json()).action.status).toBe('CANCELLED');
    expect((await taskService.getById(LOCAL_USER_ID, cancelTask.id)).id).toBe(cancelTask.id);

    const confirmAfterCancel = await confirmConfirmationRoute(
      new Request(`http://localhost:3000/api/confirmations/${cancelPending.id}/confirm`, {
        method: 'POST',
      }),
      { params: Promise.resolve({ id: cancelPending.id }) },
    );
    expect(confirmAfterCancel.status).toBe(409);

    // Expired confirmation transitions to EXPIRED and returns 409 without deleting
    const expiredTask = await taskService.create(LOCAL_USER_ID, {
      title: 'Keep expired target',
      priority: 'MEDIUM',
    });
    const expiredPending = await confirmationRepository.create({
      userId: LOCAL_USER_ID,
      actionType: 'DELETE_TASK',
      payload: { taskId: expiredTask.id, title: expiredTask.title, recurrenceScope: 'occurrence' },
      createdAt: new Date(Date.now() - 700_000),
      expiresAt: new Date(Date.now() - 60_000),
    });

    const expiredConfirmRes = await confirmConfirmationRoute(
      new Request(`http://localhost:3000/api/confirmations/${expiredPending.id}/confirm`, {
        method: 'POST',
      }),
      { params: Promise.resolve({ id: expiredPending.id }) },
    );
    expect(expiredConfirmRes.status).toBe(409);
    const expiredBody = (await expiredConfirmRes.json()) as {
      error: { code: string; details?: { status?: string } };
    };
    expect(expiredBody.error.code).toBe('CONFLICT');
    expect(expiredBody.error.details?.status).toBe('EXPIRED');
    expect((await taskService.getById(LOCAL_USER_ID, expiredTask.id)).id).toBe(expiredTask.id);
  });

  it('persists tool_call_logs across runChat + enforces GET /api/traces ownership + resolves FIND-5-01 interrupted streams and duplicate user retries', async () => {
    const conv = await conversationRepository.create(LOCAL_USER_ID, 'Traces & FIND-5-01');
    const env = makeTestEnv('5');

    // Seed OTHER_USER trace row to confirm isolation on GET /api/traces
    await toolCallLogRepository.insertBatch([
      {
        userId: OTHER_USER,
        requestId: 'other-req',
        stepIndex: 1,
        toolName: 'getAllTasks',
        arguments: {},
        result: { ok: true, data: { tasks: [] } },
        status: 'success',
        durationMs: 5,
      },
    ]);

    // 1. Interrupted/failed stream AFTER partial prose emission must NOT persist partial assistant prose (FIND-5-01)
    const failingModel = new MockLanguageModelV4({
      provider: 'google.generative-ai',
      modelId: 'gemini-free-fast',
      doStream: async () => ({
        stream: new ReadableStream({
          start(controller) {
            controller.enqueue({ type: 'stream-start', warnings: [] });
            controller.enqueue({ type: 'text-start', id: 'part-1' });
            controller.enqueue({
              type: 'text-delta',
              id: 'part-1',
              delta: 'Half-written incomplete text',
            });
            setTimeout(() => {
              controller.error(
                new APICallError({
                  message: 'Mid-stream disconnect',
                  url: 'https://generativelanguage.googleapis.com/v1beta',
                  requestBodyValues: {},
                  statusCode: 500,
                  isRetryable: false,
                }),
              );
            }, 15);
          },
        }),
      }),
    });

    const failingRes = await runChat({
      input: chatRequestSchema.parse({
        conversationId: conv.id,
        messages: [{ id: 'u1', role: 'user', parts: [{ type: 'text', text: 'List my tasks' }] }],
      }),
      userId: LOCAL_USER_ID,
      requestId: 'req-p6-fail',
      envOverride: env,
      registryOverride: createModelRegistry({
        env,
        verifiedModels: ['gemini-free-fast'],
        providerOverride: new MockProviderV4({
          languageModels: { 'gemini-free-fast': failingModel },
        }),
      }),
    });
    await failingRes.text();

    const db = getDb();
    const afterFailMsgs = await db
      .select()
      .from(messages)
      .where(eq(messages.conversationId, conv.id));
    expect(afterFailMsgs).toHaveLength(1);
    expect(afterFailMsgs[0]?.role).toBe('user');

    // 2. Retry same user message ("List my tasks"): must NOT duplicate user turn AND must log tool_call_logs
    let retryStep = 0;
    const retryModel = new MockLanguageModelV4({
      provider: 'google.generative-ai',
      modelId: 'gemini-free-fast',
      doStream: async () => {
        retryStep += 1;
        if (retryStep === 1) {
          return {
            stream: new ReadableStream({
              start(controller) {
                controller.enqueue({ type: 'stream-start', warnings: [] });
                controller.enqueue({
                  type: 'tool-call',
                  toolCallId: 'tc-trace-1',
                  toolName: 'getAllTasks',
                  input: JSON.stringify({}),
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
              controller.enqueue({ type: 'text-start', id: 'txt-final' });
              controller.enqueue({
                type: 'text-delta',
                id: 'txt-final',
                delta: 'You have 0 tasks right now.',
              });
              controller.enqueue({ type: 'text-end', id: 'txt-final' });
              controller.enqueue({
                type: 'finish',
                finishReason: { unified: 'stop', raw: 'stop' },
                usage: {
                  inputTokens: { total: 25, noCache: 25, cacheRead: 0, cacheWrite: 0 },
                  outputTokens: { total: 12, text: 12, reasoning: 0 },
                },
              });
              controller.close();
            },
          }),
        };
      },
    });

    const retryRes = await runChat({
      input: chatRequestSchema.parse({
        conversationId: conv.id,
        messages: [{ id: 'u2', role: 'user', parts: [{ type: 'text', text: 'List my tasks' }] }],
      }),
      userId: LOCAL_USER_ID,
      requestId: 'req-p6-retry',
      envOverride: env,
      registryOverride: createModelRegistry({
        env,
        verifiedModels: ['gemini-free-fast'],
        providerOverride: new MockProviderV4({
          languageModels: { 'gemini-free-fast': retryModel },
        }),
      }),
    });
    await retryRes.text();

    const afterRetryMsgs = await db
      .select()
      .from(messages)
      .where(eq(messages.conversationId, conv.id));
    expect(afterRetryMsgs.map((m) => m.role)).toEqual(['user', 'assistant']);

    const tracesRes = await listTracesRoute(
      new Request(`http://localhost:3000/api/traces?conversationId=${conv.id}`),
    );
    expect(tracesRes.status).toBe(200);
    const tracesBody = (await tracesRes.json()) as {
      traces: Array<{ userId: string; toolName: string; stepIndex: number; status: string }>;
    };
    expect(tracesBody.traces).toHaveLength(1);
    expect(tracesBody.traces[0]?.userId).toBe(LOCAL_USER_ID);
    expect(tracesBody.traces[0]?.toolName).toBe('getAllTasks');
    expect(tracesBody.traces[0]?.stepIndex).toBe(1);
    expect(tracesBody.traces[0]?.status).toBe('success');
  });
});
