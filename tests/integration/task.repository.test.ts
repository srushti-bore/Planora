import { inArray } from 'drizzle-orm';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { closeDb, getDb } from '@/db/client';
import { tasks } from '@/db/schema';
import { taskRepository } from '@/repositories/task.repository';

const USER_A = 'test-user-a';
const USER_B = 'test-user-b';

describe('taskRepository integration tests (FR-TASK-001 to FR-TASK-010)', () => {
  beforeEach(async () => {
    const db = getDb();
    await db.delete(tasks).where(inArray(tasks.userId, [USER_A, USER_B]));
  });

  afterAll(async () => {
    const db = getDb();
    await db.delete(tasks).where(inArray(tasks.userId, [USER_A, USER_B]));
    await closeDb();
  });

  it('isolates all reads, updates, completions, and deletes by user_id (FR-TASK-010)', async () => {
    const taskA = await taskRepository.create(USER_A, {
      title: 'User A private task',
      priority: 'HIGH',
    });
    const taskB = await taskRepository.create(USER_B, {
      title: 'User B private task',
      priority: 'LOW',
    });

    const listA = await taskRepository.list(USER_A, {
      status: 'all',
      sortBy: 'createdAt',
      sortOrder: 'desc',
    });
    expect(listA.map((t) => t.id)).toEqual([taskA.id]);

    expect(await taskRepository.findById(USER_A, taskB.id)).toBeNull();
    expect(await taskRepository.update(USER_A, taskB.id, { title: 'Hacked' })).toBeNull();
    expect(await taskRepository.complete(USER_A, taskB.id)).toBeNull();
    expect(await taskRepository.delete(USER_A, taskB.id)).toBe(false);

    const stillB = await taskRepository.findById(USER_B, taskB.id);
    expect(stillB?.title).toBe('User B private task');
  });

  it('supports filtering, search, and semantic priority/dueDate sorting (FR-TASK-002)', async () => {
    const t1 = await taskRepository.create(USER_A, {
      title: 'Buy organic milk',
      description: 'From corner store',
      priority: 'LOW',
      dueDate: '2026-12-18T10:00:00.000Z',
    });
    const t2 = await taskRepository.create(USER_A, {
      title: 'Prepare sprint demo',
      description: 'Include milk budget slide',
      priority: 'HIGH',
      dueDate: '2026-12-17T10:00:00.000Z',
    });
    await taskRepository.complete(USER_A, t1.id);

    const pendingOnly = await taskRepository.list(USER_A, {
      status: 'pending',
      sortBy: 'createdAt',
      sortOrder: 'desc',
    });
    expect(pendingOnly.map((t) => t.id)).toEqual([t2.id]);

    const searchMatches = await taskRepository.list(USER_A, {
      status: 'all',
      search: 'milk',
      sortBy: 'priority',
      sortOrder: 'desc',
    });
    expect(searchMatches.map((t) => t.id)).toEqual([t2.id, t1.id]);

    const dueFiltered = await taskRepository.list(USER_A, {
      status: 'all',
      dueBefore: '2026-12-17T12:00:00.000Z',
      sortBy: 'dueDate',
      sortOrder: 'asc',
    });
    expect(dueFiltered.map((t) => t.id)).toEqual([t2.id]);
  });
});
