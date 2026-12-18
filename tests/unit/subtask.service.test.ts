import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SubtaskRow, TaskRow } from '@/db/schema';
import { NotFoundError, ValidationError } from '@/lib/errors';
import { subtaskRepository } from '@/repositories/subtask.repository';
import type { EnrichedTaskRow } from '@/repositories/task.repository';
import { subtaskService } from '@/services/subtask.service';
import { MAX_SUBTASKS_PER_TASK } from '@/validation/subtask.schema';

const NOW = new Date('2026-12-17T10:00:00.000Z');

function makeTaskRow(overrides: Partial<TaskRow> = {}): TaskRow {
  return {
    id: '123e4567-e89b-42d3-a456-426614174000',
    userId: 'local-user',
    title: 'Parent task',
    description: null,
    completed: false,
    dueDate: null,
    priority: 'MEDIUM',
    projectId: null,
    recurrenceRuleId: null,
    occurrenceIndex: null,
    occurrenceStatus: null,
    deletedAt: null,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

function makeEnrichedTask(
  overrides: Partial<TaskRow> = {},
  subtaskSummary = { total: 1, completed: 0 },
): EnrichedTaskRow {
  return {
    task: makeTaskRow(overrides),
    project: null,
    tags: [],
    subtaskSummary,
    recurrenceRule: null,
  };
}

function makeSubtaskRow(overrides: Partial<SubtaskRow> = {}): SubtaskRow {
  return {
    id: '423e4567-e89b-42d3-a456-426614174000',
    taskId: '123e4567-e89b-42d3-a456-426614174000',
    userId: 'local-user',
    title: 'Step 1',
    completed: false,
    position: 0,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

describe('subtaskService unit tests (FR-EXT-002, D-046, PO-1B-EDGE-05)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('lists ordered subtasks and serialized parent task or throws NotFoundError', async () => {
    const task = makeEnrichedTask({}, { total: 2, completed: 1 });
    const s1 = makeSubtaskRow({ position: 0, completed: true });
    const s2 = makeSubtaskRow({
      id: '523e4567-e89b-42d3-a456-426614174000',
      title: 'Step 2',
      position: 1,
    });

    vi.spyOn(subtaskRepository, 'list')
      .mockResolvedValueOnce({ task, subtasks: [s1, s2] })
      .mockResolvedValueOnce(null);

    const listed = await subtaskService.list('local-user', task.task.id);
    expect(listed.task.subtaskSummary).toEqual({ total: 2, completed: 1 });
    expect(listed.subtasks).toHaveLength(2);
    expect(listed.subtasks[0]?.createdAt).toBe('2026-12-17T10:00:00.000Z');

    await expect(subtaskService.list('other-user', task.task.id)).rejects.toBeInstanceOf(
      NotFoundError,
    );
  });

  it('creates a subtask, rejects missing parent (404), and enforces 50-subtask limit (400)', async () => {
    const task = makeEnrichedTask({}, { total: 1, completed: 0 });
    const subtask = makeSubtaskRow();

    vi.spyOn(subtaskRepository, 'create')
      .mockResolvedValueOnce({ status: 'created', subtask, task })
      .mockResolvedValueOnce({ status: 'task_not_found' })
      .mockResolvedValueOnce({ status: 'limit_exceeded' });

    const created = await subtaskService.create('local-user', task.task.id, { title: 'Step 1' });
    expect(created.subtask.title).toBe('Step 1');
    expect(created.task.subtaskSummary).toEqual({ total: 1, completed: 0 });

    await expect(
      subtaskService.create('other-user', task.task.id, { title: 'Foreign' }),
    ).rejects.toBeInstanceOf(NotFoundError);

    await expect(
      subtaskService.create('local-user', task.task.id, { title: '51st step' }),
    ).rejects.toThrowError(
      new ValidationError(`A task can have at most ${MAX_SUBTASKS_PER_TASK} subtasks`),
    );
  });

  it('updates subtask completion, preserves auto-completed parent, and keeps parent completed on reopen (PO-1B-EDGE-05)', async () => {
    const completedParent = makeEnrichedTask({ completed: true }, { total: 1, completed: 1 });
    const completedSubtask = makeSubtaskRow({ completed: true });
    const reopenedParent = makeEnrichedTask({ completed: true }, { total: 1, completed: 0 });
    const reopenedSubtask = makeSubtaskRow({ completed: false });

    vi.spyOn(subtaskRepository, 'update')
      .mockResolvedValueOnce({
        status: 'updated',
        subtask: completedSubtask,
        task: completedParent,
      })
      .mockResolvedValueOnce({
        status: 'updated',
        subtask: reopenedSubtask,
        task: reopenedParent,
      })
      .mockResolvedValueOnce({ status: 'task_not_found' })
      .mockResolvedValueOnce({ status: 'subtask_not_found' });

    const autoCompleted = await subtaskService.update(
      'local-user',
      completedParent.task.id,
      completedSubtask.id,
      { completed: true },
    );
    expect(autoCompleted.subtask.completed).toBe(true);
    expect(autoCompleted.task.completed).toBe(true);

    const reopened = await subtaskService.update(
      'local-user',
      reopenedParent.task.id,
      reopenedSubtask.id,
      { completed: false },
    );
    expect(reopened.subtask.completed).toBe(false);
    expect(reopened.task.completed).toBe(true);

    await expect(
      subtaskService.update('other-user', completedParent.task.id, completedSubtask.id, {
        title: 'Nope',
      }),
    ).rejects.toBeInstanceOf(NotFoundError);

    await expect(
      subtaskService.update('local-user', completedParent.task.id, 'missing-subtask', {
        title: 'Nope',
      }),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it('deletes a subtask and returns updated parent TaskDto or throws NotFoundError', async () => {
    const task = makeEnrichedTask({ completed: false }, { total: 0, completed: 0 });

    vi.spyOn(subtaskRepository, 'delete')
      .mockResolvedValueOnce({ status: 'deleted', task })
      .mockResolvedValueOnce({ status: 'task_not_found' })
      .mockResolvedValueOnce({ status: 'subtask_not_found' });

    const updatedParent = await subtaskService.delete('local-user', task.task.id, 'sub-1');
    expect(updatedParent.subtaskSummary).toEqual({ total: 0, completed: 0 });

    await expect(subtaskService.delete('other-user', task.task.id, 'sub-1')).rejects.toBeInstanceOf(
      NotFoundError,
    );
    await expect(
      subtaskService.delete('local-user', task.task.id, 'missing-sub'),
    ).rejects.toBeInstanceOf(NotFoundError);
  });
});
