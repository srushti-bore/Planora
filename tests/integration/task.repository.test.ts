import { and, eq, inArray } from 'drizzle-orm';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { closeDb, getDb } from '@/db/client';
import { projects, tags, tasks } from '@/db/schema';
import { getTrashCutoffDate } from '@/lib/dates';
import { taskRepository } from '@/repositories/task.repository';
import type { CreateTaskInput } from '@/validation/task.schema';

const USER_A = 'test-user-a';
const USER_B = 'test-user-b';

async function mustCreateTask(userId: string, input: CreateTaskInput) {
  const result = await taskRepository.create(userId, input);
  if (result.status !== 'created') {
    throw new Error(`Expected task creation to succeed, got ${result.status}`);
  }
  return result.data.task;
}

describe('taskRepository integration tests (FR-TASK-001 to FR-TASK-010, FR-EXT-005)', () => {
  beforeEach(async () => {
    const db = getDb();
    await db.delete(tasks).where(inArray(tasks.userId, [USER_A, USER_B]));
    await db.delete(projects).where(inArray(projects.userId, [USER_A, USER_B]));
    await db.delete(tags).where(inArray(tags.userId, [USER_A, USER_B]));
  });

  afterAll(async () => {
    const db = getDb();
    await db.delete(tasks).where(inArray(tasks.userId, [USER_A, USER_B]));
    await db.delete(projects).where(inArray(projects.userId, [USER_A, USER_B]));
    await db.delete(tags).where(inArray(tags.userId, [USER_A, USER_B]));
    await closeDb();
  });

  it('isolates all reads, updates, completions, and deletes by user_id (FR-TASK-010)', async () => {
    const taskA = await mustCreateTask(USER_A, {
      title: 'User A private task',
      priority: 'HIGH',
    });
    const taskB = await mustCreateTask(USER_B, {
      title: 'User B private task',
      priority: 'LOW',
    });

    const listA = await taskRepository.list(USER_A, {
      status: 'all',
      sortBy: 'createdAt',
      sortOrder: 'desc',
    });
    expect(listA.map((item) => item.task.id)).toEqual([taskA.id]);

    expect(await taskRepository.findById(USER_A, taskB.id)).toBeNull();
    expect(await taskRepository.update(USER_A, taskB.id, { title: 'Hacked' })).toEqual({
      status: 'not_found',
    });
    expect(await taskRepository.complete(USER_A, taskB.id)).toBeNull();
    expect(await taskRepository.softDelete(USER_A, taskB.id)).toBeNull();

    const stillB = await taskRepository.findById(USER_B, taskB.id);
    expect(stillB?.task.title).toBe('User B private task');
  });

  it('supports filtering, search, and semantic priority/dueDate sorting (FR-TASK-002)', async () => {
    const t1 = await mustCreateTask(USER_A, {
      title: 'Buy organic milk',
      description: 'From corner store',
      priority: 'LOW',
      dueDate: '2026-12-18T10:00:00.000Z',
    });
    const t2 = await mustCreateTask(USER_A, {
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
    expect(pendingOnly.map((item) => item.task.id)).toEqual([t2.id]);

    const searchMatches = await taskRepository.list(USER_A, {
      status: 'all',
      search: 'milk',
      sortBy: 'priority',
      sortOrder: 'desc',
    });
    expect(searchMatches.map((item) => item.task.id)).toEqual([t2.id, t1.id]);

    const dueFiltered = await taskRepository.list(USER_A, {
      status: 'all',
      dueBefore: '2026-12-17T12:00:00.000Z',
      sortBy: 'dueDate',
      sortOrder: 'asc',
    });
    expect(dueFiltered.map((item) => item.task.id)).toEqual([t2.id]);
  });

  it('soft-deletes tasks, hides them from active queries, and lists/restores within 30-day retention (FR-EXT-005, D-049)', async () => {
    const now = new Date('2026-12-16T12:00:00.000Z');
    const cutoff = getTrashCutoffDate(now);

    const task = await mustCreateTask(USER_A, {
      title: 'Trashable task',
      description: 'Keep fields on restore',
      priority: 'HIGH',
      dueDate: '2026-12-20T09:00:00.000Z',
    });

    const trashed = await taskRepository.softDelete(USER_A, task.id, 'occurrence', now);
    expect(trashed?.task.deletedAt?.toISOString()).toBe(now.toISOString());

    // Excluded from active reads/mutations
    expect(await taskRepository.findById(USER_A, task.id)).toBeNull();
    expect(
      await taskRepository.list(USER_A, { status: 'all', sortBy: 'createdAt', sortOrder: 'desc' }),
    ).toEqual([]);
    expect(await taskRepository.update(USER_A, task.id, { title: 'Nope' })).toEqual({
      status: 'not_found',
    });
    expect(await taskRepository.complete(USER_A, task.id)).toBeNull();
    expect(await taskRepository.softDelete(USER_A, task.id, 'occurrence', now)).toBeNull();

    // Visible in Trash for owner, isolated from User B
    const trashA = await taskRepository.listTrash(USER_A, cutoff);
    expect(trashA.map((item) => item.task.id)).toEqual([task.id]);
    expect(await taskRepository.listTrash(USER_B, cutoff)).toEqual([]);

    // Restore brings task back and stays idempotent on repeat
    const restored = await taskRepository.restore(USER_A, task.id, cutoff, now);
    expect(restored?.task.deletedAt).toBeNull();
    expect(restored?.task.title).toBe('Trashable task');
    expect(await taskRepository.findById(USER_A, task.id)).not.toBeNull();
    expect(await taskRepository.listTrash(USER_A, cutoff)).toEqual([]);

    const restoredAgain = await taskRepository.restore(USER_A, task.id, cutoff, now);
    expect(restoredAgain?.task.id).toBe(task.id);
    expect(restoredAgain?.task.deletedAt).toBeNull();
  });

  it('lazily purges tasks past 30-day retention scoped to the requesting user only (FR-EXT-005, D-049)', async () => {
    const now = new Date('2026-12-16T12:00:00.000Z');
    const cutoff = getTrashCutoffDate(now);
    const db = getDb();

    const expiredA = await mustCreateTask(USER_A, { title: 'Expired A', priority: 'LOW' });
    const boundaryA = await mustCreateTask(USER_A, { title: 'Boundary A', priority: 'LOW' });
    const eligibleA = await mustCreateTask(USER_A, { title: 'Eligible A', priority: 'LOW' });
    const expiredB = await mustCreateTask(USER_B, { title: 'Expired B', priority: 'LOW' });

    await db
      .update(tasks)
      .set({ deletedAt: new Date(cutoff.getTime() - 1000) })
      .where(eq(tasks.id, expiredA.id));
    await db.update(tasks).set({ deletedAt: cutoff }).where(eq(tasks.id, boundaryA.id));
    await db
      .update(tasks)
      .set({ deletedAt: new Date(cutoff.getTime() + 1000) })
      .where(eq(tasks.id, eligibleA.id));
    await db
      .update(tasks)
      .set({ deletedAt: new Date(cutoff.getTime() - 1000) })
      .where(eq(tasks.id, expiredB.id));

    const trashA = await taskRepository.listTrash(USER_A, cutoff);
    expect(trashA.map((item) => item.task.id)).toEqual([eligibleA.id]);

    // Expired rows for USER_A were lazily hard-deleted, while USER_B's expired row was untouched
    const remainingA = await db.select().from(tasks).where(eq(tasks.userId, USER_A));
    expect(remainingA.map((t) => t.id)).toEqual([eligibleA.id]);
    const stillB = await db
      .select()
      .from(tasks)
      .where(and(eq(tasks.userId, USER_B), eq(tasks.id, expiredB.id)));
    expect(stillB).toHaveLength(1);

    // Restoring an expired task returns null and purges it
    const expiredRestoreTarget = await mustCreateTask(USER_A, {
      title: 'Expired restore target',
      priority: 'LOW',
    });
    await db.update(tasks).set({ deletedAt: cutoff }).where(eq(tasks.id, expiredRestoreTarget.id));
    expect(await taskRepository.restore(USER_A, expiredRestoreTarget.id, cutoff, now)).toBeNull();
    const afterExpiredRestore = await db
      .select()
      .from(tasks)
      .where(eq(tasks.id, expiredRestoreTarget.id));
    expect(afterExpiredRestore).toHaveLength(0);
  });

  it('rejects hardDelete for active tasks and handles concurrent restore/hardDelete deterministically (FR-EXT-005)', async () => {
    const now = new Date('2026-12-16T12:00:00.000Z');
    const cutoff = getTrashCutoffDate(now);

    const active = await mustCreateTask(USER_A, {
      title: 'Active task',
      priority: 'MEDIUM',
    });
    expect(await taskRepository.hardDelete(USER_A, active.id, cutoff)).toBe(false);
    expect(await taskRepository.findById(USER_A, active.id)).not.toBeNull();

    // Concurrent restore calls both succeed idempotently
    const t1 = await mustCreateTask(USER_A, {
      title: 'Concurrent restore',
      priority: 'LOW',
    });
    await taskRepository.softDelete(USER_A, t1.id, 'occurrence', now);
    const [r1, r2] = await Promise.all([
      taskRepository.restore(USER_A, t1.id, cutoff, now),
      taskRepository.restore(USER_A, t1.id, cutoff, now),
    ]);
    expect(r1?.task.id).toBe(t1.id);
    expect(r2?.task.id).toBe(t1.id);
    expect(await taskRepository.findById(USER_A, t1.id)).not.toBeNull();

    // Concurrent restore vs hardDelete leaves DB consistent with exactly one winner outcome
    const t2 = await mustCreateTask(USER_A, { title: 'Race task', priority: 'HIGH' });
    await taskRepository.softDelete(USER_A, t2.id, 'occurrence', now);
    const [raceRestore, raceHardDelete] = await Promise.all([
      taskRepository.restore(USER_A, t2.id, cutoff, now),
      taskRepository.hardDelete(USER_A, t2.id, cutoff),
    ]);
    const activeAfterRace = await taskRepository.findById(USER_A, t2.id);
    if (raceHardDelete) {
      expect(raceRestore).toBeNull();
      expect(activeAfterRace).toBeNull();
    } else {
      expect(raceRestore?.task.id).toBe(t2.id);
      expect(activeAfterRace?.task.id).toBe(t2.id);
    }
  });
});
