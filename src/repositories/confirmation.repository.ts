import { and, desc, eq } from 'drizzle-orm';
import { getDb } from '@/db/client';
import { pendingActions, type PendingActionRow, type PendingActionStatus } from '@/db/schema';
import type { PendingActionPayloadDto } from '@/validation/confirmation.schema';

export interface CreatePendingActionInput {
  userId: string;
  conversationId?: string | null;
  actionType: string;
  payload: PendingActionPayloadDto;
  createdAt: Date;
  expiresAt: Date;
}

export type ClaimPendingActionResult =
  | { kind: 'not_found' }
  | { kind: 'expired'; row: PendingActionRow }
  | { kind: 'conflict'; status: PendingActionStatus; row: PendingActionRow }
  | { kind: 'claimed'; row: PendingActionRow };

export const confirmationRepository = {
  async create(input: CreatePendingActionInput): Promise<PendingActionRow> {
    const db = getDb();
    const [created] = await db
      .insert(pendingActions)
      .values({
        userId: input.userId,
        conversationId: input.conversationId ?? null,
        actionType: input.actionType,
        payload: input.payload,
        status: 'PENDING',
        createdAt: input.createdAt,
        expiresAt: input.expiresAt,
      })
      .returning();

    if (!created) {
      throw new Error('Failed to create pending confirmation');
    }
    return created;
  },

  async findById(userId: string, id: string): Promise<PendingActionRow | null> {
    const db = getDb();
    const rows = await db
      .select()
      .from(pendingActions)
      .where(and(eq(pendingActions.id, id), eq(pendingActions.userId, userId)));
    return rows[0] ?? null;
  },

  async listByUser(
    userId: string,
    options: { conversationId?: string; limit: number },
  ): Promise<PendingActionRow[]> {
    const db = getDb();
    const whereClause = options.conversationId
      ? and(
          eq(pendingActions.userId, userId),
          eq(pendingActions.conversationId, options.conversationId),
        )
      : eq(pendingActions.userId, userId);

    return db
      .select()
      .from(pendingActions)
      .where(whereClause)
      .orderBy(desc(pendingActions.createdAt), desc(pendingActions.id))
      .limit(options.limit);
  },

  async resolvePendingTx(
    userId: string,
    id: string,
    nextStatus: 'CONFIRMED' | 'CANCELLED',
    now: Date = new Date(),
  ): Promise<ClaimPendingActionResult> {
    const db = getDb();
    return db.transaction(async (tx) => {
      const rows = await tx
        .select()
        .from(pendingActions)
        .where(and(eq(pendingActions.id, id), eq(pendingActions.userId, userId)))
        .for('update');

      const current = rows[0];
      if (!current) {
        return { kind: 'not_found' };
      }

      if (current.status !== 'PENDING') {
        return { kind: 'conflict', status: current.status, row: current };
      }

      if (current.expiresAt.getTime() <= now.getTime()) {
        const [expiredRow] = await tx
          .update(pendingActions)
          .set({
            status: 'EXPIRED',
            resolvedAt: now,
          })
          .where(and(eq(pendingActions.id, current.id), eq(pendingActions.userId, userId)))
          .returning();

        return { kind: 'expired', row: expiredRow ?? current };
      }

      const [updated] = await tx
        .update(pendingActions)
        .set({
          status: nextStatus,
          resolvedAt: now,
        })
        .where(and(eq(pendingActions.id, current.id), eq(pendingActions.userId, userId)))
        .returning();

      return { kind: 'claimed', row: updated ?? current };
    });
  },
};
