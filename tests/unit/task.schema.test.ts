import { describe, expect, it } from 'vitest';
import {
  MAX_BULK_BATCH,
  UPCOMING_HORIZON_DAYS,
  bulkTaskIdsSchema,
  createTaskSchema,
  listTasksQuerySchema,
  listTrashQuerySchema,
  taskIdSchema,
  upcomingTasksQuerySchema,
  updateTaskSchema,
} from '@/validation/task.schema';

describe('Task Zod validation schemas (FR-TASK-008)', () => {
  it('validates createTaskSchema defaults and trims strings', () => {
    const parsed = createTaskSchema.parse({ title: '  Buy milk  ' });
    expect(parsed).toEqual({
      title: 'Buy milk',
      priority: 'MEDIUM',
    });
  });

  it('rejects empty title, >200 char title, and >2000 char description', () => {
    expect(createTaskSchema.safeParse({ title: '   ' }).success).toBe(false);
    expect(createTaskSchema.safeParse({ title: 'a'.repeat(201) }).success).toBe(false);
    expect(
      createTaskSchema.safeParse({ title: 'Valid', description: 'b'.repeat(2001) }).success,
    ).toBe(false);
  });

  it('rejects invalid ISO dueDate and empty updateTaskSchema payloads', () => {
    expect(createTaskSchema.safeParse({ title: 'Test', dueDate: 'tomorrow' }).success).toBe(false);
    expect(updateTaskSchema.safeParse({}).success).toBe(false);
    expect(updateTaskSchema.safeParse({ dueDate: null }).success).toBe(true);
  });

  it('validates taskIdSchema and listTasksQuerySchema defaults', () => {
    expect(taskIdSchema.safeParse('not-a-uuid').success).toBe(false);
    expect(taskIdSchema.safeParse('123e4567-e89b-42d3-a456-426614174000').success).toBe(true);

    const query = listTasksQuerySchema.parse({});
    expect(query).toEqual({
      status: 'all',
      sortBy: 'createdAt',
      sortOrder: 'desc',
    });
  });

  it('validates listTrashQuerySchema bounds (FR-EXT-005)', () => {
    expect(listTrashQuerySchema.parse({})).toEqual({});
    expect(listTrashQuerySchema.parse({ limit: '50' })).toEqual({ limit: 50 });
    expect(listTrashQuerySchema.safeParse({ limit: 0 }).success).toBe(false);
    expect(listTrashQuerySchema.safeParse({ limit: 1001 }).success).toBe(false);
  });

  it('enforces fixed 14-day horizon and strict upcomingTasksQuerySchema (FR-EXT-003, PO-1B-EDGE-07)', () => {
    expect(UPCOMING_HORIZON_DAYS).toBe(14);
    expect(upcomingTasksQuerySchema.parse({})).toEqual({ includeCompleted: false });
    expect(
      upcomingTasksQuerySchema.parse({
        includeCompleted: 'true',
        projectId: 'unassigned',
        tagId: '123e4567-e89b-42d3-a456-426614174000',
      }),
    ).toEqual({
      includeCompleted: true,
      projectId: 'unassigned',
      tagId: '123e4567-e89b-42d3-a456-426614174000',
    });

    // Reject horizon expansion / unknown params
    expect(upcomingTasksQuerySchema.safeParse({ days: '15' }).success).toBe(false);
    expect(upcomingTasksQuerySchema.safeParse({ days: '30' }).success).toBe(false);
    expect(upcomingTasksQuerySchema.safeParse({ includeCompleted: 'yes' }).success).toBe(false);
  });

  it('validates bulkTaskIdsSchema bounds, UUIDs, duplicates, and strict shape (FR-EXT-004, PO-1B-EDGE-07)', () => {
    expect(MAX_BULK_BATCH).toBe(100);
    const id = '123e4567-e89b-42d3-a456-426614174000';

    expect(bulkTaskIdsSchema.parse({ taskIds: [id] })).toEqual({ taskIds: [id] });
    expect(
      bulkTaskIdsSchema.parse({
        taskIds: Array.from(
          { length: 100 },
          (_, i) => `123e4567-e89b-42d3-a456-${String(i).padStart(12, '0')}`,
        ),
      }).taskIds,
    ).toHaveLength(100);

    // Reject empty array, >100 items (even duplicates), invalid UUID, and extra keys
    expect(bulkTaskIdsSchema.safeParse({ taskIds: [] }).success).toBe(false);
    expect(bulkTaskIdsSchema.safeParse({ taskIds: Array(101).fill(id) }).success).toBe(false);
    expect(bulkTaskIdsSchema.safeParse({ taskIds: ['not-a-uuid'] }).success).toBe(false);
    expect(bulkTaskIdsSchema.safeParse({ taskIds: [id], forceDelete: true }).success).toBe(false);
  });
});
