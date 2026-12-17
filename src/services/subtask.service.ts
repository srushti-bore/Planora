import type { SubtaskRow } from '@/db/schema';
import { NotFoundError, ValidationError } from '@/lib/errors';
import { subtaskRepository } from '@/repositories/subtask.repository';
import { toTaskDto } from '@/services/task.service';
import {
  MAX_SUBTASKS_PER_TASK,
  type CreateSubtaskInput,
  type SubtaskDto,
  type UpdateSubtaskInput,
} from '@/validation/subtask.schema';
import type { TaskDto } from '@/validation/task.schema';

export function toSubtaskDto(row: SubtaskRow): SubtaskDto {
  return {
    id: row.id,
    taskId: row.taskId,
    userId: row.userId,
    title: row.title,
    completed: row.completed,
    position: row.position,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export const subtaskService = {
  async list(userId: string, taskId: string): Promise<{ task: TaskDto; subtasks: SubtaskDto[] }> {
    const result = await subtaskRepository.list(userId, taskId);
    if (!result) {
      throw new NotFoundError('Task not found');
    }
    return {
      task: toTaskDto(result.task),
      subtasks: result.subtasks.map(toSubtaskDto),
    };
  },

  async create(
    userId: string,
    taskId: string,
    input: CreateSubtaskInput,
  ): Promise<{ subtask: SubtaskDto; task: TaskDto }> {
    const result = await subtaskRepository.create(userId, taskId, input);
    if (result.status === 'task_not_found') {
      throw new NotFoundError('Task not found');
    }
    if (result.status === 'limit_exceeded') {
      throw new ValidationError(`A task can have at most ${MAX_SUBTASKS_PER_TASK} subtasks`);
    }
    return {
      subtask: toSubtaskDto(result.subtask),
      task: toTaskDto(result.task),
    };
  },

  async update(
    userId: string,
    taskId: string,
    subtaskId: string,
    input: UpdateSubtaskInput,
  ): Promise<{ subtask: SubtaskDto; task: TaskDto }> {
    const result = await subtaskRepository.update(userId, taskId, subtaskId, input);
    if (result.status === 'task_not_found') {
      throw new NotFoundError('Task not found');
    }
    if (result.status === 'subtask_not_found') {
      throw new NotFoundError('Subtask not found');
    }
    return {
      subtask: toSubtaskDto(result.subtask),
      task: toTaskDto(result.task),
    };
  },

  async delete(userId: string, taskId: string, subtaskId: string): Promise<TaskDto> {
    const result = await subtaskRepository.delete(userId, taskId, subtaskId);
    if (result.status === 'task_not_found') {
      throw new NotFoundError('Task not found');
    }
    if (result.status === 'subtask_not_found') {
      throw new NotFoundError('Subtask not found');
    }
    return toTaskDto(result.task);
  },
};
