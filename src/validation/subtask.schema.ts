import { z } from 'zod';

export const MAX_SUBTASKS_PER_TASK = 50;
export const MAX_SUBTASK_TITLE_LENGTH = 200;

export const subtaskIdSchema = z.string().uuid('Invalid subtask ID format');

export const createSubtaskSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, 'Subtask title is required')
    .max(
      MAX_SUBTASK_TITLE_LENGTH,
      `Subtask title must be at most ${MAX_SUBTASK_TITLE_LENGTH} characters`,
    ),
});

export type CreateSubtaskInput = z.infer<typeof createSubtaskSchema>;
export type CreateSubtaskFormInput = z.input<typeof createSubtaskSchema>;

export const updateSubtaskSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(1, 'Subtask title cannot be empty')
      .max(
        MAX_SUBTASK_TITLE_LENGTH,
        `Subtask title must be at most ${MAX_SUBTASK_TITLE_LENGTH} characters`,
      )
      .optional(),
    completed: z.boolean().optional(),
  })
  .refine((data) => data.title !== undefined || data.completed !== undefined, {
    message: 'At least one field must be provided to update',
  });

export type UpdateSubtaskInput = z.infer<typeof updateSubtaskSchema>;

export interface SubtaskSummaryDto {
  total: number;
  completed: number;
}

export interface SubtaskDto {
  id: string;
  taskId: string;
  userId: string;
  title: string;
  completed: boolean;
  position: number;
  createdAt: string;
  updatedAt: string;
}
