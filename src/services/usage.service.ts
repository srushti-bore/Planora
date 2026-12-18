import type { UsageRecordRow } from '@/db/schema';
import { getZonedMonthBounds } from '@/lib/dates';
import { getEnv } from '@/lib/env';
import { BudgetExceededError, NotFoundError } from '@/lib/errors';
import {
  usageRepository,
  type FinalizedUsageStatus,
  type UsageModelRole,
  type UsageSourceType,
} from '@/repositories/usage.repository';
import {
  deleteAllUsageSchema,
  listUsageQuerySchema,
  type UsageBudgetStatus,
  type UsageHistoryResponseDto,
  type UsageRecordDto,
  type UsageSummaryDto,
} from '@/validation/usage.schema';

export interface ModelTokenPricing {
  inputUsdPer1M: number;
  outputUsdPer1M: number;
}

/**
 * Application-level reference pricing in USD per 1M tokens for INR cost estimation (D-044).
 * These are estimation constants for local ₹25 budget tracking, NOT official Google invoices.
 */
export const MODEL_PRICING_USD_PER_1M: Readonly<Record<string, ModelTokenPricing>> = {
  'gemini-4-hydrogen': { inputUsdPer1M: 0.5, outputUsdPer1M: 3.0 },
  'gemini-3.8-flash': { inputUsdPer1M: 1.5, outputUsdPer1M: 7.5 },
  'gemini-3.6-flash': { inputUsdPer1M: 1.5, outputUsdPer1M: 7.5 },
  'gemini-3-flash-preview': { inputUsdPer1M: 1.5, outputUsdPer1M: 7.5 },
  'gemini-3.1-flash-lite-preview': { inputUsdPer1M: 0.25, outputUsdPer1M: 1.5 },
  'gemini-3.5-flash-lite': { inputUsdPer1M: 0.25, outputUsdPer1M: 1.5 },
  'gemini-2.5-flash': { inputUsdPer1M: 0.3, outputUsdPer1M: 2.5 },
  'gemini-2.5-flash-lite': { inputUsdPer1M: 0.1, outputUsdPer1M: 0.4 },
};

export const DEFAULT_MODEL_PRICING_USD_PER_1M: ModelTokenPricing = {
  inputUsdPer1M: 0.3,
  outputUsdPer1M: 2.5,
};

export const STALE_RESERVATION_TTL_MS = 5 * 60 * 1000;

export const USAGE_BUDGET_DISCLAIMER =
  'Application-level estimated usage cost for budget control only; not an official Google billing statement.';

export function getModelPricingUsdPer1M(modelId: string): ModelTokenPricing {
  return MODEL_PRICING_USD_PER_1M[modelId.trim()] ?? DEFAULT_MODEL_PRICING_USD_PER_1M;
}

/**
 * Conservative character-based token estimate (~4 chars/token) used when provider usageMetadata is unavailable.
 */
export function estimateTokensFromText(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) {
    return 0;
  }
  return Math.max(1, Math.ceil(trimmed.length / 4));
}

/**
 * Computes estimated INR cost from token counts and reference USD->INR rate (never assumed ₹0 on Free Tier).
 */
export function calculateEstimatedCostInr(
  modelId: string,
  inputTokens: number,
  outputTokens: number,
  usdToInrRate: number,
): { costInr: number; costInrString: string } {
  const safeInput = Math.max(0, Math.floor(inputTokens));
  const safeOutput = Math.max(0, Math.floor(outputTokens));
  if (safeInput === 0 && safeOutput === 0) {
    return { costInr: 0, costInrString: '0.000000' };
  }

  const pricing = getModelPricingUsdPer1M(modelId);
  const usdCost =
    (safeInput / 1_000_000) * pricing.inputUsdPer1M +
    (safeOutput / 1_000_000) * pricing.outputUsdPer1M;
  const rawInr = usdCost * usdToInrRate;
  const rounded = Math.max(0.000001, Number(rawInr.toFixed(6)));
  return {
    costInr: rounded,
    costInrString: rounded.toFixed(6),
  };
}

export function computeBudgetSummary(params: {
  timeZone: string;
  monthKey: string;
  resetsAt: Date;
  spentInr: number;
  budgetInr: number;
  warnPct: number;
}): UsageSummaryDto {
  const spentInr = Number(Math.max(0, params.spentInr).toFixed(6));
  const budgetInr = params.budgetInr;
  const warningThresholdInr = Number(((budgetInr * params.warnPct) / 100).toFixed(6));
  const remainingInr = Number(Math.max(0, budgetInr - spentInr).toFixed(6));
  const percentUsed =
    budgetInr > 0 ? Number(Math.min(999.99, (spentInr / budgetInr) * 100).toFixed(2)) : 100;

  let status: UsageBudgetStatus = 'OK';
  if (spentInr >= budgetInr) {
    status = 'BLOCKED';
  } else if (spentInr >= warningThresholdInr) {
    status = 'WARNING';
  }

  return {
    timeZone: params.timeZone,
    monthKey: params.monthKey,
    resetsAt: params.resetsAt.toISOString(),
    budgetInr,
    warningThresholdInr,
    warningThresholdPct: params.warnPct,
    spentInr,
    remainingInr,
    percentUsed,
    status,
    disclaimer: USAGE_BUDGET_DISCLAIMER,
  };
}

function toUsageRecordDto(row: UsageRecordRow): UsageRecordDto {
  return {
    id: row.id,
    userId: row.userId,
    requestId: row.requestId,
    modelId: row.modelId,
    modelRole: row.modelRole,
    status: row.status,
    inputTokens: row.inputTokens,
    outputTokens: row.outputTokens,
    totalTokens: row.totalTokens,
    usageSource: row.usageSource,
    estimatedCostInr: row.estimatedCostInr,
    fallbackUsed: row.fallbackUsed,
    createdAt: row.createdAt.toISOString(),
  };
}

export interface ReserveBudgetInput {
  userId: string;
  requestId: string;
  modelId: string;
  modelRole: UsageModelRole;
  promptText: string;
  maxOutputTokens: number;
  now?: Date;
}

export interface ReserveBudgetResult {
  reservationId: string;
  reservedCostInr: number;
  summaryAtReserve: UsageSummaryDto;
}

export interface ReportedTokenUsage {
  inputTokens?: number;
  outputTokens?: number;
  totalTokens?: number;
}

export interface FinalizeUsageInput {
  userId: string;
  reservationId: string;
  modelId: string;
  modelRole: UsageModelRole;
  status: FinalizedUsageStatus;
  fallbackUsed: boolean;
  reportedUsage?: ReportedTokenUsage;
  fallbackInputText?: string;
  fallbackOutputText?: string;
  now?: Date;
}

export interface FinalizeUsageResult {
  record: UsageRecordDto;
  summary: UsageSummaryDto;
}

export const usageService = {
  /**
   * Acquires a per-user-month advisory lock, rejects if >= ₹25 (100%), and inserts an IN_PROGRESS reserve row.
   */
  async reserveBudgetForChat(input: ReserveBudgetInput): Promise<ReserveBudgetResult> {
    const env = getEnv();
    const now = input.now ?? new Date();
    const bounds = getZonedMonthBounds(now, env.APP_TIMEZONE);
    const staleCutoff = new Date(now.getTime() - STALE_RESERVATION_TTL_MS);

    const estimatedInputTokens = estimateTokensFromText(input.promptText);
    const rawReserve = calculateEstimatedCostInr(
      input.modelId,
      estimatedInputTokens,
      input.maxOutputTokens,
      env.AI_USD_TO_INR_RATE,
    ).costInr;

    return usageRepository.withMonthlyBudgetLock(input.userId, bounds.monthKey, async (tx) => {
      const totals = await usageRepository.getMonthlyUsageTotals(
        input.userId,
        bounds.startOfMonthUtc,
        bounds.startOfNextMonthUtc,
        staleCutoff,
        tx,
      );

      if (totals.totalCommittedInr >= env.AI_MONTHLY_BUDGET_INR) {
        throw new BudgetExceededError(undefined, {
          budgetInr: env.AI_MONTHLY_BUDGET_INR,
          spentInr: totals.totalCommittedInr,
          remainingInr: 0,
          monthKey: bounds.monthKey,
          resetsAt: bounds.startOfNextMonthUtc.toISOString(),
        });
      }

      const remainingBeforeReserve = Math.max(
        0,
        Number((env.AI_MONTHLY_BUDGET_INR - totals.totalCommittedInr).toFixed(6)),
      );
      const boundedReserve = Math.min(rawReserve, remainingBeforeReserve);
      const reservedCostStr = boundedReserve.toFixed(6);

      const created = await usageRepository.createReservation(
        {
          userId: input.userId,
          requestId: input.requestId,
          modelId: input.modelId,
          modelRole: input.modelRole,
          estimatedCostInr: reservedCostStr,
          createdAt: now,
        },
        tx,
      );

      const summaryAtReserve = computeBudgetSummary({
        timeZone: env.APP_TIMEZONE,
        monthKey: bounds.monthKey,
        resetsAt: bounds.startOfNextMonthUtc,
        spentInr: totals.totalCommittedInr + boundedReserve,
        budgetInr: env.AI_MONTHLY_BUDGET_INR,
        warnPct: env.AI_BUDGET_WARN_PCT,
      });

      return {
        reservationId: created.id,
        reservedCostInr: boundedReserve,
        summaryAtReserve,
      };
    });
  },

  /**
   * Finalizes an IN_PROGRESS reservation using provider-reported tokens or character-based ESTIMATED_FALLBACK.
   */
  async finalizeUsageReservation(input: FinalizeUsageInput): Promise<FinalizeUsageResult> {
    const env = getEnv();
    const now = input.now ?? new Date();
    const bounds = getZonedMonthBounds(now, env.APP_TIMEZONE);
    const staleCutoff = new Date(now.getTime() - STALE_RESERVATION_TTL_MS);

    const hasValidReported =
      input.reportedUsage !== undefined &&
      typeof input.reportedUsage.inputTokens === 'number' &&
      Number.isFinite(input.reportedUsage.inputTokens) &&
      typeof input.reportedUsage.outputTokens === 'number' &&
      Number.isFinite(input.reportedUsage.outputTokens) &&
      (input.reportedUsage.inputTokens > 0 || input.reportedUsage.outputTokens > 0);

    let usageSource: UsageSourceType = 'PROVIDER_REPORTED';
    let inputTokens = 0;
    let outputTokens = 0;

    if (hasValidReported && input.reportedUsage) {
      inputTokens = Math.max(0, Math.floor(input.reportedUsage.inputTokens ?? 0));
      outputTokens = Math.max(0, Math.floor(input.reportedUsage.outputTokens ?? 0));
    } else {
      usageSource = 'ESTIMATED_FALLBACK';
      inputTokens = estimateTokensFromText(input.fallbackInputText ?? '');
      outputTokens = estimateTokensFromText(input.fallbackOutputText ?? '');
    }

    const totalTokens = inputTokens + outputTokens;
    const { costInrString } = calculateEstimatedCostInr(
      input.modelId,
      inputTokens,
      outputTokens,
      env.AI_USD_TO_INR_RATE,
    );

    const updated = await usageRepository.finalizeRecord(input.userId, input.reservationId, {
      modelId: input.modelId,
      modelRole: input.modelRole,
      status: input.status,
      inputTokens,
      outputTokens,
      totalTokens,
      usageSource,
      estimatedCostInr: costInrString,
      fallbackUsed: input.fallbackUsed,
    });

    if (!updated) {
      throw new NotFoundError('Usage reservation not found');
    }

    const totals = await usageRepository.getMonthlyUsageTotals(
      input.userId,
      bounds.startOfMonthUtc,
      bounds.startOfNextMonthUtc,
      staleCutoff,
    );

    const summary = computeBudgetSummary({
      timeZone: env.APP_TIMEZONE,
      monthKey: bounds.monthKey,
      resetsAt: bounds.startOfNextMonthUtc,
      spentInr: totals.totalCommittedInr,
      budgetInr: env.AI_MONTHLY_BUDGET_INR,
      warnPct: env.AI_BUDGET_WARN_PCT,
    });

    return {
      record: toUsageRecordDto(updated),
      summary,
    };
  },

  /**
   * Returns current APP_TIMEZONE monthly budget summary and finalized usage history for userId.
   */
  async getUsageSummaryAndHistory(
    userId: string,
    rawQuery: Record<string, unknown> = {},
    now: Date = new Date(),
  ): Promise<UsageHistoryResponseDto> {
    const query = listUsageQuerySchema.parse(rawQuery);
    const env = getEnv();
    const bounds = getZonedMonthBounds(now, env.APP_TIMEZONE);
    const staleCutoff = new Date(now.getTime() - STALE_RESERVATION_TTL_MS);

    const [totals, rows] = await Promise.all([
      usageRepository.getMonthlyUsageTotals(
        userId,
        bounds.startOfMonthUtc,
        bounds.startOfNextMonthUtc,
        staleCutoff,
      ),
      usageRepository.listFinalizedByUser(userId, query.limit),
    ]);

    const summary = computeBudgetSummary({
      timeZone: env.APP_TIMEZONE,
      monthKey: bounds.monthKey,
      resetsAt: bounds.startOfNextMonthUtc,
      spentInr: totals.totalCommittedInr,
      budgetInr: env.AI_MONTHLY_BUDGET_INR,
      warnPct: env.AI_BUDGET_WARN_PCT,
    });

    return {
      summary,
      records: rows.map(toUsageRecordDto),
    };
  },

  /**
   * Deletes one finalized usage record owned by userId.
   */
  async deleteUsageRecord(userId: string, id: string): Promise<void> {
    const deleted = await usageRepository.deleteFinalizedById(userId, id);
    if (!deleted) {
      throw new NotFoundError('Usage record not found');
    }
  },

  /**
   * Deletes all finalized usage records owned by userId after verifying explicit { confirm: true }.
   */
  async deleteAllUsageRecords(
    userId: string,
    rawInput: unknown,
  ): Promise<{ deletedCount: number }> {
    deleteAllUsageSchema.parse(rawInput);
    const deletedCount = await usageRepository.deleteAllFinalizedByUser(userId);
    return { deletedCount };
  },
};
