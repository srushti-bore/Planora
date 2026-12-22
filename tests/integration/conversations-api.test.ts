import { MockLanguageModelV4, MockProviderV4 } from 'ai/test';
import { eq } from 'drizzle-orm';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createModelRegistry } from '@/agent/model';
import { runChat } from '@/agent/run-chat';
import { POST as chatPostRoute } from '@/app/api/chat/route';
import {
  DELETE as deleteConversationRoute,
  GET as getConversationRoute,
  PATCH as patchConversationRoute,
} from '@/app/api/conversations/[id]/route';
import {
  GET as listConversationsRoute,
  POST as createConversationRoute,
} from '@/app/api/conversations/route';
import { closeDb, getDb } from '@/db/client';
import { conversations, messages, tasks, usageRecords } from '@/db/schema';
import * as currentUser from '@/lib/current-user';
import { LOCAL_USER_ID } from '@/lib/current-user';
import { parseEnv } from '@/lib/env';
import { NotFoundError } from '@/lib/errors';
import { conversationRepository } from '@/repositories/conversation.repository';
import { chatRequestSchema } from '@/validation/chat.schema';

function makeTestEnv(maxHistory = '30') {
  return parseEnv({
    DATABASE_URL: 'postgresql://user:pass@localhost:5432/planora_dev',
    AI_PROVIDER: 'google',
    APP_TIMEZONE: 'Asia/Kolkata',
    GEMINI_API_KEY: 'AIzaSyFakePhase5IntegrationKey123',
    AI_MODEL_FAST: 'gemini-free-fast',
    MAX_HISTORY_MESSAGES: maxHistory,
    MAX_OUTPUT_TOKENS: '512',
    MAX_AGENT_STEPS: '5',
  });
}

describe('Phase 5 Conversations & Persistence Integration Tests (planora_test)', () => {
  const OTHER_USER = 'other-tenant-user';

  beforeEach(async () => {
    vi.restoreAllMocks();
    vi.spyOn(currentUser, 'requireCurrentUserId').mockResolvedValue(LOCAL_USER_ID);
    const db = getDb();
    await db.delete(conversations).where(eq(conversations.userId, LOCAL_USER_ID));
    await db.delete(conversations).where(eq(conversations.userId, OTHER_USER));
    await db.delete(tasks).where(eq(tasks.userId, LOCAL_USER_ID));
    await db.delete(usageRecords).where(eq(usageRecords.userId, LOCAL_USER_ID));
  });

  afterAll(async () => {
    const db = getDb();
    await db.delete(conversations).where(eq(conversations.userId, LOCAL_USER_ID));
    await db.delete(conversations).where(eq(conversations.userId, OTHER_USER));
    await db.delete(tasks).where(eq(tasks.userId, LOCAL_USER_ID));
    await db.delete(usageRecords).where(eq(usageRecords.userId, LOCAL_USER_ID));
    await closeDb();
  });

  it('supports CRUD routes, cascade delete on DELETE /api/conversations/:id, and strict cross-user 404 isolation', async () => {
    // 1. Create empty & titled conversations
    const createRes1 = await createConversationRoute(
      new Request('http://localhost:3000/api/conversations', { method: 'POST' }),
    );
    expect(createRes1.status).toBe(201);
    const created1 = (await createRes1.json()).conversation as { id: string; title: string | null };
    expect(created1.title).toBeNull();

    const createRes2 = await createConversationRoute(
      new Request('http://localhost:3000/api/conversations', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ title: 'Study Schedule' }),
      }),
    );
    expect(createRes2.status).toBe(201);

    // 2. List conversations scoped to local-user
    const listRes = await listConversationsRoute(
      new Request('http://localhost:3000/api/conversations', { method: 'GET' }),
    );
    expect(listRes.status).toBe(200);
    const listed = (await listRes.json()).conversations as Array<{ id: string }>;
    expect(listed.map((c) => c.id)).toContain(created1.id);

    // 3. Rename
    const patchRes = await patchConversationRoute(
      new Request(`http://localhost:3000/api/conversations/${created1.id}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ title: 'Renamed Chat' }),
      }),
      { params: Promise.resolve({ id: created1.id }) },
    );
    expect(patchRes.status).toBe(200);
    expect((await patchRes.json()).conversation.title).toBe('Renamed Chat');

    // 4. Cross-user isolation: seed OTHER_USER conversation + message
    const otherConv = await conversationRepository.create(OTHER_USER, 'Secret Other Conv');
    await conversationRepository.appendMessage({
      userId: OTHER_USER,
      conversationId: otherConv.id,
      role: 'user',
      parts: [{ type: 'text', text: 'Private prompt' }],
    });

    const otherListRes = await listConversationsRoute(
      new Request('http://localhost:3000/api/conversations'),
    );
    const otherListedIds = ((await otherListRes.json()).conversations as Array<{ id: string }>).map(
      (c) => c.id,
    );
    expect(otherListedIds).not.toContain(otherConv.id);

    const otherGetRes = await getConversationRoute(
      new Request(`http://localhost:3000/api/conversations/${otherConv.id}`),
      { params: Promise.resolve({ id: otherConv.id }) },
    );
    expect(otherGetRes.status).toBe(404);

    const otherPatchRes = await patchConversationRoute(
      new Request(`http://localhost:3000/api/conversations/${otherConv.id}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ title: 'Hijack' }),
      }),
      { params: Promise.resolve({ id: otherConv.id }) },
    );
    expect(otherPatchRes.status).toBe(404);

    const otherDeleteRes = await deleteConversationRoute(
      new Request(`http://localhost:3000/api/conversations/${otherConv.id}`, { method: 'DELETE' }),
      { params: Promise.resolve({ id: otherConv.id }) },
    );
    expect(otherDeleteRes.status).toBe(404);

    // Also reject POST /api/chat targeting another user's conversationId (fail before budget/provider)
    const crossChatRes = await chatPostRoute(
      new Request('http://localhost:3000/api/chat', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          conversationId: otherConv.id,
          messages: [{ id: 'u1', role: 'user', parts: [{ type: 'text', text: 'Read history' }] }],
        }),
      }),
    );
    expect(crossChatRes.status).toBe(404);
    await expect(
      runChat({
        input: chatRequestSchema.parse({
          conversationId: otherConv.id,
          messages: [{ id: 'u2', role: 'user', parts: [{ type: 'text', text: 'Direct runChat' }] }],
        }),
        userId: LOCAL_USER_ID,
        requestId: 'req-cross-runchat',
        envOverride: makeTestEnv(),
      }),
    ).rejects.toThrow(NotFoundError);

    // 5. Cascade deletion removes messages from PostgreSQL
    await conversationRepository.appendMessage({
      userId: LOCAL_USER_ID,
      conversationId: created1.id,
      role: 'user',
      parts: [{ type: 'text', text: 'Will be deleted on cascade' }],
    });
    const db = getDb();
    const beforeMsgs = await db
      .select()
      .from(messages)
      .where(eq(messages.conversationId, created1.id));
    expect(beforeMsgs).toHaveLength(1);

    const delRes = await deleteConversationRoute(
      new Request(`http://localhost:3000/api/conversations/${created1.id}`, { method: 'DELETE' }),
      { params: Promise.resolve({ id: created1.id }) },
    );
    expect(delRes.status).toBe(204);

    const afterMsgs = await db
      .select()
      .from(messages)
      .where(eq(messages.conversationId, created1.id));
    expect(afterMsgs).toHaveLength(0);
  });

  it('persists tool calls across turns ("add task call mom" -> "make it high priority"), keeps two conversations isolated, and enforces MAX_HISTORY_MESSAGES', async () => {
    const convA = await conversationRepository.create(LOCAL_USER_ID);
    const convB = await conversationRepository.create(LOCAL_USER_ID, 'Unrelated Chat B');
    const env = makeTestEnv('3');

    const observedPrompts: string[] = [];
    let turn = 0;

    const scriptedModel = new MockLanguageModelV4({
      provider: 'google.generative-ai',
      modelId: 'gemini-free-fast',
      doStream: async ({ prompt }) => {
        observedPrompts.push(JSON.stringify(prompt));
        turn += 1;

        // Turn 1 (step 1): createTask("Call mom")
        if (turn === 1) {
          return {
            stream: new ReadableStream({
              start(controller) {
                controller.enqueue({ type: 'stream-start', warnings: [] });
                controller.enqueue({
                  type: 'tool-call',
                  toolCallId: 'tc-call-mom',
                  toolName: 'createTask',
                  input: JSON.stringify({ title: 'Call mom' }),
                });
                controller.enqueue({
                  type: 'finish',
                  finishReason: { unified: 'tool-calls', raw: 'tool-calls' },
                  usage: {
                    inputTokens: { total: 10, noCache: 10, cacheRead: 0, cacheWrite: 0 },
                    outputTokens: { total: 6, text: 6, reasoning: 0 },
                  },
                });
                controller.close();
              },
            }),
          };
        }

        // Turn 1 (step 2): confirm Call mom created
        if (turn === 2) {
          return {
            stream: new ReadableStream({
              start(controller) {
                controller.enqueue({ type: 'stream-start', warnings: [] });
                controller.enqueue({ type: 'text-start', id: 't-1' });
                controller.enqueue({
                  type: 'text-delta',
                  id: 't-1',
                  delta: 'Created task "Call mom".',
                });
                controller.enqueue({ type: 'text-end', id: 't-1' });
                controller.enqueue({
                  type: 'finish',
                  finishReason: { unified: 'stop', raw: 'stop' },
                  usage: {
                    inputTokens: { total: 14, noCache: 14, cacheRead: 0, cacheWrite: 0 },
                    outputTokens: { total: 8, text: 8, reasoning: 0 },
                  },
                });
                controller.close();
              },
            }),
          };
        }

        // Turn 2 (step 1): follow-up in Conv A reads created taskId from persisted history and updates priority
        if (turn === 3) {
          const allDbTasks = await getDb()
            .select()
            .from(tasks)
            .where(eq(tasks.userId, LOCAL_USER_ID));
          const callMomTask = allDbTasks.find((t) => t.title === 'Call mom');
          expect(callMomTask).toBeDefined();

          return {
            stream: new ReadableStream({
              start(controller) {
                controller.enqueue({ type: 'stream-start', warnings: [] });
                controller.enqueue({
                  type: 'tool-call',
                  toolCallId: 'tc-update-priority',
                  toolName: 'updateTask',
                  input: JSON.stringify({ id: callMomTask!.id, priority: 'HIGH' }),
                });
                controller.enqueue({
                  type: 'finish',
                  finishReason: { unified: 'tool-calls', raw: 'tool-calls' },
                  usage: {
                    inputTokens: { total: 20, noCache: 20, cacheRead: 0, cacheWrite: 0 },
                    outputTokens: { total: 8, text: 8, reasoning: 0 },
                  },
                });
                controller.close();
              },
            }),
          };
        }

        // Subsequent text completions (Turn 2 step 2 & Conversation B)
        return {
          stream: new ReadableStream({
            start(controller) {
              controller.enqueue({ type: 'stream-start', warnings: [] });
              controller.enqueue({ type: 'text-start', id: 't-next' });
              controller.enqueue({
                type: 'text-delta',
                id: 't-next',
                delta: turn === 4 ? 'Updated "Call mom" to HIGH priority.' : 'Separate chat reply.',
              });
              controller.enqueue({ type: 'text-end', id: 't-next' });
              controller.enqueue({
                type: 'finish',
                finishReason: { unified: 'stop', raw: 'stop' },
                usage: {
                  inputTokens: { total: 10, noCache: 10, cacheRead: 0, cacheWrite: 0 },
                  outputTokens: { total: 8, text: 8, reasoning: 0 },
                },
              });
              controller.close();
            },
          }),
        };
      },
    });

    const registry = createModelRegistry({
      env,
      verifiedModels: ['gemini-free-fast'],
      providerOverride: new MockProviderV4({
        languageModels: { 'gemini-free-fast': scriptedModel },
      }),
    });

    // Turn 1 in Conversation A
    const res1 = await runChat({
      input: chatRequestSchema.parse({
        conversationId: convA.id,
        messages: [
          { id: 'u1', role: 'user', parts: [{ type: 'text', text: 'add task call mom' }] },
        ],
      }),
      userId: LOCAL_USER_ID,
      requestId: 'req-p5-turn1',
      envOverride: env,
      registryOverride: registry,
    });
    expect(await res1.text()).toContain('Created task');

    // Follow-up Turn 2 in Conversation A (send only latest message to prove history came from DB!)
    const res2 = await runChat({
      input: chatRequestSchema.parse({
        conversationId: convA.id,
        messages: [
          { id: 'u2', role: 'user', parts: [{ type: 'text', text: 'make it high priority' }] },
        ],
      }),
      userId: LOCAL_USER_ID,
      requestId: 'req-p5-turn2',
      envOverride: env,
      registryOverride: registry,
    });
    expect(await res2.text()).toContain('HIGH priority');

    // Confirm Turn 2 prompt contained persisted Turn 1 user text & tool output
    expect(observedPrompts[2]).toContain('add task call mom');
    expect(observedPrompts[2]).toContain('Call mom');

    // Confirm task in PostgreSQL is actually updated to HIGH priority
    const dbTasks = await getDb().select().from(tasks).where(eq(tasks.userId, LOCAL_USER_ID));
    expect(dbTasks.find((t) => t.title === 'Call mom')?.priority).toBe('HIGH');

    // Confirm GET /api/conversations/:id restores full Conv A conversation + tool parts + auto-title
    const detailResA = await getConversationRoute(
      new Request(`http://localhost:3000/api/conversations/${convA.id}`),
      { params: Promise.resolve({ id: convA.id }) },
    );
    const detailA = await detailResA.json();
    expect(detailA.conversation.title).toBe('add task call mom');
    expect(detailA.messages).toHaveLength(4);
    expect(JSON.stringify(detailA.messages[1].parts)).toContain('tool-createTask');

    // Conversation B stays completely isolated (no knowledge of Conv A)
    const promptIndexBeforeB = observedPrompts.length;
    const resB = await runChat({
      input: chatRequestSchema.parse({
        conversationId: convB.id,
        messages: [
          { id: 'ub1', role: 'user', parts: [{ type: 'text', text: 'What did we talk about?' }] },
        ],
      }),
      userId: LOCAL_USER_ID,
      requestId: 'req-p5-convB',
      envOverride: env,
      registryOverride: registry,
    });
    expect(await resB.text()).toContain('Separate chat reply.');
    expect(observedPrompts[promptIndexBeforeB]).not.toContain('call mom');
    expect(observedPrompts[promptIndexBeforeB]).not.toContain('Call mom');

    // Enforce MAX_HISTORY_MESSAGES = 3 on Conv A Turn 3 (DB has 4 prior messages; model only receives last 2 prior + 1 new = 3)
    const promptIndexBeforeTurn3 = observedPrompts.length;
    const res3 = await runChat({
      input: chatRequestSchema.parse({
        conversationId: convA.id,
        messages: [{ id: 'u3', role: 'user', parts: [{ type: 'text', text: 'Turn 3 message' }] }],
      }),
      userId: LOCAL_USER_ID,
      requestId: 'req-p5-turn3',
      envOverride: env,
      registryOverride: registry,
    });
    await res3.text();
    // Earliest turn 1 text "add task call mom" is trimmed out when MAX_HISTORY_MESSAGES=3 with 5 total messages
    expect(observedPrompts[promptIndexBeforeTurn3]).not.toContain('add task call mom');
    expect(observedPrompts[promptIndexBeforeTurn3]).toContain('make it high priority');
    expect(observedPrompts[promptIndexBeforeTurn3]).toContain('Turn 3 message');
  });
});
