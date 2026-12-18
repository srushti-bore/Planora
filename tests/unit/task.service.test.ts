import { afterEach, describe, expect, it, vi } from 'vitest';
import type { RecurrenceRuleRow, TaskRow } from '@/db/schema';
import { ConflictError, NotFoundError, ValidationError } from '@/lib/errors';
import { taskRepository, type EnrichedTaskRow } from '@/repositories/task.repository';
import { taskService } from '@/services/task.service';
import { MAX_TAGS_PER_TASK } from '@/validation/organization.schema';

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
    projectId: null,
    recurrenceRuleId: null,
    occurrenceIndex: null,
    occurrenceStatus: null,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
    ...overrides,
  };
}

function makeEnrichedTask(overrides: Partial<TaskRow> = {}): EnrichedTaskRow {
  return {
    task: makeTaskRow(overrides),
    project: null,
    tags: [],
    subtaskSummary: { total: 0, completed: 0 },
    recurrenceRule: null,
  };
}

describe('taskService unit tests (FR-TASK-001 to FR-TASK-010, FR-EXT-001, FR-EXT-005)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('creates a task and returns serialized DTO (FR-TASK-001)', async () => {
    const row = makeEnrichedTask({ title: 'Write tests', priority: 'HIGH' });
    const createSpy = vi
      .spyOn(taskRepository, 'create')
      .mockResolvedValueOnce({ status: 'created', data: row });

    const result = await taskService.create('local-user', {
      title: 'Write tests',
      priority: 'HIGH',
    });

    expect(createSpy).toHaveBeenCalledWith(
      'local-user',
      {
        title: 'Write tests',
        priority: 'HIGH',
      },
      'Asia/Kolkata',
      expect.any(Date),
    );
    expect(result.title).toBe('Write tests');
    expect(result.priority).toBe('HIGH');
    expect(result.projectId).toBeNull();
    expect(result.tags).toEqual([]);
    expect(result.subtaskSummary).toEqual({ total: 0, completed: 0 });
    expect(result.createdAt).toBe('2026-12-16T10:00:00.000Z');
  });

  it('rejects foreign projectId/tagIds on create and enforces 20-tag limit (FR-EXT-001)', async () => {
    vi.spyOn(taskRepository, 'create')
      .mockResolvedValueOnce({ status: 'project_not_found' })
      .mockResolvedValueOnce({ status: 'tag_not_found' });

    await expect(
      taskService.create('local-user', {
        title: 'Task',
        priority: 'MEDIUM',
        projectId: 'foreign-project',
      }),
    ).rejects.toBeInstanceOf(NotFoundError);

    await expect(
      taskService.create('local-user', {
        title: 'Task',
        priority: 'MEDIUM',
        tagIds: ['foreign-tag'],
      }),
    ).rejects.toBeInstanceOf(NotFoundError);

    const tooManyTags = Array.from({ length: MAX_TAGS_PER_TASK + 1 }, (_, i) => `tag-${i}`);
    await expect(
      taskService.create('local-user', {
        title: 'Task',
        priority: 'MEDIUM',
        tagIds: tooManyTags,
      }),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it('lists tasks with supplied query filters (FR-TASK-002)', async () => {
    const row = makeEnrichedTask();
    const listSpy = vi.spyOn(taskRepository, 'list').mockResolvedValueOnce([row]);

    const result = await taskService.list('local-user', {
      status: 'all',
      sortBy: 'createdAt',
      sortOrder: 'desc',
    });

    expect(listSpy).toHaveBeenCalledTimes(1);
    expect(result).toHaveLength(1);
    expect(result[0]?.id).toBe(row.task.id);
  });

  it('returns task by id or throws NotFoundError when missing/unowned (FR-TASK-003, FR-TASK-010)', async () => {
    const row = makeEnrichedTask();
    vi.spyOn(taskRepository, 'findById').mockResolvedValueOnce(row).mockResolvedValueOnce(null);

    const found = await taskService.getById('local-user', row.task.id);
    expect(found.id).toBe(row.task.id);

    await expect(taskService.getById('other-user', row.task.id)).rejects.toBeInstanceOf(
      NotFoundError,
    );
  });

  it('updates a task or throws NotFoundError when missing or references invalid project/tag (FR-TASK-004, FR-EXT-001)', async () => {
    const updatedRow = makeEnrichedTask({ title: 'Updated' });
    vi.spyOn(taskRepository, 'update')
      .mockResolvedValueOnce({ status: 'updated', data: updatedRow })
      .mockResolvedValueOnce({ status: 'not_found' })
      .mockResolvedValueOnce({ status: 'project_not_found' })
      .mockResolvedValueOnce({ status: 'tag_not_found' });

    const updated = await taskService.update('local-user', updatedRow.task.id, {
      title: 'Updated',
    });
    expect(updated.title).toBe('Updated');

    await expect(
      taskService.update('other-user', updatedRow.task.id, { title: 'Updated' }),
    ).rejects.toBeInstanceOf(NotFoundError);
    await expect(
      taskService.update('local-user', updatedRow.task.id, { projectId: 'foreign-project' }),
    ).rejects.toBeInstanceOf(NotFoundError);
    await expect(
      taskService.update('local-user', updatedRow.task.id, { tagIds: ['foreign-tag'] }),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it('adds and removes tags on a task and enforces 20-tag limit (FR-EXT-001)', async () => {
    const row = makeEnrichedTask();
    vi.spyOn(taskRepository, 'addTags')
      .mockResolvedValueOnce({ status: 'updated', data: row })
      .mockResolvedValueOnce({ status: 'tag_limit_exceeded' })
      .mockResolvedValueOnce({ status: 'task_not_found' });

    await expect(taskService.addTags('local-user', row.task.id, ['tag-1'])).resolves.toMatchObject({
      id: row.task.id,
    });
    await expect(taskService.addTags('local-user', row.task.id, ['tag-21'])).rejects.toBeInstanceOf(
      ValidationError,
    );
    await expect(taskService.addTags('other-user', row.task.id, ['tag-1'])).rejects.toBeInstanceOf(
      NotFoundError,
    );

    vi.spyOn(taskRepository, 'removeTag')
      .mockResolvedValueOnce({ status: 'updated', data: row })
      .mockResolvedValueOnce({ status: 'tag_not_found' });

    await expect(taskService.removeTag('local-user', row.task.id, 'tag-1')).resolves.toMatchObject({
      id: row.task.id,
    });
    await expect(
      taskService.removeTag('local-user', row.task.id, 'foreign-tag'),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it('soft-deletes a task or throws NotFoundError when missing (FR-TASK-005, FR-EXT-005)', async () => {
    const now = new Date('2026-12-16T10:00:00.000Z');
    const deleted = makeEnrichedTask({ deletedAt: now });
    const spy = vi
      .spyOn(taskRepository, 'softDelete')
      .mockResolvedValueOnce(deleted)
      .mockResolvedValueOnce(null);

    await expect(
      taskService.delete('local-user', 'task-1', 'occurrence', now),
    ).resolves.toBeUndefined();
    expect(spy).toHaveBeenCalledWith('local-user', 'task-1', 'occurrence', now);
    await expect(
      taskService.delete('other-user', 'task-1', 'occurrence', now),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it('completes a pending task and remains idempotent when already completed (FR-TASK-006)', async () => {
    const completed = makeEnrichedTask({ completed: true });

    const completeSpy = vi
      .spyOn(taskRepository, 'complete')
      .mockResolvedValueOnce({ task: completed, nextOccurrence: null })
      .mockResolvedValueOnce({ task: completed, nextOccurrence: null })
      .mockResolvedValueOnce(null);

    const first = await taskService.complete('local-user', completed.task.id);
    expect(first.completed).toBe(true);
    expect(completeSpy).toHaveBeenCalledTimes(1);

    const second = await taskService.complete('local-user', completed.task.id);
    expect(second.completed).toBe(true);
    expect(completeSpy).toHaveBeenCalledTimes(2);

    await expect(taskService.complete('other-user', completed.task.id)).rejects.toBeInstanceOf(
      NotFoundError,
    );
  });

  it('lists pending tasks ordered by dueDate ascending (FR-TASK-007)', async () => {
    const pending = makeEnrichedTask({ completed: false });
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
    const trashed = makeEnrichedTask({ deletedAt });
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
    const restored = makeEnrichedTask({ deletedAt: null, updatedAt: now });
    const restoreSpy = vi
      .spyOn(taskRepository, 'restore')
      .mockResolvedValueOnce(restored)
      .mockResolvedValueOnce(null);

    const dto = await taskService.restore('local-user', restored.task.id, now);
    expect(restoreSpy).toHaveBeenCalledWith(
      'local-user',
      restored.task.id,
      new Date('2026-11-16T12:00:00.000Z'),
      now,
    );
    expect(dto.id).toBe(restored.task.id);

    await expect(taskService.restore('other-user', restored.task.id, now)).rejects.toBeInstanceOf(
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

  it('computes APP_TIMEZONE bounds and returns Overdue, Today, and Undated sections (FR-EXT-003, D-047)', async () => {
    const now = new Date('2026-12-17T09:30:00.000Z'); // 15:00 IST Dec 17
    const overdueRow = makeEnrichedTask({
      id: '11111111-1111-4111-8111-111111111111',
      title: 'Overdue task',
      dueDate: new Date('2026-12-16T10:00:00.000Z'),
    });
    const todayRow = makeEnrichedTask({
      id: '22222222-2222-4222-8222-222222222222',
      title: 'Today task',
      dueDate: new Date('2026-12-17T12:00:00.000Z'),
    });
    const undatedRow = makeEnrichedTask({
      id: '33333333-3333-4333-8333-333333333333',
      title: 'Undated task',
      dueDate: null,
    });

    const spy = vi.spyOn(taskRepository, 'findTodayBuckets').mockResolvedValueOnce({
      overdue: [overdueRow],
      today: [todayRow],
      undated: [undatedRow],
    });

    const res = await taskService.getToday('local-user', 'Asia/Kolkata', now);

    expect(spy).toHaveBeenCalledWith(
      'local-user',
      new Date('2026-12-16T18:30:00.000Z'),
      new Date('2026-12-17T18:30:00.000Z'),
    );
    expect(res.meta).toEqual({ timeZone: 'Asia/Kolkata', todayDateKey: '2026-12-17' });
    expect(res.overdue.map((t) => t.id)).toEqual([overdueRow.task.id]);
    expect(res.today.map((t) => t.id)).toEqual([todayRow.task.id]);
    expect(res.undated.map((t) => t.id)).toEqual([undatedRow.task.id]);
  });

  it('groups Upcoming tasks chronologically across fixed 14-day window (FR-EXT-003, PO-1B-EDGE-07)', async () => {
    const now = new Date('2026-12-17T09:30:00.000Z'); // 15:00 IST Dec 17
    const day1Pending = makeEnrichedTask({
      id: '11111111-1111-4111-8111-111111111111',
      title: 'Tomorrow early IST',
      completed: false,
      dueDate: new Date('2026-12-17T20:30:00.000Z'), // 02:00 IST Dec 18
    });
    const day14Task = makeEnrichedTask({
      id: '22222222-2222-4222-8222-222222222222',
      title: 'Day +14 task',
      completed: true,
      dueDate: new Date('2026-12-31T18:00:00.000Z'), // 23:30 IST Dec 31
    });

    const spy = vi
      .spyOn(taskRepository, 'findUpcomingWindow')
      .mockResolvedValueOnce([day1Pending, day14Task]);

    const res = await taskService.getUpcoming(
      'local-user',
      { includeCompleted: true },
      'Asia/Kolkata',
      now,
    );

    expect(spy).toHaveBeenCalledWith(
      'local-user',
      new Date('2026-12-17T18:30:00.000Z'),
      new Date('2026-12-31T18:30:00.000Z'),
      { includeCompleted: true },
    );
    expect(res.meta).toEqual({
      timeZone: 'Asia/Kolkata',
      startDateKey: '2026-12-18',
      endDateKey: '2026-12-31',
      days: 14,
    });
    expect(res.groups.map((g) => g.dateKey)).toEqual(['2026-12-18', '2026-12-31']);
    expect(res.groups[0]?.label).toBe('Tomorrow — Fri, Dec 18');
    expect(res.groups[1]?.label).toBe('Thu, Dec 31');
  });

  it('deduplicates IDs and delegates bulkComplete idempotently (FR-EXT-004, PO-1B-EDGE-07)', async () => {
    const id1 = '11111111-1111-4111-8111-111111111111';
    const id2 = '22222222-2222-4222-8222-222222222222';
    const now = new Date('2026-12-17T10:00:00.000Z');
    const row1 = makeEnrichedTask({ id: id1, completed: true, updatedAt: now });
    const row2 = makeEnrichedTask({ id: id2, completed: true, updatedAt: now });

    const spy = vi
      .spyOn(taskRepository, 'completeMany')
      .mockResolvedValueOnce({
        status: 'ok',
        rows: [row1, row2],
        nextOccurrences: [],
        updatedCount: 1,
      })
      .mockResolvedValueOnce({ status: 'not_found' });

    const res = await taskService.bulkComplete('local-user', [id1, id2, id1], now);
    expect(spy).toHaveBeenCalledWith('local-user', [id1, id2], now);
    expect(res.updatedCount).toBe(1);
    expect(res.tasks.map((t) => t.id)).toEqual([id1, id2]);
    expect(res.nextOccurrences).toEqual([]);

    await expect(taskService.bulkComplete('other-user', [id1], now)).rejects.toBeInstanceOf(
      NotFoundError,
    );
    await expect(taskService.bulkComplete('local-user', [], now)).rejects.toBeInstanceOf(
      ValidationError,
    );
  });

  it('bulk-trashes active tasks with 30-day expiry and restores atomically (D-048, PO-1B-06-02)', async () => {
    const id1 = '11111111-1111-4111-8111-111111111111';
    const id2 = '22222222-2222-4222-8222-222222222222';
    const now = new Date('2026-12-17T12:00:00.000Z');
    const expectedCutoff = new Date('2026-11-17T12:00:00.000Z');

    const trashSpy = vi
      .spyOn(taskRepository, 'softDeleteMany')
      .mockResolvedValueOnce({
        status: 'ok',
        trashedIds: [id1, id2],
        recurrenceScope: 'occurrence',
        stoppedRuleIds: [],
        spawnedOccurrenceIds: [],
      })
      .mockResolvedValueOnce({ status: 'not_found' });

    const trashRes = await taskService.bulkTrash('local-user', [id1, id2, id1], 'occurrence', now);
    expect(trashSpy).toHaveBeenCalledWith('local-user', [id1, id2], 'occurrence', now);
    expect(trashRes).toEqual({
      trashedIds: [id1, id2],
      count: 2,
      expiresAt: '2027-01-16T12:00:00.000Z',
      recurrenceScope: 'occurrence',
      stoppedRuleIds: [],
      spawnedOccurrenceIds: [],
    });

    await expect(
      taskService.bulkTrash('other-user', [id1], 'occurrence', now),
    ).rejects.toBeInstanceOf(NotFoundError);

    const restored1 = makeEnrichedTask({ id: id1, deletedAt: null, updatedAt: now });
    const restoreSpy = vi
      .spyOn(taskRepository, 'restoreMany')
      .mockResolvedValueOnce({ status: 'ok', rows: [restored1] })
      .mockResolvedValueOnce({ status: 'not_found' });

    const restoreRes = await taskService.bulkRestore('local-user', [id1, id1], {}, now);
    expect(restoreSpy).toHaveBeenCalledWith('local-user', [id1], expectedCutoff, now, {});
    expect(restoreRes.count).toBe(1);
    expect(restoreRes.tasks.map((t) => t.id)).toEqual([id1]);

    await expect(taskService.bulkRestore('local-user', [id1], {}, now)).rejects.toBeInstanceOf(
      NotFoundError,
    );
  });

  it('handles completeOccurrence, skipOccurrence, recurrence DTO serialization, and series edit errors (FR-EXT-006)', async () => {
    const rule: RecurrenceRuleRow = {
      id: '923e4567-e89b-42d3-a456-426614174000',
      userId: 'local-user',
      title: 'Standup',
      description: null,
      priority: 'MEDIUM',
      projectId: null,
      tagIds: [],
      frequency: 'DAILY',
      interval: 1,
      daysOfWeek: null,
      dayOfMonth: null,
      timeOfDay: '09:00',
      timezone: 'Asia/Kolkata',
      anchorDate: new Date('2026-12-17T03:30:00.000Z'),
      endsAt: null,
      maxOccurrences: 5,
      generatedCount: 1,
      active: true,
      createdAt: new Date('2026-12-17T03:30:00.000Z'),
      updatedAt: new Date('2026-12-17T03:30:00.000Z'),
    };
    const occ1 = makeEnrichedTask({
      recurrenceRuleId: rule.id,
      occurrenceIndex: 1,
      occurrenceStatus: 'ACTIVE',
      completed: true,
    });
    occ1.recurrenceRule = rule;

    const occ2 = makeEnrichedTask({
      id: '223e4567-e89b-42d3-a456-426614174001',
      recurrenceRuleId: rule.id,
      occurrenceIndex: 2,
      occurrenceStatus: 'ACTIVE',
      completed: false,
    });
    occ2.recurrenceRule = rule;

    vi.spyOn(taskRepository, 'complete').mockResolvedValueOnce({
      task: occ1,
      nextOccurrence: occ2,
    });
    const compRes = await taskService.completeOccurrence('local-user', occ1.task.id);
    expect(compRes.task.recurrence?.ruleId).toBe(rule.id);
    expect(compRes.nextOccurrence?.recurrence?.occurrenceIndex).toBe(2);

    vi.spyOn(taskRepository, 'skipOccurrence')
      .mockResolvedValueOnce({ status: 'ok', skippedTask: occ1, nextTask: occ2 })
      .mockResolvedValueOnce({ status: 'conflict', message: 'Only recurring tasks can be skipped' })
      .mockResolvedValueOnce({ status: 'not_found' });

    const skipRes = await taskService.skipOccurrence('local-user', occ1.task.id);
    expect(skipRes.nextTask?.id).toBe(occ2.task.id);
    await expect(taskService.skipOccurrence('local-user', 'plain-task')).rejects.toBeInstanceOf(
      ConflictError,
    );
    await expect(taskService.skipOccurrence('other-user', occ1.task.id)).rejects.toBeInstanceOf(
      NotFoundError,
    );

    vi.spyOn(taskRepository, 'update')
      .mockResolvedValueOnce({
        status: 'series_edit_not_allowed',
        message: 'Cannot edit completed occurrence as series',
      })
      .mockResolvedValueOnce({ status: 'recurrence_requires_due_date' });

    await expect(
      taskService.update('local-user', occ1.task.id, { title: 'Edit', editScope: 'series' }),
    ).rejects.toBeInstanceOf(ValidationError);
    await expect(
      taskService.update('local-user', occ1.task.id, { dueDate: null, editScope: 'series' }),
    ).rejects.toBeInstanceOf(ValidationError);
  });
});
