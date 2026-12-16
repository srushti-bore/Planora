import type { TaskRow } from '@/db/schema';
import { getTrashCutoffDate, getTrashDaysRemaining, getTrashExpiresAt, nowUtc } from '@/lib/dates';
import { NotFoundError } from '@/lib/errors';
import { taskRepository } from '@/repositories/task.repository';
import type {
  CreateTaskInput,
  ListTasksQuery,
  ListTrashQuery,
  TaskDto,
  TrashedTaskDto,
  UpdateTaskInput,
} from '@/validation/task.schema';

export function toTaskDto(row: TaskRow): TaskDto {
  return {
    id: row.id,
    userId: row.userId,
    title: row.title,
    description: row.description ?? null,
    completed: row.completed,
    dueDate: row.dueDate ? row.dueDate.toISOString() : null,
    priority: row.priority,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function toTrashedTaskDto(row: TaskRow, now: Date = nowUtc()): TrashedTaskDto {
  const deletedAt = row.deletedAt ?? now;
  return {
    ...toTaskDto(row),
    deletedAt: deletedAt.toISOString(),
    expiresAt: getTrashExpiresAt(deletedAt).toISOString(),
    daysRemaining: getTrashDaysRemaining(deletedAt, now),
  };
}

export const taskService = {
  async create(userId: string, input: CreateTaskInput): Promise<TaskDto> {
    const row = await taskRepository.create(userId, input);
    return toTaskDto(row);
  },

  async list(userId: string, query: ListTasksQuery): Promise<TaskDto[]> {
    const rows = await taskRepository.list(userId, query);
    return rows.map(toTaskDto);
  },

  async getById(userId: string, id: string): Promise<TaskDto> {
    const row = await taskRepository.findById(userId, id);
    if (!row) {
      throw new NotFoundError('Task not found');
    }
    return toTaskDto(row);
  },

  async update(userId: string, id: string, input: UpdateTaskInput): Promise<TaskDto> {
    const updated = await taskRepository.update(userId, id, input);
    if (!updated) {
      throw new NotFoundError('Task not found');
    }
    return toTaskDto(updated);
  },

  async delete(userId: string, id: string, now: Date = nowUtc()): Promise<void> {
    const deleted = await taskRepository.softDelete(userId, id, now);
    if (!deleted) {
      throw new NotFoundError('Task not found');
    }
  },

  async complete(userId: string, id: string): Promise<TaskDto> {
    const existing = await taskRepository.findById(userId, id);
    if (!existing) {
      throw new NotFoundError('Task not found');
    }
    if (existing.completed) {
      return toTaskDto(existing);
    }
    const updated = await taskRepository.complete(userId, id);
    if (!updated) {
      throw new NotFoundError('Task not found');
    }
    return toTaskDto(updated);
  },

  async getPending(userId: string, limit?: number): Promise<TaskDto[]> {
    const rows = await taskRepository.list(userId, {
      status: 'pending',
      sortBy: 'dueDate',
      sortOrder: 'asc',
      limit,
    });
    return rows.map(toTaskDto);
  },

  async listTrash(
    userId: string,
    query: ListTrashQuery = {},
    now: Date = nowUtc(),
  ): Promise<TrashedTaskDto[]> {
    const cutoff = getTrashCutoffDate(now);
    const rows = await taskRepository.listTrash(userId, cutoff, query.limit);
    return rows.map((row) => toTrashedTaskDto(row, now));
  },

  async restore(userId: string, id: string, now: Date = nowUtc()): Promise<TaskDto> {
    const cutoff = getTrashCutoffDate(now);
    const row = await taskRepository.restore(userId, id, cutoff, now);
    if (!row) {
      throw new NotFoundError('Task not found');
    }
    return toTaskDto(row);
  },

  async permanentDelete(userId: string, id: string, now: Date = nowUtc()): Promise<void> {
    const cutoff = getTrashCutoffDate(now);
    const deleted = await taskRepository.hardDelete(userId, id, cutoff);
    if (!deleted) {
      throw new NotFoundError('Task not found');
    }
  },
};
