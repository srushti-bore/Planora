import type { ToolCallLogRow } from '@/db/schema';
import { toolCallLogRepository } from '@/repositories/tool-call-log.repository';
import type { CreateToolCallLogInput, ToolCallLogDto } from '@/validation/trace.schema';

function sanitizeJsonRecord(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return value === undefined ? {} : { value };
  }
  return value as Record<string, unknown>;
}

function toToolCallLogDto(row: ToolCallLogRow): ToolCallLogDto {
  return {
    id: row.id,
    userId: row.userId,
    conversationId: row.conversationId,
    messageId: row.messageId,
    requestId: row.requestId,
    stepIndex: row.stepIndex,
    toolName: row.toolName,
    arguments: sanitizeJsonRecord(row.arguments),
    result: sanitizeJsonRecord(row.result),
    status: row.status,
    durationMs: row.durationMs,
    createdAt: row.createdAt.toISOString(),
  };
}

export const toolCallLogService = {
  async recordBatch(entries: ReadonlyArray<CreateToolCallLogInput>): Promise<ToolCallLogDto[]> {
    const rows = await toolCallLogRepository.insertBatch(entries);
    return rows.map(toToolCallLogDto);
  },

  async list(
    userId: string,
    options: { conversationId?: string; limit: number },
  ): Promise<ToolCallLogDto[]> {
    const rows = await toolCallLogRepository.listByUser(userId, options);
    return rows.map(toToolCallLogDto);
  },
};
