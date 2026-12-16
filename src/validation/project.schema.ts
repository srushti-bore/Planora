import { z } from 'zod';
import { MAX_PROJECT_NAME_LENGTH, organizationColorKeySchema } from './organization.schema';

export const projectIdSchema = z.string().uuid('Invalid project ID format');

export const createProjectSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'Project name is required')
    .max(
      MAX_PROJECT_NAME_LENGTH,
      `Project name must be at most ${MAX_PROJECT_NAME_LENGTH} characters`,
    ),
  colorKey: organizationColorKeySchema.default('slate'),
});

export type CreateProjectInput = z.infer<typeof createProjectSchema>;
export type CreateProjectFormInput = z.input<typeof createProjectSchema>;

export const updateProjectSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, 'Project name cannot be empty')
      .max(
        MAX_PROJECT_NAME_LENGTH,
        `Project name must be at most ${MAX_PROJECT_NAME_LENGTH} characters`,
      )
      .optional(),
    colorKey: organizationColorKeySchema.optional(),
    archived: z.boolean().optional(),
  })
  .refine(
    (data) => data.name !== undefined || data.colorKey !== undefined || data.archived !== undefined,
    { message: 'At least one field must be provided to update' },
  );

export type UpdateProjectInput = z.infer<typeof updateProjectSchema>;

export const listProjectsQuerySchema = z.object({
  status: z.enum(['active', 'archived', 'all']).default('active'),
});

export type ListProjectsQuery = z.infer<typeof listProjectsQuerySchema>;

export const deleteProjectQuerySchema = z
  .object({
    mode: z.enum(['unassign', 'reassign']).default('unassign'),
    targetProjectId: projectIdSchema.optional(),
  })
  .refine((data) => data.mode !== 'reassign' || data.targetProjectId !== undefined, {
    message: 'targetProjectId is required when mode is reassign',
  });

export type DeleteProjectQuery = z.infer<typeof deleteProjectQuerySchema>;

export interface ProjectSummaryDto {
  id: string;
  name: string;
  colorKey: z.infer<typeof organizationColorKeySchema>;
  archived: boolean;
}

export interface ProjectDto extends ProjectSummaryDto {
  userId: string;
  taskCount: number;
  createdAt: string;
  updatedAt: string;
}
