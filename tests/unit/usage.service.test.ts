import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ZodError } from 'zod';
import { getZonedMonthBounds } from '@/lib/dates';
import { resetEnvCache } from '@/lib/env';
import { BudgetExceededError, NotFoundError, mapErrorToHttp } from '@/lib/errors';
import { usageRepository } from '@/repositories/usage.repository';
import {
  USAGE_BUDGET_DISCLAIMER,
  calculateEstimatedCostInr,
  computeBudgetSummary,
  estimateTokensFromText,
  usageService,
} from '@/services/usage.service';

const ORIGINAL_ENV = { ...process.env };

describe('WP-2E Cost & Budget Management unit tests (D-016–D-025, D-044, D-054, D-056)', () => {
  beforeEach(() => {
    process.env = {
      ...ORIGINAL_ENV,
      DATABASE_URL: 'postgresql://user:pass@localhost:5432/planora_dev',
      APP_TIMEZONE: 'Asia/Kolkata',
      AI_MONTHLY_BUDGET_INR: '25',
      AI_BUDGET_WARN_PCT: '80',
      AI_USD_TO_INR_RATE: '85',
    };
    resetEnvCache();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    process.env = { ...ORIGINAL_ENV };
    resetEnvCache();
  });

  it('enforces exact 79.9%, 80%, 100%, and >100% ₹25 budget thresholds', () => {
    const resetsAt = new Date('2027-01-01T00:00:00.000Z');

    const okAt799 = computeBudgetSummary({
      timeZone: 'Asia/Kolkata',
      monthKey: '2026-12',
      resetsAt,
      spentInr: 19.975,
      budgetInr: 25,
      warnPct: 80,
    });
    expect(okAt799.percentUsed).toBe(79.9);
    expect(okAt799.status).toBe('OK');
    expect(okAt799.remainingInr).toBe(5.025);
    expect(okAt799.disclaimer).toBe(USAGE_BUDGET_DISCLAIMER);

    const warnAt80 = computeBudgetSummary({
      timeZone: 'Asia/Kolkata',
      monthKey: '2026-12',
      resetsAt,
      spentInr: 20,
      budgetInr: 25,
      warnPct: 80,
    });
    expect(warnAt80.percentUsed).toBe(80);
    expect(warnAt80.status).toBe('WARNING');
    expect(warnAt80.remainingInr).toBe(5);

    const blockedAt100 = computeBudgetSummary({
      timeZone: 'Asia/Kolkata',
      monthKey: '2026-12',
      resetsAt,
      spentInr: 25,
      budgetInr: 25,
      warnPct: 80,
    });
    expect(blockedAt100.percentUsed).toBe(100);
    expect(blockedAt100.status).toBe('BLOCKED');
    expect(blockedAt100.remainingInr).toBe(0);

    const aboveBudget = computeBudgetSummary({
      timeZone: 'Asia/Kolkata',
      monthKey: '2026-12',
      resetsAt,
      spentInr: 27.5,
      budgetInr: 25,
      warnPct: 80,
    });
    expect(aboveBudget.status).toBe('BLOCKED');
    expect(aboveBudget.remainingInr).toBe(0);
  });

  it('computes timezone-aware month rollover and DST-safe month bounds', () => {
    // 2026-12-31T18:29:59Z is 2026-12-31 23:59:59 IST (still Dec 2026)
    const istBeforeMidnight = getZonedMonthBounds(
      new Date('2026-12-31T18:29:59.000Z'),
      'Asia/Kolkata',
    );
    expect(istBeforeMidnight.monthKey).toBe('2026-12');
    expect(istBeforeMidnight.startOfMonthUtc.toISOString()).toBe('2026-11-30T18:30:00.000Z');
    expect(istBeforeMidnight.startOfNextMonthUtc.toISOString()).toBe('2026-12-31T18:30:00.000Z');

    // 2026-12-31T18:30:00Z is 2027-01-01 00:00:00 IST (rolled over to Jan 2027)
    const istAtMidnight = getZonedMonthBounds(new Date('2026-12-31T18:30:00.000Z'), 'Asia/Kolkata');
    expect(istAtMidnight.monthKey).toBe('2027-01');
    expect(istAtMidnight.startOfMonthUtc.toISOString()).toBe('2026-12-31T18:30:00.000Z');
    expect(istAtMidnight.startOfNextMonthUtc.toISOString()).toBe('2027-01-31T18:30:00.000Z');

    // DST-aware zone (America/New_York: Nov 1 starts in EDT UTC-4, Dec 1 starts in EST UTC-5)
    const nyNovBounds = getZonedMonthBounds(
      new Date('2026-11-15T12:00:00.000Z'),
      'America/New_York',
    );
    expect(nyNovBounds.monthKey).toBe('2026-11');
    expect(nyNovBounds.startOfMonthUtc.toISOString()).toBe('2026-11-01T04:00:00.000Z');
    expect(nyNovBounds.startOfNextMonthUtc.toISOString()).toBe('2026-12-01T05:00:00.000Z');
  });

  it('estimates non-zero INR costs for Free-Tier models and handles zero tokens cleanly', () => {
    const cost = calculateEstimatedCostInr('gemini-3.8-flash', 1000, 500, 85);
    expect(cost.costInr).toBeGreaterThan(0);
    expect(cost.costInrString).toMatch(/^\d+\.\d{6}$/);

    const tiny = calculateEstimatedCostInr('gemini-2.5-flash-lite', 1, 1, 85);
    expect(tiny.costInr).toBeGreaterThanOrEqual(0.000001);

    const zero = calculateEstimatedCostInr('gemini-3.8-flash', 0, 0, 85);
    expect(zero).toEqual({ costInr: 0, costInrString: '0.000000' });

    expect(estimateTokensFromText('')).toBe(0);
    expect(estimateTokensFromText('hello world')).toBe(3);
  });

  it('blocks requests via BudgetExceededError (429) at 100% and handles failed/interrupted fallback estimation', async () => {
    vi.spyOn(usageRepository, 'withMonthlyBudgetLock').mockImplementation(
      async (_userId, _monthKey, fn) => {
        return fn({} as never);
      },
    );
    vi.spyOn(usageRepository, 'getMonthlyUsageTotals').mockResolvedValueOnce({
      finalizedInr: 25,
      activeReservedInr: 0,
      totalCommittedInr: 25,
    });

    await expect(
      usageService.reserveBudgetForChat({
        userId: 'local-user',
        requestId: 'req-1',
        modelId: 'gemini-3.8-flash',
        modelRole: 'FAST',
        promptText: 'Hello',
        maxOutputTokens: 1024,
      }),
    ).rejects.toThrow(BudgetExceededError);

    const mapped = mapErrorToHttp(new BudgetExceededError(undefined, { budgetInr: 25 }));
    expect(mapped.status).toBe(429);
    expect(mapped.body.error.code).toBe('BUDGET_EXCEEDED');

    // Aborted/interrupted stream without provider usage falls back to ESTIMATED_FALLBACK
    const finalizeSpy = vi.spyOn(usageRepository, 'finalizeRecord').mockResolvedValueOnce({
      id: '11111111-1111-4111-8111-111111111111',
      userId: 'local-user',
      requestId: 'req-2',
      modelId: 'gemini-3.8-flash',
      modelRole: 'FAST',
      status: 'ABORTED',
      inputTokens: 5,
      outputTokens: 3,
      totalTokens: 8,
      usageSource: 'ESTIMATED_FALLBACK',
      estimatedCostInr: '0.002550',
      fallbackUsed: false,
      createdAt: new Date('2026-12-18T10:00:00.000Z'),
      updatedAt: new Date('2026-12-18T10:00:01.000Z'),
    });
    vi.spyOn(usageRepository, 'getMonthlyUsageTotals').mockResolvedValueOnce({
      finalizedInr: 20.00255,
      activeReservedInr: 0,
      totalCommittedInr: 20.00255,
    });

    const finalized = await usageService.finalizeUsageReservation({
      userId: 'local-user',
      reservationId: '11111111-1111-4111-8111-111111111111',
      modelId: 'gemini-3.8-flash',
      modelRole: 'FAST',
      status: 'ABORTED',
      fallbackUsed: false,
      reportedUsage: undefined,
      fallbackInputText: 'Plan my day please',
      fallbackOutputText: 'Partial text',
    });

    expect(finalizeSpy).toHaveBeenCalledWith(
      'local-user',
      '11111111-1111-4111-8111-111111111111',
      expect.objectContaining({
        status: 'ABORTED',
        usageSource: 'ESTIMATED_FALLBACK',
      }),
    );
    expect(finalized.record.usageSource).toBe('ESTIMATED_FALLBACK');
    expect(finalized.summary.status).toBe('WARNING');
  });

  it('requires { confirm: true } for deleteAll and throws NotFoundError for missing single delete', async () => {
    await expect(usageService.deleteAllUsageRecords('local-user', {})).rejects.toThrow(ZodError);
    await expect(
      usageService.deleteAllUsageRecords('local-user', { confirm: false }),
    ).rejects.toThrow(ZodError);

    vi.spyOn(usageRepository, 'deleteAllFinalizedByUser').mockResolvedValueOnce(4);
    await expect(
      usageService.deleteAllUsageRecords('local-user', { confirm: true }),
    ).resolves.toEqual({ deletedCount: 4 });

    vi.spyOn(usageRepository, 'deleteFinalizedById').mockResolvedValueOnce(false);
    await expect(
      usageService.deleteUsageRecord('local-user', '22222222-2222-4222-8222-222222222222'),
    ).rejects.toThrow(NotFoundError);
  });
});
