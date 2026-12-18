import { and, desc, eq, ne, sql } from 'drizzle-orm';
import { getDb, type PlanoraDatabase } from '@/db/client';
import { usageRecords, type UsageRecordRow } from '@/db/schema';

export type UsageDbExecutor =
  PlanoraDatabase | Parameters<Parameters<PlanoraDatabase['transaction']>[0]>[0];

export type UsageModelRole = UsageRecordRow['modelRole'];
export type UsageRecordStatus = UsageRecordRow['status'];
export type UsageSourceType = UsageRecordRow['usageSource'];
export type FinalizedUsageStatus = Exclude<UsageRecordStatus, 'IN_PROGRESS'>;

export interface CreateUsageReservationInput {
  userId: string;
  requestId: string;
  modelId: string;
  modelRole: UsageModelRole;
  estimatedCostInr: string;
  createdAt?: Date;
}

export interface FinalizeUsageRecordInput {
  modelId?: string;
  modelRole?: UsageModelRole;
  status: FinalizedUsageStatus;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  usageSource: UsageSourceType;
  estimatedCostInr: string;
  fallbackUsed: boolean;
}

export interface MonthlyUsageTotals {
  finalizedInr: number;
  activeReservedInr: number;
  totalCommittedInr: number;
}

export const usageRepository = {
  /**
   * Executes callback inside a DB transaction holding a per-user-per-month advisory lock.
   */
  async withMonthlyBudgetLock<T>(
    userId: string,
    monthKey: string,
    fn: (tx: UsageDbExecutor) => Promise<T>,
  ): Promise<T> {
    const db = getDb();
    return db.transaction(async (tx) => {
      const lockKey = `planora-usage:${userId}:${monthKey}`;
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${lockKey}))`);
      return fn(tx);
    });
  },

  /**
   * Inserts a concurrency-safe IN_PROGRESS budget reservation row scoped to userId.
   */
  async createReservation(
    input: CreateUsageReservationInput,
    executor: UsageDbExecutor = getDb(),
  ): Promise<UsageRecordRow> {
    const now = input.createdAt ?? new Date();
    const [created] = await executor
      .insert(usageRecords)
      .values({
        userId: input.userId,
        requestId: input.requestId,
        modelId: input.modelId,
        modelRole: input.modelRole,
        status: 'IN_PROGRESS',
        inputTokens: 0,
        outputTokens: 0,
        totalTokens: 0,
        usageSource: 'PROVIDER_REPORTED',
        estimatedCostInr: input.estimatedCostInr,
        fallbackUsed: false,
        createdAt: now,
        updatedAt: now,
      })
      .returning();

    if (!created) {
      throw new Error('Failed to insert usage reservation');
    }
    return created;
  },

  /**
   * Transitions an owned usage record to COMPLETED, ABORTED, or FAILED.
   */
  async finalizeRecord(
    userId: string,
    id: string,
    patch: FinalizeUsageRecordInput,
    executor: UsageDbExecutor = getDb(),
  ): Promise<UsageRecordRow | null> {
    const updatePayload: Partial<typeof usageRecords.$inferInsert> = {
      status: patch.status,
      inputTokens: patch.inputTokens,
      outputTokens: patch.outputTokens,
      totalTokens: patch.totalTokens,
      usageSource: patch.usageSource,
      estimatedCostInr: patch.estimatedCostInr,
      fallbackUsed: patch.fallbackUsed,
      updatedAt: new Date(),
    };
    if (patch.modelId !== undefined) {
      updatePayload.modelId = patch.modelId;
    }
    if (patch.modelRole !== undefined) {
      updatePayload.modelRole = patch.modelRole;
    }

    const [updated] = await executor
      .update(usageRecords)
      .set(updatePayload)
      .where(and(eq(usageRecords.id, id), eq(usageRecords.userId, userId)))
      .returning();

    return updated ?? null;
  },

  /**
   * Fetches a single usage record scoped by userId.
   */
  async getById(
    userId: string,
    id: string,
    executor: UsageDbExecutor = getDb(),
  ): Promise<UsageRecordRow | null> {
    const [row] = await executor
      .select()
      .from(usageRecords)
      .where(and(eq(usageRecords.id, id), eq(usageRecords.userId, userId)))
      .limit(1);

    return row ?? null;
  },

  /**
   * Lists finalized usage history rows for userId ordered newest first (excludes IN_PROGRESS).
   */
  async listFinalizedByUser(
    userId: string,
    limit = 100,
    executor: UsageDbExecutor = getDb(),
  ): Promise<UsageRecordRow[]> {
    return executor
      .select()
      .from(usageRecords)
      .where(and(eq(usageRecords.userId, userId), ne(usageRecords.status, 'IN_PROGRESS')))
      .orderBy(desc(usageRecords.createdAt), desc(usageRecords.id))
      .limit(limit);
  },

  /**
   * Aggregates finalized spend and active non-stale IN_PROGRESS reservations inside [monthStartUtc, monthEndUtc).
   */
  async getMonthlyUsageTotals(
    userId: string,
    monthStartUtc: Date,
    monthEndUtc: Date,
    staleCutoffUtc: Date,
    executor: UsageDbExecutor = getDb(),
  ): Promise<MonthlyUsageTotals> {
    const [row] = await executor
      .select({
        finalizedInr: sql<string>`COALESCE(SUM(CASE WHEN ${usageRecords.status} <> 'IN_PROGRESS' THEN ${usageRecords.estimatedCostInr} ELSE 0 END), 0)`,
        activeReservedInr: sql<string>`COALESCE(SUM(CASE WHEN ${usageRecords.status} = 'IN_PROGRESS' AND ${usageRecords.createdAt} >= ${staleCutoffUtc} THEN ${usageRecords.estimatedCostInr} ELSE 0 END), 0)`,
      })
      .from(usageRecords)
      .where(
        and(
          eq(usageRecords.userId, userId),
          sql`${usageRecords.createdAt} >= ${monthStartUtc}`,
          sql`${usageRecords.createdAt} < ${monthEndUtc}`,
        ),
      );

    const finalizedInr = Number.parseFloat(row?.finalizedInr ?? '0');
    const activeReservedInr = Number.parseFloat(row?.activeReservedInr ?? '0');
    return {
      finalizedInr,
      activeReservedInr,
      totalCommittedInr: Number((finalizedInr + activeReservedInr).toFixed(6)),
    };
  },

  /**
   * Deletes a single finalized usage record owned by userId; IN_PROGRESS or foreign rows return false.
   */
  async deleteFinalizedById(
    userId: string,
    id: string,
    executor: UsageDbExecutor = getDb(),
  ): Promise<boolean> {
    const deleted = await executor
      .delete(usageRecords)
      .where(
        and(
          eq(usageRecords.id, id),
          eq(usageRecords.userId, userId),
          ne(usageRecords.status, 'IN_PROGRESS'),
        ),
      )
      .returning({ id: usageRecords.id });

    return deleted.length > 0;
  },

  /**
   * Deletes all finalized usage records owned by userId; leaves IN_PROGRESS reservations intact.
   */
  async deleteAllFinalizedByUser(
    userId: string,
    executor: UsageDbExecutor = getDb(),
  ): Promise<number> {
    const deleted = await executor
      .delete(usageRecords)
      .where(and(eq(usageRecords.userId, userId), ne(usageRecords.status, 'IN_PROGRESS')))
      .returning({ id: usageRecords.id });

    return deleted.length;
  },
};
