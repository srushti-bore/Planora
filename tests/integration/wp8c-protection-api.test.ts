import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { POST as loginRoute } from '@/app/api/auth/login/route';
import { POST as chatPostRoute } from '@/app/api/chat/route';
import { GET as listTasksRoute, POST as createTaskRoute } from '@/app/api/tasks/route';
import * as currentUser from '@/lib/current-user';
import { resetRateLimiterForTesting } from '@/lib/rate-limit';
import { usageService } from '@/services/usage.service';
import { BudgetExceededError } from '@/lib/errors';

describe('WP-8C API Rate Limiting & Origin/Host Protection Integration', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    resetRateLimiterForTesting();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    resetRateLimiterForTesting();
  });

  it('rate-limits /api/chat after 20 requests per user while keeping Classic /api/tasks unaffected', async () => {
    vi.spyOn(currentUser, 'requireCurrentUserId').mockResolvedValue('wp8c-rate-user');
    vi.spyOn(usageService, 'reserveBudgetForChat').mockRejectedValue(
      new BudgetExceededError(undefined, { budgetInr: 25, spentInr: 25, remainingInr: 0 }),
    );

    for (let i = 0; i < 20; i += 1) {
      const res = await chatPostRoute(
        new Request('http://localhost:3000/api/chat', {
          method: 'POST',
          headers: { 'content-type': 'application/json', host: 'localhost:3000' },
          body: JSON.stringify({
            messages: [{ id: `m-${i}`, role: 'user', parts: [{ type: 'text', text: 'hi' }] }],
          }),
        }),
      );
      expect(res.status).toBe(429);
      const body = (await res.json()) as { error: { code: string } };
      expect(body.error.code).toBe('BUDGET_EXCEEDED');
    }

    // 21st request hits RATE_LIMITED before budget/provider execution
    const limited = await chatPostRoute(
      new Request('http://localhost:3000/api/chat', {
        method: 'POST',
        headers: { 'content-type': 'application/json', host: 'localhost:3000' },
        body: JSON.stringify({
          messages: [{ id: 'm-21', role: 'user', parts: [{ type: 'text', text: 'hi' }] }],
        }),
      }),
    );
    expect(limited.status).toBe(429);
    expect(((await limited.json()) as { error: { code: string } }).error.code).toBe('RATE_LIMITED');

    // Classic To-Do GET /api/tasks remains unaffected
    const tasksRes = await listTasksRoute(
      new Request('http://localhost:3000/api/tasks', {
        headers: { host: 'localhost:3000' },
      }),
    );
    expect(tasksRes.status).toBe(200);
  });

  it('rate-limits /api/auth/login bursts and rejects cross-origin POSTs with 403 FORBIDDEN', async () => {
    // Cross-origin POST rejected with 403 FORBIDDEN
    const crossOriginRes = await createTaskRoute(
      new Request('http://localhost:3000/api/tasks', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          host: 'localhost:3000',
          origin: 'https://evil.example',
        },
        body: JSON.stringify({ title: 'Blocked' }),
      }),
    );
    expect(crossOriginRes.status).toBe(403);
    expect(((await crossOriginRes.json()) as { error: { code: string } }).error.code).toBe(
      'FORBIDDEN',
    );

    // Auth login rate limiting after 15 requests from same IP
    for (let i = 0; i < 15; i += 1) {
      const res = await loginRoute(
        new Request('http://localhost:3000/api/auth/login', {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            host: 'localhost:3000',
            origin: 'http://localhost:3000',
            'x-forwarded-for': '198.51.100.42',
          },
          body: JSON.stringify({ email: 'nobody@example.com', password: 'WrongPassword123' }),
        }),
      );
      expect(res.status).toBe(401);
    }

    const blockedLogin = await loginRoute(
      new Request('http://localhost:3000/api/auth/login', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          host: 'localhost:3000',
          origin: 'http://localhost:3000',
          'x-forwarded-for': '198.51.100.42',
        },
        body: JSON.stringify({ email: 'nobody@example.com', password: 'WrongPassword123' }),
      }),
    );
    expect(blockedLogin.status).toBe(429);
    expect(((await blockedLogin.json()) as { error: { code: string } }).error.code).toBe(
      'RATE_LIMITED',
    );
  });
});
