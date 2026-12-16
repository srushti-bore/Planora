import { z } from 'zod';

export const taskPrioritySchema = z.enum(['LOW', 'MEDIUM', 'HIGH']);
export type TaskPriority = z.infer<typeof taskPrioritySchema>;

export const taskStatusFilterSchema = z.enum(['all', 'pending', 'completed']);
export type TaskStatusFilter = z.infer<typeof taskStatusFilterSchema>;

export const taskSortBySchema = z.enum(['dueDate', 'priority', 'createdAt']);
export type TaskSortBy = z.infer<typeof taskSortBySchema>;

export const taskSortOrderSchema = z.enum(['asc', 'desc']);
export type TaskSortOrder = z.infer<typeof taskSortOrderSchema>;

export const taskIdSchema = z.string().uuid('Invalid task ID format');

const isoDateTimeSchema = z
  .string()
  .datetime({ offset: true, message: 'Due date must be a valid ISO 8601 datetime' });

export const createTaskSchema = z.object({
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
});

export type CreateTaskInput = z.infer<typeof createTaskSchema>;
export type CreateTaskFormInput = z.input<typeof createTaskSchema>;

export const updateTaskSchema = z
  .object({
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
  })
  .refine(
    (data) =>
      data.title !== undefined ||
      data.description !== undefined ||
      data.dueDate !== undefined ||
      data.priority !== undefined ||
      data.completed !== undefined,
    { message: 'At least one field must be provided to update' },
  );

export type UpdateTaskInput = z.infer<typeof updateTaskSchema>;

export const listTasksQuerySchema = z.object({
  status: taskStatusFilterSchema.default('all'),
  priority: taskPrioritySchema.optional(),
  dueBefore: isoDateTimeSchema.optional(),
  dueAfter: isoDateTimeSchema.optional(),
  search: z.string().trim().max(200, 'Search query must be at most 200 characters').optional(),
  sortBy: taskSortBySchema.default('createdAt'),
  sortOrder: taskSortOrderSchema.default('desc'),
  limit: z.coerce.number().int().min(1).max(1000).optional(),
});

export type ListTasksQuery = z.infer<typeof listTasksQuerySchema>;

export const listTrashQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(1000).optional(),
});

export type ListTrashQuery = z.infer<typeof listTrashQuerySchema>;

export interface TaskDto {
  id: string;
  userId: string;
  title: string;
  description: string | null;
  completed: boolean;
  dueDate: string | null;
  priority: TaskPriority;
  createdAt: string;
  updatedAt: string;
}

export interface TrashedTaskDto extends TaskDto {
  deletedAt: string;
  expiresAt: string;
  daysRemaining: number;
}
