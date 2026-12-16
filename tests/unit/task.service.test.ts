import { afterEach, describe, expect, it, vi } from 'vitest';
import type { TaskRow } from '@/db/schema';
import { NotFoundError } from '@/lib/errors';
import { taskRepository } from '@/repositories/task.repository';
import { taskService } from '@/services/task.service';

function makeTaskRow(overrides: Partial<TaskRow> = {}): TaskRow {
  const now = new Date('2026-12-16T10:00:00.000Z');
  return {
    id: '123e4567-e89b-42d3-a456-426614174000',
    userId: 'local-user',
    title: 'Sample task',
    description: null,
    completed: false,
    dueDate: null,
    priority: 'MEDIUM',
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
    ...overrides,
  };
}

describe('taskService unit tests (FR-TASK-001 to FR-TASK-010)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('creates a task and returns serialized DTO (FR-TASK-001)', async () => {
    const row = makeTaskRow({ title: 'Write tests', priority: 'HIGH' });
    const createSpy = vi.spyOn(taskRepository, 'create').mockResolvedValueOnce(row);

    const result = await taskService.create('local-user', {
      title: 'Write tests',
      priority: 'HIGH',
    });

    expect(createSpy).toHaveBeenCalledWith('local-user', {
      title: 'Write tests',
      priority: 'HIGH',
    });
    expect(result.title).toBe('Write tests');
    expect(result.priority).toBe('HIGH');
    expect(result.createdAt).toBe('2026-12-16T10:00:00.000Z');
  });

  it('lists tasks with supplied query filters (FR-TASK-002)', async () => {
    const row = makeTaskRow();
    const listSpy = vi.spyOn(taskRepository, 'list').mockResolvedValueOnce([row]);

    const result = await taskService.list('local-user', {
      status: 'all',
      sortBy: 'createdAt',
      sortOrder: 'desc',
    });

    expect(listSpy).toHaveBeenCalledTimes(1);
    expect(result).toHaveLength(1);
    expect(result[0]?.id).toBe(row.id);
  });

  it('returns task by id or throws NotFoundError when missing/unowned (FR-TASK-003, FR-TASK-010)', async () => {
    const row = makeTaskRow();
    vi.spyOn(taskRepository, 'findById').mockResolvedValueOnce(row).mockResolvedValueOnce(null);

    const found = await taskService.getById('local-user', row.id);
    expect(found.id).toBe(row.id);

    await expect(taskService.getById('other-user', row.id)).rejects.toBeInstanceOf(NotFoundError);
  });

  it('updates a task or throws NotFoundError when missing (FR-TASK-004)', async () => {
    const updatedRow = makeTaskRow({ title: 'Updated' });
    vi.spyOn(taskRepository, 'update')
      .mockResolvedValueOnce(updatedRow)
      .mockResolvedValueOnce(null);

    const updated = await taskService.update('local-user', updatedRow.id, { title: 'Updated' });
    expect(updated.title).toBe('Updated');

    await expect(
      taskService.update('other-user', updatedRow.id, { title: 'Updated' }),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it('soft-deletes a task or throws NotFoundError when missing (FR-TASK-005, FR-EXT-005)', async () => {
    const now = new Date('2026-12-16T10:00:00.000Z');
    const deleted = makeTaskRow({ deletedAt: now });
    const spy = vi
      .spyOn(taskRepository, 'softDelete')
      .mockResolvedValueOnce(deleted)
      .mockResolvedValueOnce(null);

    await expect(taskService.delete('local-user', 'task-1', now)).resolves.toBeUndefined();
    expect(spy).toHaveBeenCalledWith('local-user', 'task-1', now);
    await expect(taskService.delete('other-user', 'task-1', now)).rejects.toBeInstanceOf(
      NotFoundError,
    );
  });

  it('completes a pending task and remains idempotent when already completed (FR-TASK-006)', async () => {
    const pending = makeTaskRow({ completed: false });
    const completed = makeTaskRow({ completed: true });

    const findSpy = vi
      .spyOn(taskRepository, 'findById')
      .mockResolvedValueOnce(pending)
      .mockResolvedValueOnce(completed)
      .mockResolvedValueOnce(null);
    const completeSpy = vi.spyOn(taskRepository, 'complete').mockResolvedValueOnce(completed);

    const first = await taskService.complete('local-user', pending.id);
    expect(first.completed).toBe(true);
    expect(completeSpy).toHaveBeenCalledTimes(1);

    const second = await taskService.complete('local-user', pending.id);
    expect(second.completed).toBe(true);
    expect(completeSpy).toHaveBeenCalledTimes(1);

    await expect(taskService.complete('other-user', pending.id)).rejects.toBeInstanceOf(
      NotFoundError,
    );
    expect(findSpy).toHaveBeenCalledTimes(3);
  });

  it('lists pending tasks ordered by dueDate ascending (FR-TASK-007)', async () => {
    const pending = makeTaskRow({ completed: false });
    const listSpy = vi.spyOn(taskRepository, 'list').mockResolvedValueOnce([pending]);

    const result = await taskService.getPending('local-user', 5);
    expect(listSpy).toHaveBeenCalledWith('local-user', {
      status: 'pending',
      sortBy: 'dueDate',
      sortOrder: 'asc',
      limit: 5,
    });
    expect(result).toHaveLength(1);
  });

  it('lists trashed tasks with expiration metadata using the 30-day cutoff (FR-EXT-005, D-049)', async () => {
    const now = new Date('2026-12-16T12:00:00.000Z');
    const deletedAt = new Date('2026-12-10T12:00:00.000Z');
    const trashed = makeTaskRow({ deletedAt });
    const listTrashSpy = vi.spyOn(taskRepository, 'listTrash').mockResolvedValueOnce([trashed]);

    const result = await taskService.listTrash('local-user', { limit: 25 }, now);

    expect(listTrashSpy).toHaveBeenCalledWith(
      'local-user',
      new Date('2026-11-16T12:00:00.000Z'),
      25,
    );
    expect(result).toHaveLength(1);
    expect(result[0]?.deletedAt).toBe('2026-12-10T12:00:00.000Z');
    expect(result[0]?.expiresAt).toBe('2027-01-09T12:00:00.000Z');
    expect(result[0]?.daysRemaining).toBe(24);
  });

  it('restores an eligible trashed task or throws NotFoundError when missing/expired (FR-EXT-005)', async () => {
    const now = new Date('2026-12-16T12:00:00.000Z');
    const restored = makeTaskRow({ deletedAt: null, updatedAt: now });
    const restoreSpy = vi
      .spyOn(taskRepository, 'restore')
      .mockResolvedValueOnce(restored)
      .mockResolvedValueOnce(null);

    const dto = await taskService.restore('local-user', restored.id, now);
    expect(restoreSpy).toHaveBeenCalledWith(
      'local-user',
      restored.id,
      new Date('2026-11-16T12:00:00.000Z'),
      now,
    );
    expect(dto.id).toBe(restored.id);

    await expect(taskService.restore('other-user', restored.id, now)).rejects.toBeInstanceOf(
      NotFoundError,
    );
  });

  it('permanently deletes a single trashed task or throws NotFoundError when missing/active (FR-EXT-005)', async () => {
    const now = new Date('2026-12-16T12:00:00.000Z');
    const hardDeleteSpy = vi
      .spyOn(taskRepository, 'hardDelete')
      .mockResolvedValueOnce(true)
      .mockResolvedValueOnce(false);

    await expect(taskService.permanentDelete('local-user', 'task-1', now)).resolves.toBeUndefined();
    expect(hardDeleteSpy).toHaveBeenCalledWith(
      'local-user',
      'task-1',
      new Date('2026-11-16T12:00:00.000Z'),
    );
    await expect(
      taskService.permanentDelete('local-user', 'active-task', now),
    ).rejects.toBeInstanceOf(NotFoundError);
  });
});
