import { z } from 'zod';
import {
  MAX_TAG_NAME_LENGTH,
  MAX_TAGS_PER_TASK,
  organizationColorKeySchema,
} from './organization.schema';

export const tagIdSchema = z.string().uuid('Invalid tag ID format');

export const createTagSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'Tag name is required')
    .max(MAX_TAG_NAME_LENGTH, `Tag name must be at most ${MAX_TAG_NAME_LENGTH} characters`),
  colorKey: organizationColorKeySchema.default('sky'),
});

export type CreateTagInput = z.infer<typeof createTagSchema>;
export type CreateTagFormInput = z.input<typeof createTagSchema>;

export const updateTagSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, 'Tag name cannot be empty')
      .max(MAX_TAG_NAME_LENGTH, `Tag name must be at most ${MAX_TAG_NAME_LENGTH} characters`)
      .optional(),
    colorKey: organizationColorKeySchema.optional(),
  })
  .refine((data) => data.name !== undefined || data.colorKey !== undefined, {
    message: 'At least one field must be provided to update',
  });

export type UpdateTagInput = z.infer<typeof updateTagSchema>;

export const taskTagIdsSchema = z
  .array(tagIdSchema)
  .transform((ids) => Array.from(new Set(ids)))
  .refine((ids) => ids.length <= MAX_TAGS_PER_TASK, {
    message: `A task can have at most ${MAX_TAGS_PER_TASK} tags`,
  });

export const assignTaskTagsSchema = z.object({
  tagIds: z
    .array(tagIdSchema)
    .min(1, 'At least one tag ID is required')
    .transform((ids) => Array.from(new Set(ids)))
    .refine((ids) => ids.length <= MAX_TAGS_PER_TASK, {
      message: `A task can have at most ${MAX_TAGS_PER_TASK} tags`,
    }),
});

export type AssignTaskTagsInput = z.infer<typeof assignTaskTagsSchema>;

export interface TagSummaryDto {
  id: string;
  name: string;
  colorKey: z.infer<typeof organizationColorKeySchema>;
}

export interface TagDto extends TagSummaryDto {
  userId: string;
  taskCount: number;
  createdAt: string;
}
