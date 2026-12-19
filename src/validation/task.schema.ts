import { z } from 'zod';
import { projectIdSchema, type ProjectSummaryDto } from './project.schema';
import {
  recurrenceIdSchema,
  recurrenceRuleInputSchema,
  recurrenceScopeSchema,
  type RecurrenceScope,
  type TaskRecurrenceSummaryDto,
} from './recurrence.schema';
import type { SubtaskSummaryDto } from './subtask.schema';
import { tagIdSchema, taskTagIdsSchema, type TagSummaryDto } from './tag.schema';

export const taskPrioritySchema = z.enum(['LOW', 'MEDIUM', 'HIGH']);
export type TaskPriority = z.infer<typeof taskPrioritySchema>;

export const taskStatusFilterSchema = z.enum(['all', 'pending', 'completed']);
export type TaskStatusFilter = z.infer<typeof taskStatusFilterSchema>;

export const taskSortBySchema = z.enum(['dueDate', 'priority', 'createdAt']);
export type TaskSortBy = z.infer<typeof taskSortBySchema>;

export const taskSortOrderSchema = z.enum(['asc', 'desc']);
export type TaskSortOrder = z.infer<typeof taskSortOrderSchema>;

export const UPCOMING_HORIZON_DAYS = 14;
export const MAX_CALENDAR_RANGE_DAYS = 42;
export const MAX_BULK_BATCH = 100;

export const taskIdSchema = z.string().uuid('Invalid task ID format');

const isoDateTimeSchema = z
  .string()
  .datetime({ offset: true, message: 'Due date must be a valid ISO 8601 datetime' });

export const createTaskSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(1, 'Title is required')
      .max(200, 'Title must be at most 200 characters'),
    description: z
      .string()
      .trim()
      .max(2000, 'Description must be at most 2000 characters')
      .nullable()
      .optional(),
    dueDate: isoDateTimeSchema.nullable().optional(),
    priority: taskPrioritySchema.default('MEDIUM'),
    projectId: projectIdSchema.nullable().optional(),
    tagIds: taskTagIdsSchema.optional(),
    recurrence: recurrenceRuleInputSchema.nullable().optional(),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (data.recurrence && !data.dueDate) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['dueDate'],
        message: 'Recurring tasks require a due date',
      });
    }
  });

export type CreateTaskInput = z.infer<typeof createTaskSchema>;
export type CreateTaskFormInput = z.input<typeof createTaskSchema>;

const updateTaskFieldShape = {
  title: z
    .string()
    .trim()
    .min(1, 'Title cannot be empty')
    .max(200, 'Title must be at most 200 characters')
    .optional(),
  description: z
    .string()
    .trim()
    .max(2000, 'Description must be at most 2000 characters')
    .nullable()
    .optional(),
  dueDate: isoDateTimeSchema.nullable().optional(),
  priority: taskPrioritySchema.optional(),
  completed: z.boolean().optional(),
  projectId: projectIdSchema.nullable().optional(),
  tagIds: taskTagIdsSchema.optional(),
  editScope: recurrenceScopeSchema.optional(),
  recurrence: recurrenceRuleInputSchema.nullable().optional(),
};

function validateUpdateTaskFields(
  data: {
    title?: string;
    description?: string | null;
    dueDate?: string | null;
    priority?: TaskPriority;
    completed?: boolean;
    projectId?: string | null;
    tagIds?: string[];
    recurrence?: unknown;
  },
  ctx: z.RefinementCtx,
): void {
  const hasField =
    data.title !== undefined ||
    data.description !== undefined ||
    data.dueDate !== undefined ||
    data.priority !== undefined ||
    data.completed !== undefined ||
    data.projectId !== undefined ||
    data.tagIds !== undefined ||
    data.recurrence !== undefined;

  if (!hasField) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'At least one field must be provided to update',
    });
  }

  if (data.recurrence && data.dueDate === null) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['dueDate'],
      message: 'Recurring tasks require a due date',
    });
  }
}

export const updateTaskSchema = z
  .object(updateTaskFieldShape)
  .strict()
  .superRefine(validateUpdateTaskFields);

export const updateTaskToolSchema = z
  .object({
    id: taskIdSchema,
    ...updateTaskFieldShape,
  })
  .strict()
  .superRefine(validateUpdateTaskFields);

export type UpdateTaskInput = z.infer<typeof updateTaskSchema>;

export const listTasksQuerySchema = z
  .object({
    status: taskStatusFilterSchema.default('all'),
    priority: taskPrioritySchema.optional(),
    projectId: z.union([z.literal('unassigned'), projectIdSchema]).optional(),
    tagId: tagIdSchema.optional(),
    dueBefore: isoDateTimeSchema.optional(),
    dueAfter: isoDateTimeSchema.optional(),
    calendar: z.enum(['true', 'false']).optional(),
    search: z.string().trim().max(200, 'Search query must be at most 200 characters').optional(),
    sortBy: taskSortBySchema.default('createdAt'),
    sortOrder: taskSortOrderSchema.default('desc'),
    limit: z.coerce.number().int().min(1).max(1000).optional(),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (data.calendar === 'true') {
      if (!data.dueAfter || !data.dueBefore) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['dueAfter'],
          message: 'Calendar queries require both dueAfter and dueBefore bounds',
        });
        return;
      }

      const startMs = Date.parse(data.dueAfter);
      const endMs = Date.parse(data.dueBefore);
      if (endMs < startMs) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['dueBefore'],
          message: 'Calendar end bound must not precede start bound',
        });
        return;
      }

      // Allow up to 2 hours over 42 * 24h for DST fall-back transitions across the 6-week window.
      const maxSpanMs = MAX_CALENDAR_RANGE_DAYS * 24 * 60 * 60 * 1000 + 2 * 60 * 60 * 1000;
      if (endMs - startMs > maxSpanMs) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['dueBefore'],
          message: `Calendar query range must not exceed ${MAX_CALENDAR_RANGE_DAYS} days`,
        });
      }
    }
  });

export type ListTasksQuery = z.infer<typeof listTasksQuerySchema>;

export const listTrashQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(1000).optional(),
});

export type ListTrashQuery = z.infer<typeof listTrashQuerySchema>;

export const upcomingTasksQuerySchema = z
  .object({
    includeCompleted: z
      .enum(['true', 'false'])
      .optional()
      .transform((value) => value === 'true'),
    projectId: z.union([z.literal('unassigned'), projectIdSchema]).optional(),
    tagId: tagIdSchema.optional(),
  })
  .strict();

export type UpcomingTasksQuery = z.infer<typeof upcomingTasksQuerySchema>;

export const bulkTaskIdsSchema = z
  .object({
    taskIds: z
      .array(taskIdSchema)
      .min(1, 'Select at least one task')
      .max(MAX_BULK_BATCH, `Cannot process more than ${MAX_BULK_BATCH} tasks in a single request`),
  })
  .strict();

export type BulkTaskIdsInput = z.infer<typeof bulkTaskIdsSchema>;

export const bulkTrashTasksSchema = z
  .object({
    taskIds: z
      .array(taskIdSchema)
      .min(1, 'Select at least one task')
      .max(MAX_BULK_BATCH, `Cannot process more than ${MAX_BULK_BATCH} tasks in a single request`),
    recurrenceScope: recurrenceScopeSchema.optional(),
  })
  .strict();

export type BulkTrashTasksInput = z.infer<typeof bulkTrashTasksSchema>;

export const bulkRestoreTasksSchema = z
  .object({
    taskIds: z
      .array(taskIdSchema)
      .min(1, 'Select at least one task')
      .max(MAX_BULK_BATCH, `Cannot process more than ${MAX_BULK_BATCH} tasks in a single request`),
    reactivateRuleIds: z.array(recurrenceIdSchema).max(MAX_BULK_BATCH).optional(),
    revertSpawnedTaskIds: z.array(taskIdSchema).max(MAX_BULK_BATCH).optional(),
  })
  .strict();

export type BulkRestoreTasksInput = z.infer<typeof bulkRestoreTasksSchema>;

export interface TaskDto {
  id: string;
  userId: string;
  title: string;
  description: string | null;
  completed: boolean;
  dueDate: string | null;
  priority: TaskPriority;
  projectId: string | null;
  project: ProjectSummaryDto | null;
  tags: TagSummaryDto[];
  subtaskSummary: SubtaskSummaryDto;
  recurrence: TaskRecurrenceSummaryDto | null;
  createdAt: string;
  updatedAt: string;
}

export interface TrashedTaskDto extends TaskDto {
  deletedAt: string;
  expiresAt: string;
  daysRemaining: number;
}

export interface CompleteTaskResponseDto {
  task: TaskDto;
  nextOccurrence: TaskDto | null;
}

export interface SkipTaskResponseDto {
  skippedTask: TaskDto;
  nextTask: TaskDto | null;
}

export interface TodayTasksResponseDto {
  meta: {
    timeZone: string;
    todayDateKey: string;
  };
  overdue: TaskDto[];
  today: TaskDto[];
  undated: TaskDto[];
}

export interface UpcomingDayGroupDto {
  dateKey: string;
  label: string;
  tasks: TaskDto[];
}

export interface UpcomingTasksResponseDto {
  meta: {
    timeZone: string;
    startDateKey: string;
    endDateKey: string;
    days: number;
  };
  groups: UpcomingDayGroupDto[];
}

export interface BulkCompleteTasksResponseDto {
  tasks: TaskDto[];
  updatedCount: number;
  nextOccurrences: TaskDto[];
}

export interface BulkTrashTasksResponseDto {
  trashedIds: string[];
  count: number;
  expiresAt: string;
  recurrenceScope: RecurrenceScope;
  stoppedRuleIds: string[];
  spawnedOccurrenceIds: string[];
}

export interface BulkRestoreTasksResponseDto {
  tasks: TaskDto[];
  count: number;
}
