import { describe, expect, it } from 'vitest';
import {
  createTaskSchema,
  listTasksQuerySchema,
  taskIdSchema,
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
});
