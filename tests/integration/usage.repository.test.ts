import { eq } from 'drizzle-orm';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { closeDb, getDb } from '@/db/client';
import { usageRecords } from '@/db/schema';
import { usageRepository } from '@/repositories/usage.repository';

const TEST_USER_A = 'wp2d-test-user-a';
const TEST_USER_B = 'wp2d-test-user-b';

describe('WP-2D AI Usage Repository integration (planora_test)', () => {
  beforeEach(async () => {
    const db = getDb();
    await db.delete(usageRecords).where(eq(usageRecords.userId, TEST_USER_A));
    await db.delete(usageRecords).where(eq(usageRecords.userId, TEST_USER_B));
  });

  afterAll(async () => {
    const db = getDb();
    await db.delete(usageRecords).where(eq(usageRecords.userId, TEST_USER_A));
    await db.delete(usageRecords).where(eq(usageRecords.userId, TEST_USER_B));
    await closeDb();
  });

  it('creates IN_PROGRESS reservation, finalizes record, lists finalized only, and deletes safely', async () => {
    const createdAt = new Date('2026-12-18T08:00:00.000Z');
    const reservation = await usageRepository.createReservation({
      userId: TEST_USER_A,
      requestId: 'req-wp2d-1',
      modelId: 'gemini-free-fast',
      modelRole: 'FAST',
      estimatedCostInr: '1.500000',
      createdAt,
    });

    expect(reservation.status).toBe('IN_PROGRESS');
    expect(reservation.estimatedCostInr).toBe('1.500000');

    // IN_PROGRESS is hidden from history and cannot be deleted as finalized
    expect(await usageRepository.listFinalizedByUser(TEST_USER_A)).toHaveLength(0);
    expect(await usageRepository.deleteFinalizedById(TEST_USER_A, reservation.id)).toBe(false);

    const finalized = await usageRepository.finalizeRecord(TEST_USER_A, reservation.id, {
      status: 'COMPLETED',
      inputTokens: 120,
      outputTokens: 80,
      totalTokens: 200,
      usageSource: 'PROVIDER_REPORTED',
      estimatedCostInr: '0.250000',
      fallbackUsed: false,
    });

    expect(finalized?.status).toBe('COMPLETED');
    expect(finalized?.totalTokens).toBe(200);
    expect(finalized?.estimatedCostInr).toBe('0.250000');

    const listed = await usageRepository.listFinalizedByUser(TEST_USER_A);
    expect(listed).toHaveLength(1);
    expect(listed[0]?.id).toBe(reservation.id);

    expect(await usageRepository.deleteFinalizedById(TEST_USER_A, reservation.id)).toBe(true);
    expect(await usageRepository.getById(TEST_USER_A, reservation.id)).toBeNull();
  });

  it('enforces strict user_id isolation across get, finalize, list, delete, and deleteAll', async () => {
    const rowA = await usageRepository.createReservation({
      userId: TEST_USER_A,
      requestId: 'req-a-1',
      modelId: 'gemini-free-fast',
      modelRole: 'FAST',
      estimatedCostInr: '0.500000',
    });
    const rowB = await usageRepository.createReservation({
      userId: TEST_USER_B,
      requestId: 'req-b-1',
      modelId: 'gemini-free-adv',
      modelRole: 'ADVANCED',
      estimatedCostInr: '0.750000',
    });

    await usageRepository.finalizeRecord(TEST_USER_A, rowA.id, {
      status: 'COMPLETED',
      inputTokens: 10,
      outputTokens: 20,
      totalTokens: 30,
      usageSource: 'PROVIDER_REPORTED',
      estimatedCostInr: '0.500000',
      fallbackUsed: false,
    });
    await usageRepository.finalizeRecord(TEST_USER_B, rowB.id, {
      status: 'COMPLETED',
      inputTokens: 10,
      outputTokens: 20,
      totalTokens: 30,
      usageSource: 'PROVIDER_REPORTED',
      estimatedCostInr: '0.750000',
      fallbackUsed: false,
    });

    expect(await usageRepository.getById(TEST_USER_B, rowA.id)).toBeNull();
    expect(
      await usageRepository.finalizeRecord(TEST_USER_B, rowA.id, {
        status: 'FAILED',
        inputTokens: 0,
        outputTokens: 0,
        totalTokens: 0,
        usageSource: 'ESTIMATED_FALLBACK',
        estimatedCostInr: '0.000000',
        fallbackUsed: false,
      }),
    ).toBeNull();
    expect(await usageRepository.deleteFinalizedById(TEST_USER_B, rowA.id)).toBe(false);

    expect(await usageRepository.deleteAllFinalizedByUser(TEST_USER_A)).toBe(1);
    expect(await usageRepository.listFinalizedByUser(TEST_USER_A)).toHaveLength(0);
    expect(await usageRepository.listFinalizedByUser(TEST_USER_B)).toHaveLength(1);
  });

  it('aggregates monthly finalized and non-stale reservations and enforces non-negative DB constraints', async () => {
    const monthStart = new Date('2026-12-01T00:00:00.000Z');
    const monthEnd = new Date('2027-01-01T00:00:00.000Z');
    const staleCutoff = new Date('2026-12-18T09:55:00.000Z');

    const prevMonth = await usageRepository.createReservation({
      userId: TEST_USER_A,
      requestId: 'req-prev',
      modelId: 'gemini-free-fast',
      modelRole: 'FAST',
      estimatedCostInr: '9.000000',
      createdAt: new Date('2026-11-30T23:59:59.000Z'),
    });
    await usageRepository.finalizeRecord(TEST_USER_A, prevMonth.id, {
      status: 'COMPLETED',
      inputTokens: 100,
      outputTokens: 100,
      totalTokens: 200,
      usageSource: 'PROVIDER_REPORTED',
      estimatedCostInr: '9.000000',
      fallbackUsed: false,
    });

    const staleInProgress = await usageRepository.createReservation({
      userId: TEST_USER_A,
      requestId: 'req-stale',
      modelId: 'gemini-free-fast',
      modelRole: 'FAST',
      estimatedCostInr: '3.000000',
      createdAt: new Date('2026-12-18T09:50:00.000Z'),
    });
    expect(staleInProgress.status).toBe('IN_PROGRESS');

    await usageRepository.createReservation({
      userId: TEST_USER_A,
      requestId: 'req-active',
      modelId: 'gemini-free-fast',
      modelRole: 'FAST',
      estimatedCostInr: '2.500000',
      createdAt: new Date('2026-12-18T09:58:00.000Z'),
    });

    const completed = await usageRepository.createReservation({
      userId: TEST_USER_A,
      requestId: 'req-done',
      modelId: 'gemini-free-adv',
      modelRole: 'ADVANCED',
      estimatedCostInr: '1.250000',
      createdAt: new Date('2026-12-18T09:59:00.000Z'),
    });
    await usageRepository.finalizeRecord(TEST_USER_A, completed.id, {
      status: 'COMPLETED',
      inputTokens: 50,
      outputTokens: 50,
      totalTokens: 100,
      usageSource: 'PROVIDER_REPORTED',
      estimatedCostInr: '1.250000',
      fallbackUsed: true,
    });

    const totals = await usageRepository.getMonthlyUsageTotals(
      TEST_USER_A,
      monthStart,
      monthEnd,
      staleCutoff,
    );
    expect(totals).toEqual({
      finalizedInr: 1.25,
      activeReservedInr: 2.5,
      totalCommittedInr: 3.75,
    });

    // DB check constraint rejects negative estimated_cost_inr
    const db = getDb();
    await expect(
      db.insert(usageRecords).values({
        userId: TEST_USER_A,
        requestId: 'req-neg',
        modelId: 'gemini-free-fast',
        modelRole: 'FAST',
        estimatedCostInr: '-0.100000',
      }),
    ).rejects.toThrow();
  });

  it('serializes concurrent budget lock transactions cleanly and queries within < 300ms', async () => {
    const monthStart = new Date('2026-12-01T00:00:00.000Z');
    const monthEnd = new Date('2027-01-01T00:00:00.000Z');
    const staleCutoff = new Date(Date.now() - 5 * 60 * 1000);

    const results = await Promise.all(
      Array.from({ length: 10 }, (_, idx) =>
        usageRepository.withMonthlyBudgetLock(TEST_USER_A, '2026-12', async (tx) => {
          const totals = await usageRepository.getMonthlyUsageTotals(
            TEST_USER_A,
            monthStart,
            monthEnd,
            staleCutoff,
            tx,
          );
          if (totals.totalCommittedInr + 5 > 25) {
            return null;
          }
          return usageRepository.createReservation(
            {
              userId: TEST_USER_A,
              requestId: `req-conc-${idx}`,
              modelId: 'gemini-free-fast',
              modelRole: 'FAST',
              estimatedCostInr: '5.000000',
            },
            tx,
          );
        }),
      ),
    );

    const granted = results.filter((r) => r !== null);
    expect(granted).toHaveLength(5);

    const finalTotals = await usageRepository.getMonthlyUsageTotals(
      TEST_USER_A,
      monthStart,
      monthEnd,
      staleCutoff,
    );
    expect(finalTotals.totalCommittedInr).toBe(25);

    const start = performance.now();
    await usageRepository.listFinalizedByUser(TEST_USER_A, 100);
    const elapsedMs = performance.now() - start;
    expect(elapsedMs).toBeLessThan(300);
  });
});
