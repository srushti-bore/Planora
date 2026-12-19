import type { PendingActionRow } from '@/db/schema';
import { ConflictError, NotFoundError } from '@/lib/errors';
import { confirmationRepository } from '@/repositories/confirmation.repository';
import { taskService } from '@/services/task.service';
import {
  DEFAULT_CONFIRMATION_TTL_MS,
  type CancelActionResponseDto,
  type ConfirmActionResponseDto,
  type PendingActionDto,
} from '@/validation/confirmation.schema';
import type { RecurrenceScope } from '@/validation/recurrence.schema';

function toPendingActionDto(row: PendingActionRow): PendingActionDto {
  return {
    id: row.id,
    userId: row.userId,
    conversationId: row.conversationId,
    actionType: row.actionType,
    payload: row.payload,
    status: row.status,
    createdAt: row.createdAt.toISOString(),
    expiresAt: row.expiresAt.toISOString(),
    resolvedAt: row.resolvedAt ? row.resolvedAt.toISOString() : null,
  };
}

export const confirmationService = {
  /**
   * Verifies task ownership via TaskService and creates a user-owned, 10-minute expiring PENDING confirmation (FR-SAFE-001/002).
   */
  async createDeleteTaskConfirmation(
    userId: string,
    taskId: string,
    recurrenceScope: RecurrenceScope = 'occurrence',
    conversationId?: string,
    now: Date = new Date(),
  ): Promise<PendingActionDto> {
    const task = await taskService.getById(userId, taskId);
    const expiresAt = new Date(now.getTime() + DEFAULT_CONFIRMATION_TTL_MS);

    const row = await confirmationRepository.create({
      userId,
      conversationId: conversationId ?? null,
      actionType: 'DELETE_TASK',
      payload: {
        taskId: task.id,
        title: task.title,
        recurrenceScope,
      },
      createdAt: now,
      expiresAt,
    });

    return toPendingActionDto(row);
  },

  async list(
    userId: string,
    options: { conversationId?: string; limit: number },
  ): Promise<PendingActionDto[]> {
    const rows = await confirmationRepository.listByUser(userId, options);
    return rows.map(toPendingActionDto);
  },

  async confirm(
    userId: string,
    confirmationId: string,
    now: Date = new Date(),
  ): Promise<ConfirmActionResponseDto> {
    const resolution = await confirmationRepository.resolvePendingTx(
      userId,
      confirmationId,
      'CONFIRMED',
      now,
    );

    if (resolution.kind === 'not_found') {
      throw new NotFoundError('Pending confirmation not found');
    }
    if (resolution.kind === 'expired') {
      throw new ConflictError('Pending confirmation has expired', { status: 'EXPIRED' });
    }
    if (resolution.kind === 'conflict') {
      throw new ConflictError(
        `Pending confirmation is already ${resolution.status.toLowerCase()}`,
        {
          status: resolution.status,
        },
      );
    }

    const { payload } = resolution.row;
    if (resolution.row.actionType === 'DELETE_TASK') {
      await taskService.delete(
        userId,
        payload.taskId,
        payload.recurrenceScope ?? 'occurrence',
        now,
      );
    }

    return {
      action: toPendingActionDto(resolution.row),
      deletedTaskId: payload.taskId,
    };
  },

  async cancel(
    userId: string,
    confirmationId: string,
    now: Date = new Date(),
  ): Promise<CancelActionResponseDto> {
    const resolution = await confirmationRepository.resolvePendingTx(
      userId,
      confirmationId,
      'CANCELLED',
      now,
    );

    if (resolution.kind === 'not_found') {
      throw new NotFoundError('Pending confirmation not found');
    }
    if (resolution.kind === 'expired') {
      throw new ConflictError('Pending confirmation has expired', { status: 'EXPIRED' });
    }
    if (resolution.kind === 'conflict') {
      throw new ConflictError(
        `Pending confirmation is already ${resolution.status.toLowerCase()}`,
        {
          status: resolution.status,
        },
      );
    }

    return {
      action: toPendingActionDto(resolution.row),
    };
  },
};
