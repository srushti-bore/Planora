import { z } from 'zod';

export const listUsageQuerySchema = z
  .object({
    limit: z.coerce.number().int().min(1).max(1000).default(100),
  })
  .strict();

export const usageIdParamSchema = z.object({
  id: z.string().uuid('Invalid usage record id'),
});

export const deleteAllUsageSchema = z
  .object({
    confirm: z.literal(true, {
      error: 'Explicit confirmation (confirm: true) is required to delete all usage history',
    }),
  })
  .strict();

export type ListUsageQuery = z.infer<typeof listUsageQuerySchema>;
export type DeleteAllUsageInput = z.infer<typeof deleteAllUsageSchema>;

export type UsageBudgetStatus = 'OK' | 'WARNING' | 'BLOCKED';

export interface UsageRecordDto {
  id: string;
  userId: string;
  requestId: string;
  modelId: string;
  modelRole: 'FAST' | 'ADVANCED' | 'FALLBACK';
  status: 'IN_PROGRESS' | 'COMPLETED' | 'ABORTED' | 'FAILED';
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  usageSource: 'PROVIDER_REPORTED' | 'ESTIMATED_FALLBACK';
  estimatedCostInr: string;
  fallbackUsed: boolean;
  createdAt: string;
}

export interface UsageSummaryDto {
  timeZone: string;
  monthKey: string;
  resetsAt: string;
  budgetInr: number;
  warningThresholdInr: number;
  warningThresholdPct: number;
  spentInr: number;
  remainingInr: number;
  percentUsed: number;
  status: UsageBudgetStatus;
  disclaimer: string;
}

export interface UsageHistoryResponseDto {
  summary: UsageSummaryDto;
  records: UsageRecordDto[];
}
