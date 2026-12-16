import {
  organizationColorKeySchema,
  type OrganizationColorKey,
} from '@/validation/organization.schema';
import type { ProjectRow } from '@/db/schema';
import { ConflictError, NotFoundError, ValidationError } from '@/lib/errors';
import { projectRepository, type ProjectWithCountRow } from '@/repositories/project.repository';
import type {
  CreateProjectInput,
  DeleteProjectQuery,
  ListProjectsQuery,
  ProjectDto,
  ProjectSummaryDto,
  UpdateProjectInput,
} from '@/validation/project.schema';

function isPgUniqueViolation(err: unknown): boolean {
  if (typeof err !== 'object' || err === null) {
    return false;
  }
  const pgCode = (err as { code?: unknown }).code;
  const causeCode = (err as { cause?: { code?: unknown } }).cause?.code;
  return pgCode === '23505' || causeCode === '23505';
}

function normalizeColorKey(raw: string): OrganizationColorKey {
  const parsed = organizationColorKeySchema.safeParse(raw);
  return parsed.success ? parsed.data : 'slate';
}

export function toProjectSummaryDto(row: ProjectRow): ProjectSummaryDto {
  return {
    id: row.id,
    name: row.name,
    colorKey: normalizeColorKey(row.colorKey),
    archived: row.archived,
  };
}

export function toProjectDto({ project, taskCount }: ProjectWithCountRow): ProjectDto {
  return {
    ...toProjectSummaryDto(project),
    userId: project.userId,
    taskCount,
    createdAt: project.createdAt.toISOString(),
    updatedAt: project.updatedAt.toISOString(),
  };
}

export const projectService = {
  async create(userId: string, input: CreateProjectInput): Promise<ProjectDto> {
    const existing = await projectRepository.findByNameCaseInsensitive(userId, input.name);
    if (existing) {
      throw new ConflictError(`Project "${input.name}" already exists`);
    }

    try {
      const created = await projectRepository.create(userId, input);
      return toProjectDto(created);
    } catch (err) {
      if (isPgUniqueViolation(err)) {
        throw new ConflictError(`Project "${input.name}" already exists`);
      }
      throw err;
    }
  },

  async list(userId: string, query: ListProjectsQuery): Promise<ProjectDto[]> {
    const rows = await projectRepository.list(userId, query);
    return rows.map(toProjectDto);
  },

  async getById(userId: string, id: string): Promise<ProjectDto> {
    const row = await projectRepository.findById(userId, id);
    if (!row) {
      throw new NotFoundError('Project not found');
    }
    return toProjectDto(row);
  },

  async update(userId: string, id: string, input: UpdateProjectInput): Promise<ProjectDto> {
    if (input.name !== undefined) {
      const duplicate = await projectRepository.findByNameCaseInsensitive(userId, input.name, id);
      if (duplicate) {
        throw new ConflictError(`Project "${input.name}" already exists`);
      }
    }

    try {
      const updated = await projectRepository.update(userId, id, input);
      if (!updated) {
        throw new NotFoundError('Project not found');
      }
      return toProjectDto(updated);
    } catch (err) {
      if (isPgUniqueViolation(err)) {
        throw new ConflictError(`Project "${input.name ?? ''}" already exists`);
      }
      throw err;
    }
  },

  async delete(userId: string, id: string, query: DeleteProjectQuery): Promise<void> {
    const result = await projectRepository.delete(userId, id, query);
    if (result.status === 'same_target') {
      throw new ValidationError('Target project must be different from the project being deleted');
    }
    if (result.status === 'project_not_found') {
      throw new NotFoundError('Project not found');
    }
    if (result.status === 'target_not_found') {
      throw new NotFoundError('Target project not found');
    }
  },
};
