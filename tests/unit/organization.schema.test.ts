import { describe, expect, it } from 'vitest';
import { MAX_TAGS_PER_TASK } from '@/validation/organization.schema';
import {
  createProjectSchema,
  deleteProjectQuerySchema,
  listProjectsQuerySchema,
  updateProjectSchema,
} from '@/validation/project.schema';
import { assignTaskTagsSchema, createTagSchema, updateTagSchema } from '@/validation/tag.schema';
import { createTaskSchema, listTasksQuerySchema, updateTaskSchema } from '@/validation/task.schema';

function makeUuid(index: number): string {
  const hex = index.toString(16).padStart(12, '0');
  return `123e4567-e89b-42d3-a456-${hex}`;
}

describe('Project, Tag, and Task association Zod schemas (FR-EXT-001, D-045)', () => {
  it('validates createProjectSchema, updateProjectSchema, and deleteProjectQuerySchema', () => {
    expect(createProjectSchema.parse({ name: '  Work  ' })).toEqual({
      name: 'Work',
      colorKey: 'slate',
    });
    expect(createProjectSchema.safeParse({ name: '   ' }).success).toBe(false);
    expect(createProjectSchema.safeParse({ name: 'a'.repeat(81) }).success).toBe(false);
    expect(createProjectSchema.safeParse({ name: 'Valid', colorKey: 'green' }).success).toBe(false);

    expect(updateProjectSchema.safeParse({}).success).toBe(false);
    expect(updateProjectSchema.parse({ archived: true })).toEqual({ archived: true });

    expect(listProjectsQuerySchema.parse({})).toEqual({ status: 'active' });
    expect(deleteProjectQuerySchema.parse({})).toEqual({ mode: 'unassign' });
    expect(deleteProjectQuerySchema.safeParse({ mode: 'reassign' }).success).toBe(false);
    expect(
      deleteProjectQuerySchema.safeParse({ mode: 'reassign', targetProjectId: makeUuid(1) })
        .success,
    ).toBe(true);
  });

  it('validates createTagSchema, updateTagSchema, and deduplicates tagIds', () => {
    expect(createTagSchema.parse({ name: '  urgent ' })).toEqual({
      name: 'urgent',
      colorKey: 'sky',
    });
    expect(createTagSchema.safeParse({ name: '' }).success).toBe(false);
    expect(createTagSchema.safeParse({ name: 'x'.repeat(41) }).success).toBe(false);
    expect(updateTagSchema.safeParse({}).success).toBe(false);

    const dupId = makeUuid(1);
    const parsedAssign = assignTaskTagsSchema.parse({ tagIds: [dupId, dupId] });
    expect(parsedAssign.tagIds).toEqual([dupId]);
    expect(assignTaskTagsSchema.safeParse({ tagIds: [] }).success).toBe(false);
  });

  it('enforces MAX_TAGS_PER_TASK = 20 on task schemas and validates project/tag filters', () => {
    const twentyIds = Array.from({ length: MAX_TAGS_PER_TASK }, (_, i) => makeUuid(i + 1));
    const twentyOneIds = Array.from({ length: MAX_TAGS_PER_TASK + 1 }, (_, i) => makeUuid(i + 1));

    expect(createTaskSchema.safeParse({ title: 'Twenty tags', tagIds: twentyIds }).success).toBe(
      true,
    );
    expect(createTaskSchema.safeParse({ title: 'Too many', tagIds: twentyOneIds }).success).toBe(
      false,
    );
    expect(updateTaskSchema.safeParse({ tagIds: twentyOneIds }).success).toBe(false);

    expect(
      listTasksQuerySchema.parse({ projectId: 'unassigned', tagId: makeUuid(1) }),
    ).toMatchObject({
      projectId: 'unassigned',
      tagId: makeUuid(1),
    });
    expect(listTasksQuerySchema.safeParse({ projectId: 'bad-id' }).success).toBe(false);
  });
});
