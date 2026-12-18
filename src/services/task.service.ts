import {
  formatUpcomingDayLabel,
  getTrashCutoffDate,
  getTrashDaysRemaining,
  getTrashExpiresAt,
  getUpcomingWindowBounds,
  getZonedDateKey,
  getZonedDayBounds,
  nowUtc,
} from '@/lib/dates';
import { ConflictError, NotFoundError, ValidationError } from '@/lib/errors';
import { taskRepository, type EnrichedTaskRow } from '@/repositories/task.repository';
import { toProjectSummaryDto } from '@/services/project.service';
import { toTagSummaryDto } from '@/services/tag.service';
import { MAX_TAGS_PER_TASK } from '@/validation/organization.schema';
import type { RecurrenceScope, TaskRecurrenceSummaryDto } from '@/validation/recurrence.schema';
import {
  MAX_BULK_BATCH,
  UPCOMING_HORIZON_DAYS,
  type BulkCompleteTasksResponseDto,
  type BulkRestoreTasksResponseDto,
  type BulkTrashTasksResponseDto,
  type CompleteTaskResponseDto,
  type CreateTaskInput,
  type ListTasksQuery,
  type ListTrashQuery,
  type SkipTaskResponseDto,
  type TaskDto,
  type TodayTasksResponseDto,
  type TrashedTaskDto,
  type UpcomingDayGroupDto,
  type UpcomingTasksQuery,
  type UpcomingTasksResponseDto,
  type UpdateTaskInput,
} from '@/validation/task.schema';

function normalizeBulkTaskIds(taskIds: string[]): string[] {
  if (taskIds.length > MAX_BULK_BATCH) {
    throw new ValidationError(
      `Cannot process more than ${MAX_BULK_BATCH} tasks in a single request`,
    );
  }
  const uniqueIds = Array.from(new Set(taskIds));
  if (uniqueIds.length === 0) {
    throw new ValidationError('Select at least one task');
  }
  return uniqueIds;
}

function toTaskRecurrenceSummaryDto(row: EnrichedTaskRow): TaskRecurrenceSummaryDto | null {
  const { task, recurrenceRule } = row;
  if (!recurrenceRule || task.occurrenceIndex === null || task.occurrenceStatus === null) {
    return null;
  }

  return {
    ruleId: recurrenceRule.id,
    occurrenceIndex: task.occurrenceIndex,
    occurrenceStatus: task.occurrenceStatus,
    frequency: recurrenceRule.frequency,
    interval: recurrenceRule.interval,
    daysOfWeek: recurrenceRule.daysOfWeek ?? null,
    dayOfMonth: recurrenceRule.dayOfMonth ?? null,
    timeOfDay: recurrenceRule.timeOfDay,
    timezone: recurrenceRule.timezone,
    endsAt: recurrenceRule.endsAt ? recurrenceRule.endsAt.toISOString() : null,
    maxOccurrences: recurrenceRule.maxOccurrences ?? null,
    active: recurrenceRule.active,
  };
}

export function toTaskDto(row: EnrichedTaskRow): TaskDto {
  const { task, project, tags, subtaskSummary } = row;
  return {
    id: task.id,
    userId: task.userId,
    title: task.title,
    description: task.description ?? null,
    completed: task.completed,
    dueDate: task.dueDate ? task.dueDate.toISOString() : null,
    priority: task.priority,
    projectId: task.projectId ?? null,
    project: project ? toProjectSummaryDto(project) : null,
    tags: tags.map(toTagSummaryDto),
    subtaskSummary,
    recurrence: toTaskRecurrenceSummaryDto(row),
    createdAt: task.createdAt.toISOString(),
    updatedAt: task.updatedAt.toISOString(),
  };
}

export function toTrashedTaskDto(enriched: EnrichedTaskRow, now: Date = nowUtc()): TrashedTaskDto {
  const deletedAt = enriched.task.deletedAt ?? now;
  return {
    ...toTaskDto(enriched),
    deletedAt: deletedAt.toISOString(),
    expiresAt: getTrashExpiresAt(deletedAt).toISOString(),
    daysRemaining: getTrashDaysRemaining(deletedAt, now),
  };
}

export const taskService = {
  async create(
    userId: string,
    input: CreateTaskInput,
    timeZone: string = 'Asia/Kolkata',
    now: Date = nowUtc(),
  ): Promise<TaskDto> {
    if (input.tagIds && input.tagIds.length > MAX_TAGS_PER_TASK) {
      throw new ValidationError(`A task can have at most ${MAX_TAGS_PER_TASK} tags`);
    }
    if (input.recurrence && !input.dueDate) {
      throw new ValidationError('Recurring tasks require a due date');
    }

    const result = await taskRepository.create(userId, input, timeZone, now);
    if (result.status === 'recurrence_requires_due_date') {
      throw new ValidationError('Recurring tasks require a due date');
    }
    if (result.status === 'project_not_found') {
      throw new NotFoundError('Project not found');
    }
    if (result.status === 'tag_not_found') {
      throw new NotFoundError('One or more tags were not found');
    }

    return toTaskDto(result.data);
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

  async update(
    userId: string,
    id: string,
    input: UpdateTaskInput,
    timeZone: string = 'Asia/Kolkata',
    now: Date = nowUtc(),
  ): Promise<TaskDto> {
    if (input.tagIds && input.tagIds.length > MAX_TAGS_PER_TASK) {
      throw new ValidationError(`A task can have at most ${MAX_TAGS_PER_TASK} tags`);
    }

    const result = await taskRepository.update(userId, id, input, timeZone, now);
    if (result.status === 'not_found') {
      throw new NotFoundError('Task not found');
    }
    if (result.status === 'project_not_found') {
      throw new NotFoundError('Project not found');
    }
    if (result.status === 'tag_not_found') {
      throw new NotFoundError('One or more tags were not found');
    }
    if (result.status === 'recurrence_requires_due_date') {
      throw new ValidationError('Recurring tasks require a due date');
    }
    if (result.status === 'series_edit_not_allowed') {
      throw new ValidationError(result.message);
    }

    return toTaskDto(result.data);
  },

  async addTags(userId: string, id: string, tagIds: string[]): Promise<TaskDto> {
    const uniqueIds = Array.from(new Set(tagIds));
    if (uniqueIds.length === 0) {
      throw new ValidationError('At least one tag ID is required');
    }
    if (uniqueIds.length > MAX_TAGS_PER_TASK) {
      throw new ValidationError(`A task can have at most ${MAX_TAGS_PER_TASK} tags`);
    }

    const result = await taskRepository.addTags(userId, id, uniqueIds);
    if (result.status === 'task_not_found') {
      throw new NotFoundError('Task not found');
    }
    if (result.status === 'tag_not_found') {
      throw new NotFoundError('One or more tags were not found');
    }
    if (result.status === 'tag_limit_exceeded') {
      throw new ValidationError(`A task can have at most ${MAX_TAGS_PER_TASK} tags`);
    }

    return toTaskDto(result.data);
  },

  async removeTag(userId: string, id: string, tagId: string): Promise<TaskDto> {
    const result = await taskRepository.removeTag(userId, id, tagId);
    if (result.status === 'task_not_found') {
      throw new NotFoundError('Task not found');
    }
    if (result.status === 'tag_not_found') {
      throw new NotFoundError('Tag not found');
    }

    return toTaskDto(result.data);
  },

  async delete(
    userId: string,
    id: string,
    scope: RecurrenceScope = 'occurrence',
    now: Date = nowUtc(),
  ): Promise<void> {
    const deleted = await taskRepository.softDelete(userId, id, scope, now);
    if (!deleted) {
      throw new NotFoundError('Task not found');
    }
  },

  async completeOccurrence(
    userId: string,
    id: string,
    now: Date = nowUtc(),
  ): Promise<CompleteTaskResponseDto> {
    const result = await taskRepository.complete(userId, id, now);
    if (!result) {
      throw new NotFoundError('Task not found');
    }
    return {
      task: toTaskDto(result.task),
      nextOccurrence: result.nextOccurrence ? toTaskDto(result.nextOccurrence) : null,
    };
  },

  async complete(userId: string, id: string, now: Date = nowUtc()): Promise<TaskDto> {
    const result = await this.completeOccurrence(userId, id, now);
    return result.task;
  },

  async skipOccurrence(
    userId: string,
    id: string,
    now: Date = nowUtc(),
  ): Promise<SkipTaskResponseDto> {
    const result = await taskRepository.skipOccurrence(userId, id, now);
    if (result.status === 'not_found') {
      throw new NotFoundError('Task not found');
    }
    if (result.status === 'conflict') {
      throw new ConflictError(result.message);
    }
    return {
      skippedTask: toTaskDto(result.skippedTask),
      nextTask: result.nextTask ? toTaskDto(result.nextTask) : null,
    };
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

  async getToday(
    userId: string,
    timeZone: string,
    now: Date = nowUtc(),
  ): Promise<TodayTasksResponseDto> {
    const { dateKey, start, endExclusive } = getZonedDayBounds(now, timeZone);
    const buckets = await taskRepository.findTodayBuckets(userId, start, endExclusive);

    return {
      meta: {
        timeZone,
        todayDateKey: dateKey,
      },
      overdue: buckets.overdue.map(toTaskDto),
      today: buckets.today.map(toTaskDto),
      undated: buckets.undated.map(toTaskDto),
    };
  },

  async getUpcoming(
    userId: string,
    query: UpcomingTasksQuery,
    timeZone: string,
    now: Date = nowUtc(),
  ): Promise<UpcomingTasksResponseDto> {
    const window = getUpcomingWindowBounds(now, timeZone, UPCOMING_HORIZON_DAYS);
    const rows = await taskRepository.findUpcomingWindow(
      userId,
      window.start,
      window.endExclusive,
      query,
    );

    const grouped = new Map<string, TaskDto[]>();
    for (const row of rows) {
      const dto = toTaskDto(row);
      if (!dto.dueDate) {
        continue;
      }
      const key = getZonedDateKey(dto.dueDate, timeZone);
      const bucket = grouped.get(key);
      if (bucket) {
        bucket.push(dto);
      } else {
        grouped.set(key, [dto]);
      }
    }

    const groups: UpcomingDayGroupDto[] = [];
    for (const dateKey of window.dayKeys) {
      const dayTasks = grouped.get(dateKey);
      if (dayTasks && dayTasks.length > 0) {
        groups.push({
          dateKey,
          label: formatUpcomingDayLabel(dateKey, window.todayDateKey, timeZone),
          tasks: dayTasks,
        });
      }
    }

    return {
      meta: {
        timeZone,
        startDateKey: window.startDateKey,
        endDateKey: window.endDateKey,
        days: UPCOMING_HORIZON_DAYS,
      },
      groups,
    };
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

  async bulkComplete(
    userId: string,
    taskIds: string[],
    now: Date = nowUtc(),
  ): Promise<BulkCompleteTasksResponseDto> {
    const uniqueIds = normalizeBulkTaskIds(taskIds);
    const result = await taskRepository.completeMany(userId, uniqueIds, now);
    if (result.status === 'not_found') {
      throw new NotFoundError('One or more tasks were not found');
    }
    return {
      tasks: result.rows.map(toTaskDto),
      updatedCount: result.updatedCount,
      nextOccurrences: result.nextOccurrences.map(toTaskDto),
    };
  },

  async bulkTrash(
    userId: string,
    taskIds: string[],
    recurrenceScope: RecurrenceScope = 'occurrence',
    now: Date = nowUtc(),
  ): Promise<BulkTrashTasksResponseDto> {
    const uniqueIds = normalizeBulkTaskIds(taskIds);
    const result = await taskRepository.softDeleteMany(userId, uniqueIds, recurrenceScope, now);
    if (result.status === 'not_found') {
      throw new NotFoundError('One or more tasks were not found');
    }
    return {
      trashedIds: result.trashedIds,
      count: result.trashedIds.length,
      expiresAt: getTrashExpiresAt(now).toISOString(),
      recurrenceScope: result.recurrenceScope,
      stoppedRuleIds: result.stoppedRuleIds,
      spawnedOccurrenceIds: result.spawnedOccurrenceIds,
    };
  },

  async bulkRestore(
    userId: string,
    taskIds: string[],
    options: { reactivateRuleIds?: string[]; revertSpawnedTaskIds?: string[] } = {},
    now: Date = nowUtc(),
  ): Promise<BulkRestoreTasksResponseDto> {
    const uniqueIds = normalizeBulkTaskIds(taskIds);
    const cutoff = getTrashCutoffDate(now);
    const result = await taskRepository.restoreMany(userId, uniqueIds, cutoff, now, options);
    if (result.status === 'not_found') {
      throw new NotFoundError('One or more tasks were not found');
    }
    const dtos = result.rows.map(toTaskDto);
    return {
      tasks: dtos,
      count: dtos.length,
    };
  },
};
