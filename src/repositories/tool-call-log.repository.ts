import { and, desc, eq } from 'drizzle-orm';
import { getDb } from '@/db/client';
import { toolCallLogs, type ToolCallLogRow } from '@/db/schema';
import type { CreateToolCallLogInput } from '@/validation/trace.schema';

export type { CreateToolCallLogInput };

export const toolCallLogRepository = {
  async insertBatch(entries: ReadonlyArray<CreateToolCallLogInput>): Promise<ToolCallLogRow[]> {
    if (entries.length === 0) {
      return [];
    }
    const db = getDb();
    return db
      .insert(toolCallLogs)
      .values(
        entries.map((entry) => ({
          userId: entry.userId,
          conversationId: entry.conversationId ?? null,
          messageId: entry.messageId ?? null,
          requestId: entry.requestId,
          stepIndex: entry.stepIndex,
          toolName: entry.toolName,
          arguments: entry.arguments,
          result: entry.result,
          status: entry.status,
          durationMs: Math.max(0, Math.round(entry.durationMs)),
          createdAt: entry.createdAt ?? new Date(),
        })),
      )
      .returning();
  },

  async listByUser(
    userId: string,
    options: { conversationId?: string; limit: number },
  ): Promise<ToolCallLogRow[]> {
    const db = getDb();
    const whereClause = options.conversationId
      ? and(
          eq(toolCallLogs.userId, userId),
          eq(toolCallLogs.conversationId, options.conversationId),
        )
      : eq(toolCallLogs.userId, userId);

    return db
      .select()
      .from(toolCallLogs)
      .where(whereClause)
      .orderBy(desc(toolCallLogs.createdAt), desc(toolCallLogs.stepIndex), desc(toolCallLogs.id))
      .limit(options.limit);
  },
};
