import { eq } from 'drizzle-orm';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { GET as getTasksRoute, POST as createTaskRoute } from '@/app/api/tasks/route';
import { DELETE as deleteAllUsageRoute, GET as getUsageRoute } from '@/app/api/usage/route';
import { DELETE as deleteUsageByIdRoute } from '@/app/api/usage/[id]/route';
import { closeDb, getDb } from '@/db/client';
import { tasks, usageRecords } from '@/db/schema';
import * as currentUser from '@/lib/current-user';
import { LOCAL_USER_ID } from '@/lib/current-user';
import { BudgetExceededError } from '@/lib/errors';
import { usageRepository } from '@/repositories/usage.repository';
import { usageService } from '@/services/usage.service';

describe('WP-2E Cost, Budget & Usage REST API integration (planora_test)', () => {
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

  it('prevents concurrent overspend past ₹25 and leaves Classic Mode tasks operational when blocked', async () => {
    // Seed ₹24.50 finalized spend in current month
    const seed = await usageRepository.createReservation({
      userId: LOCAL_USER_ID,
      requestId: 'req-seed-2450',
      modelId: 'gemini-3.8-flash',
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

    // Launch 8 concurrent reservations; max 1 can reserve the remaining ₹0.50 (or until committed reaches 25)
    const outcomes = await Promise.allSettled(
      Array.from({ length: 8 }, (_, idx) =>
        usageService.reserveBudgetForChat({
          userId: LOCAL_USER_ID,
          requestId: `req-race-${idx}`,
          modelId: 'gemini-3.8-flash',
          modelRole: 'FAST',
          promptText: 'A'.repeat(20000),
          maxOutputTokens: 102400,
        }),
      ),
    );

    const fulfilled = outcomes.filter((o) => o.status === 'fulfilled');
    const rejected = outcomes.filter((o) => o.status === 'rejected');
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(7);
    for (const r of rejected) {
      expect(r.reason).toBeInstanceOf(BudgetExceededError);
    }

    // Verify GET /api/usage reports BLOCKED at ₹25
    const usageRes = await getUsageRoute(new Request('http://localhost:3000/api/usage'));
    expect(usageRes.status).toBe(200);
    const usageJson = await usageRes.json();
    expect(usageJson.summary.status).toBe('BLOCKED');
    expect(usageJson.summary.spentInr).toBe(25);
    expect(usageJson.summary.remainingInr).toBe(0);

    // Classic Mode task creation and listing continue working normally when AI budget is blocked (D-020)
    const createRes = await createTaskRoute(
      new Request('http://localhost:3000/api/tasks', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ title: 'Classic task works during AI budget block' }),
      }),
    );
    expect(createRes.status).toBe(201);

    const listRes = await getTasksRoute(new Request('http://localhost:3000/api/tasks'));
    expect(listRes.status).toBe(200);
    const listJson = await listRes.json();
    expect(listJson.tasks).toHaveLength(1);
  });

  it('supports GET /api/usage, DELETE /api/usage/:id, and confirmed DELETE /api/usage', async () => {
    const first = await usageRepository.createReservation({
      userId: LOCAL_USER_ID,
      requestId: 'req-del-1',
      modelId: 'gemini-3.8-flash',
      modelRole: 'FAST',
      estimatedCostInr: '1.000000',
    });
    await usageRepository.finalizeRecord(LOCAL_USER_ID, first.id, {
      status: 'COMPLETED',
      inputTokens: 100,
      outputTokens: 50,
      totalTokens: 150,
      usageSource: 'PROVIDER_REPORTED',
      estimatedCostInr: '1.000000',
      fallbackUsed: false,
    });

    const second = await usageRepository.createReservation({
      userId: LOCAL_USER_ID,
      requestId: 'req-del-2',
      modelId: 'gemini-3.5-flash-lite',
      modelRole: 'FAST',
      estimatedCostInr: '0.500000',
    });
    await usageRepository.finalizeRecord(LOCAL_USER_ID, second.id, {
      status: 'COMPLETED',
      inputTokens: 80,
      outputTokens: 40,
      totalTokens: 120,
      usageSource: 'PROVIDER_REPORTED',
      estimatedCostInr: '0.500000',
      fallbackUsed: false,
    });

    const delBadUuid = await deleteUsageByIdRoute(
      new Request('http://localhost:3000/api/usage/not-a-uuid', { method: 'DELETE' }),
      { params: Promise.resolve({ id: 'not-a-uuid' }) },
    );
    expect(delBadUuid.status).toBe(400);

    const delOne = await deleteUsageByIdRoute(
      new Request(`http://localhost:3000/api/usage/${first.id}`, { method: 'DELETE' }),
      { params: Promise.resolve({ id: first.id }) },
    );
    expect(delOne.status).toBe(204);

    // Deleting again returns 404
    const delMissing = await deleteUsageByIdRoute(
      new Request(`http://localhost:3000/api/usage/${first.id}`, { method: 'DELETE' }),
      { params: Promise.resolve({ id: first.id }) },
    );
    expect(delMissing.status).toBe(404);

    // DELETE /api/usage without { confirm: true } fails with 400
    const delAllUnconfirmed = await deleteAllUsageRoute(
      new Request('http://localhost:3000/api/usage', {
        method: 'DELETE',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ confirm: false }),
      }),
    );
    expect(delAllUnconfirmed.status).toBe(400);

    const delAllConfirmed = await deleteAllUsageRoute(
      new Request('http://localhost:3000/api/usage', {
        method: 'DELETE',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ confirm: true }),
      }),
    );
    expect(delAllConfirmed.status).toBe(200);
    expect(await delAllConfirmed.json()).toEqual({ deletedCount: 1 });

    const afterGet = await getUsageRoute(new Request('http://localhost:3000/api/usage'));
    const afterJson = await afterGet.json();
    expect(afterJson.records).toHaveLength(0);
    expect(afterJson.summary.spentInr).toBe(0);
  });
});
