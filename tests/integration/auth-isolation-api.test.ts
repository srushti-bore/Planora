import { eq, inArray } from 'drizzle-orm';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { POST as loginRoute } from '@/app/api/auth/login/route';
import { POST as logoutAllRoute } from '@/app/api/auth/logout-all/route';
import { POST as logoutRoute } from '@/app/api/auth/logout/route';
import { GET as meRoute } from '@/app/api/auth/me/route';
import { POST as registerRoute } from '@/app/api/auth/register/route';
import { POST as chatPostRoute } from '@/app/api/chat/route';
import { POST as cancelConfirmationRoute } from '@/app/api/confirmations/[id]/cancel/route';
import { POST as confirmConfirmationRoute } from '@/app/api/confirmations/[id]/confirm/route';
import { GET as listConfirmationsRoute } from '@/app/api/confirmations/route';
import {
  DELETE as deleteConversationRoute,
  GET as getConversationRoute,
  PATCH as patchConversationRoute,
} from '@/app/api/conversations/[id]/route';
import {
  GET as listConversationsRoute,
  POST as createConversationRoute,
} from '@/app/api/conversations/route';
import {
  DELETE as deleteTaskRoute,
  GET as getTaskRoute,
  PATCH as patchTaskRoute,
} from '@/app/api/tasks/[id]/route';
import { GET as listTasksRoute, POST as createTaskRoute } from '@/app/api/tasks/route';
import { GET as listTracesRoute } from '@/app/api/traces/route';
import { GET as getUsageRoute } from '@/app/api/usage/route';
import { closeDb, getDb } from '@/db/client';
import { conversations, pendingActions, sessions, tasks, users } from '@/db/schema';
import { hashSessionToken } from '@/lib/auth-crypto';
import { confirmationRepository } from '@/repositories/confirmation.repository';
import { SESSION_COOKIE_NAME } from '@/validation/auth.schema';

let activeCookieToken: string | undefined;

vi.mock('next/headers', () => ({
  cookies: async () => ({
    get: (name: string) =>
      name === SESSION_COOKIE_NAME && activeCookieToken
        ? { name, value: activeCookieToken }
        : undefined,
  }),
}));

const TEST_EMAILS = ['wp8b-user-a@example.com', 'wp8b-user-b@example.com'];

async function cleanupAuthTestUsers() {
  const db = getDb();
  const existing = await db
    .select({ id: users.id })
    .from(users)
    .where(inArray(users.email, TEST_EMAILS));
  const ids = existing.map((u) => u.id);
  if (ids.length > 0) {
    await db.delete(pendingActions).where(inArray(pendingActions.userId, ids));
    await db.delete(conversations).where(inArray(conversations.userId, ids));
    await db.delete(tasks).where(inArray(tasks.userId, ids));
    await db.delete(users).where(inArray(users.id, ids));
  }
}

function extractSessionCookie(res: Response): string {
  const setCookie = res.headers.get('set-cookie') ?? '';
  const match = setCookie.match(new RegExp(`${SESSION_COOKIE_NAME}=([^;]+)`));
  if (!match?.[1]) {
    throw new Error(`Missing ${SESSION_COOKIE_NAME} in Set-Cookie: ${setCookie}`);
  }
  expect(setCookie.toLowerCase()).toContain('httponly');
  expect(setCookie.toLowerCase()).toContain('samesite=lax');
  expect(setCookie.toLowerCase()).toContain('path=/');
  return match[1];
}

describe('WP-8B Real Authentication & Two-User Isolation Integration (planora_test)', () => {
  beforeEach(async () => {
    activeCookieToken = undefined;
    await cleanupAuthTestUsers();
  });

  afterAll(async () => {
    activeCookieToken = undefined;
    await cleanupAuthTestUsers();
    await closeDb();
  });

  it('enforces 401 UNAUTHORIZED across protected endpoints and isolates User A vs User B across tasks, conversations, and pending_actions', async () => {
    // Scenario 5: Unauthenticated requests to protected endpoints return 401 UNAUTHORIZED
    activeCookieToken = undefined;
    const unauthChecks = await Promise.all([
      meRoute(new Request('http://localhost:3000/api/auth/me')),
      listTasksRoute(new Request('http://localhost:3000/api/tasks')),
      createTaskRoute(
        new Request('http://localhost:3000/api/tasks', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ title: 'Should fail' }),
        }),
      ),
      listConversationsRoute(new Request('http://localhost:3000/api/conversations')),
      listConfirmationsRoute(new Request('http://localhost:3000/api/confirmations')),
      listTracesRoute(new Request('http://localhost:3000/api/traces')),
      getUsageRoute(new Request('http://localhost:3000/api/usage')),
      chatPostRoute(
        new Request('http://localhost:3000/api/chat', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            messages: [{ id: '1', role: 'user', parts: [{ type: 'text', text: 'hi' }] }],
          }),
        }),
      ),
    ]);
    for (const res of unauthChecks) {
      expect(res.status).toBe(401);
      const body = (await res.json()) as { error: { code: string } };
      expect(body.error.code).toBe('UNAUTHORIZED');
    }

    // Register User A and User B
    const regA = await registerRoute(
      new Request('http://localhost:3000/api/auth/register', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          email: 'wp8b-user-a@example.com',
          name: 'User A',
          password: 'PasswordA123!',
        }),
      }),
    );
    expect(regA.status).toBe(201);
    const tokenA = extractSessionCookie(regA);
    const userA = ((await regA.json()) as { user: { id: string } }).user;

    // Duplicate email returns 409 CONFLICT
    const dupA = await registerRoute(
      new Request('http://localhost:3000/api/auth/register', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          email: 'WP8B-USER-A@example.com',
          name: 'Dup A',
          password: 'PasswordA123!',
        }),
      }),
    );
    expect(dupA.status).toBe(409);

    // Verify raw token is NOT stored in sessions table (only SHA-256 hash)
    const db = getDb();
    const storedSessions = await db.select().from(sessions).where(eq(sessions.userId, userA.id));
    expect(storedSessions).toHaveLength(1);
    expect(storedSessions[0]?.tokenHash).toBe(hashSessionToken(tokenA));
    expect(storedSessions[0]?.tokenHash).not.toBe(tokenA);

    const regB = await registerRoute(
      new Request('http://localhost:3000/api/auth/register', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          email: 'wp8b-user-b@example.com',
          name: 'User B',
          password: 'PasswordB123!',
        }),
      }),
    );
    expect(regB.status).toBe(201);
    const tokenB = extractSessionCookie(regB);
    const userB = ((await regB.json()) as { user: { id: string } }).user;

    // User B creates a task, conversation, and pending delete action
    activeCookieToken = tokenB;
    const meB = await meRoute(new Request('http://localhost:3000/api/auth/me'));
    expect(meB.status).toBe(200);
    expect(((await meB.json()) as { user: { id: string } }).user.id).toBe(userB.id);

    const taskBRes = await createTaskRoute(
      new Request('http://localhost:3000/api/tasks', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ title: 'User B secret task' }),
      }),
    );
    expect(taskBRes.status).toBe(201);
    const taskB = ((await taskBRes.json()) as { task: { id: string } }).task;

    const convBRes = await createConversationRoute(
      new Request('http://localhost:3000/api/conversations', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ title: 'User B private chat' }),
      }),
    );
    expect(convBRes.status).toBe(201);
    const convB = ((await convBRes.json()) as { conversation: { id: string } }).conversation;

    const pendingB = await confirmationRepository.create({
      userId: userB.id,
      conversationId: convB.id,
      actionType: 'DELETE_TASK',
      payload: { taskId: taskB.id, title: 'User B secret task' },
      createdAt: new Date(),
      expiresAt: new Date(Date.now() + 600_000),
    });

    // Switch to User A and verify all 4 cross-user isolation scenarios return 404 (not 403/200)
    activeCookieToken = tokenA;

    // Scenario 1: User A cannot read User B's tasks
    const listARes = await listTasksRoute(new Request('http://localhost:3000/api/tasks'));
    expect(listARes.status).toBe(200);
    expect(((await listARes.json()) as { tasks: unknown[] }).tasks).toHaveLength(0);

    const getTaskBAsA = await getTaskRoute(
      new Request(`http://localhost:3000/api/tasks/${taskB.id}`),
      { params: Promise.resolve({ id: taskB.id }) },
    );
    expect(getTaskBAsA.status).toBe(404);

    // Scenario 2: User A cannot modify or delete User B's tasks
    const patchTaskBAsA = await patchTaskRoute(
      new Request(`http://localhost:3000/api/tasks/${taskB.id}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ title: 'Hijacked' }),
      }),
      { params: Promise.resolve({ id: taskB.id }) },
    );
    expect(patchTaskBAsA.status).toBe(404);

    const deleteTaskBAsA = await deleteTaskRoute(
      new Request(`http://localhost:3000/api/tasks/${taskB.id}`, { method: 'DELETE' }),
      { params: Promise.resolve({ id: taskB.id }) },
    );
    expect(deleteTaskBAsA.status).toBe(404);

    // Scenario 3: User A cannot access User B's conversations or messages
    const listConvARes = await listConversationsRoute(
      new Request('http://localhost:3000/api/conversations'),
    );
    expect(listConvARes.status).toBe(200);
    expect(
      ((await listConvARes.json()) as { conversations: unknown[] }).conversations,
    ).toHaveLength(0);

    const getConvBAsA = await getConversationRoute(
      new Request(`http://localhost:3000/api/conversations/${convB.id}`),
      { params: Promise.resolve({ id: convB.id }) },
    );
    expect(getConvBAsA.status).toBe(404);

    const patchConvBAsA = await patchConversationRoute(
      new Request(`http://localhost:3000/api/conversations/${convB.id}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ title: 'Hijacked chat' }),
      }),
      { params: Promise.resolve({ id: convB.id }) },
    );
    expect(patchConvBAsA.status).toBe(404);

    const delConvBAsA = await deleteConversationRoute(
      new Request(`http://localhost:3000/api/conversations/${convB.id}`, { method: 'DELETE' }),
      { params: Promise.resolve({ id: convB.id }) },
    );
    expect(delConvBAsA.status).toBe(404);

    // Scenario 4: User A cannot confirm or cancel User B's pending actions
    const listConfARes = await listConfirmationsRoute(
      new Request('http://localhost:3000/api/confirmations'),
    );
    expect(listConfARes.status).toBe(200);
    expect(((await listConfARes.json()) as { actions: unknown[] }).actions).toHaveLength(0);

    const confirmBAsA = await confirmConfirmationRoute(
      new Request(`http://localhost:3000/api/confirmations/${pendingB.id}/confirm`, {
        method: 'POST',
      }),
      { params: Promise.resolve({ id: pendingB.id }) },
    );
    expect(confirmBAsA.status).toBe(404);

    const cancelBAsA = await cancelConfirmationRoute(
      new Request(`http://localhost:3000/api/confirmations/${pendingB.id}/cancel`, {
        method: 'POST',
      }),
      { params: Promise.resolve({ id: pendingB.id }) },
    );
    expect(cancelBAsA.status).toBe(404);

    // Verify User B's data is completely intact
    activeCookieToken = tokenB;
    const taskBStillThere = await getTaskRoute(
      new Request(`http://localhost:3000/api/tasks/${taskB.id}`),
      { params: Promise.resolve({ id: taskB.id }) },
    );
    expect(taskBStillThere.status).toBe(200);
    expect(((await taskBStillThere.json()) as { task: { title: string } }).task.title).toBe(
      'User B secret task',
    );
  });

  it('supports login, invalid credentials 401, logout revocation, expired session 401, and logout-all isolation', async () => {
    const regA = await registerRoute(
      new Request('http://localhost:3000/api/auth/register', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          email: 'wp8b-user-a@example.com',
          name: 'User A',
          password: 'PasswordA123!',
        }),
      }),
    );
    expect(regA.status).toBe(201);
    const tokenA1 = extractSessionCookie(regA);

    // Wrong password returns generic 401
    const badLogin = await loginRoute(
      new Request('http://localhost:3000/api/auth/login', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          email: 'wp8b-user-a@example.com',
          password: 'WrongPassword!',
        }),
      }),
    );
    expect(badLogin.status).toBe(401);

    // Valid login issues second session token
    const goodLogin = await loginRoute(
      new Request('http://localhost:3000/api/auth/login', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          email: 'wp8b-user-a@example.com',
          password: 'PasswordA123!',
        }),
      }),
    );
    expect(goodLogin.status).toBe(200);
    const tokenA2 = extractSessionCookie(goodLogin);

    // Logout revokes tokenA1 immediately
    activeCookieToken = tokenA1;
    const logoutRes = await logoutRoute(
      new Request('http://localhost:3000/api/auth/logout', { method: 'POST' }),
    );
    expect(logoutRes.status).toBe(200);
    expect(logoutRes.headers.get('set-cookie')).toContain('Max-Age=0');

    const afterLogoutMe = await meRoute(new Request('http://localhost:3000/api/auth/me'));
    expect(afterLogoutMe.status).toBe(401);

    // tokenA2 still works until logout-all
    activeCookieToken = tokenA2;
    const beforeLogoutAll = await meRoute(new Request('http://localhost:3000/api/auth/me'));
    expect(beforeLogoutAll.status).toBe(200);

    const logoutAllRes = await logoutAllRoute(
      new Request('http://localhost:3000/api/auth/logout-all', { method: 'POST' }),
    );
    expect(logoutAllRes.status).toBe(200);

    const afterLogoutAll = await meRoute(new Request('http://localhost:3000/api/auth/me'));
    expect(afterLogoutAll.status).toBe(401);

    // Expired session returns 401
    const regB = await registerRoute(
      new Request('http://localhost:3000/api/auth/register', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          email: 'wp8b-user-b@example.com',
          name: 'User B',
          password: 'PasswordB123!',
        }),
      }),
    );
    const tokenB = extractSessionCookie(regB);
    const db = getDb();
    await db
      .update(sessions)
      .set({ expiresAt: new Date(Date.now() - 60_000) })
      .where(eq(sessions.tokenHash, hashSessionToken(tokenB)));

    activeCookieToken = tokenB;
    const expiredMe = await meRoute(new Request('http://localhost:3000/api/auth/me'));
    expect(expiredMe.status).toBe(401);
  });
});
