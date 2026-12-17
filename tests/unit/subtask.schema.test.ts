import { describe, expect, it } from 'vitest';
import {
  createSubtaskSchema,
  MAX_SUBTASK_TITLE_LENGTH,
  subtaskIdSchema,
  updateSubtaskSchema,
} from '@/validation/subtask.schema';

describe('Subtask Zod validation schemas (FR-EXT-002)', () => {
  it('validates createSubtaskSchema and trims whitespace', () => {
    expect(createSubtaskSchema.parse({ title: '  Draft schema  ' })).toEqual({
      title: 'Draft schema',
    });
  });

  it('rejects empty and >200 char subtask titles', () => {
    expect(createSubtaskSchema.safeParse({ title: '   ' }).success).toBe(false);
    expect(
      createSubtaskSchema.safeParse({ title: 'a'.repeat(MAX_SUBTASK_TITLE_LENGTH + 1) }).success,
    ).toBe(false);
  });

  it('validates updateSubtaskSchema partial payloads and rejects empty object', () => {
    expect(updateSubtaskSchema.safeParse({}).success).toBe(false);
    expect(updateSubtaskSchema.parse({ title: '  Updated step  ' })).toEqual({
      title: 'Updated step',
    });
    expect(updateSubtaskSchema.parse({ completed: true })).toEqual({ completed: true });
    expect(updateSubtaskSchema.safeParse({ title: '   ' }).success).toBe(false);
  });

  it('validates subtaskIdSchema UUID format', () => {
    expect(subtaskIdSchema.safeParse('not-a-uuid').success).toBe(false);
    expect(subtaskIdSchema.safeParse('423e4567-e89b-42d3-a456-426614174000').success).toBe(true);
  });
});
