import {
  organizationColorKeySchema,
  type OrganizationColorKey,
} from '@/validation/organization.schema';
import type { TagRow } from '@/db/schema';
import { ConflictError, NotFoundError } from '@/lib/errors';
import { tagRepository, type TagWithCountRow } from '@/repositories/tag.repository';
import type {
  CreateTagInput,
  TagDto,
  TagSummaryDto,
  UpdateTagInput,
} from '@/validation/tag.schema';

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
  return parsed.success ? parsed.data : 'sky';
}

export function toTagSummaryDto(row: TagRow): TagSummaryDto {
  return {
    id: row.id,
    name: row.name,
    colorKey: normalizeColorKey(row.colorKey),
  };
}

export function toTagDto({ tag, taskCount }: TagWithCountRow): TagDto {
  return {
    ...toTagSummaryDto(tag),
    userId: tag.userId,
    taskCount,
    createdAt: tag.createdAt.toISOString(),
  };
}

export const tagService = {
  async create(userId: string, input: CreateTagInput): Promise<TagDto> {
    const existing = await tagRepository.findByNameCaseInsensitive(userId, input.name);
    if (existing) {
      throw new ConflictError(`Tag "${input.name}" already exists`);
    }

    try {
      const created = await tagRepository.create(userId, input);
      return toTagDto(created);
    } catch (err) {
      if (isPgUniqueViolation(err)) {
        throw new ConflictError(`Tag "${input.name}" already exists`);
      }
      throw err;
    }
  },

  async list(userId: string): Promise<TagDto[]> {
    const rows = await tagRepository.list(userId);
    return rows.map(toTagDto);
  },

  async getById(userId: string, id: string): Promise<TagDto> {
    const row = await tagRepository.findById(userId, id);
    if (!row) {
      throw new NotFoundError('Tag not found');
    }
    return toTagDto(row);
  },

  async update(userId: string, id: string, input: UpdateTagInput): Promise<TagDto> {
    if (input.name !== undefined) {
      const duplicate = await tagRepository.findByNameCaseInsensitive(userId, input.name, id);
      if (duplicate) {
        throw new ConflictError(`Tag "${input.name}" already exists`);
      }
    }

    try {
      const updated = await tagRepository.update(userId, id, input);
      if (!updated) {
        throw new NotFoundError('Tag not found');
      }
      return toTagDto(updated);
    } catch (err) {
      if (isPgUniqueViolation(err)) {
        throw new ConflictError(`Tag "${input.name ?? ''}" already exists`);
      }
      throw err;
    }
  },

  async delete(userId: string, id: string): Promise<void> {
    const deleted = await tagRepository.delete(userId, id);
    if (!deleted) {
      throw new NotFoundError('Tag not found');
    }
  },
};
