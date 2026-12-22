import { eq } from 'drizzle-orm';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { GET as getTasks, POST as createTask } from '@/app/api/tasks/route';
import {
  DELETE as deleteTask,
  GET as getTaskById,
  PATCH as patchTask,
} from '@/app/api/tasks/[id]/route';
import { POST as completeTask } from '@/app/api/tasks/[id]/complete/route';
import { POST as restoreTask } from '@/app/api/tasks/[id]/restore/route';
import { GET as getTrash } from '@/app/api/trash/route';
import { DELETE as permanentDeleteTask } from '@/app/api/trash/[id]/route';
import { closeDb, getDb } from '@/db/client';
import { tasks } from '@/db/schema';
import * as currentUser from '@/lib/current-user';
import { getTrashCutoffDate } from '@/lib/dates';
import type { TaskDto, TrashedTaskDto } from '@/validation/task.schema';

const TEST_USER = 'api-test-user';
const OTHER_USER = 'api-other-user';

describe('Tasks REST API integration tests (FR-TASK-001 to FR-TASK-010, NFR-PERF-001)', () => {
  beforeEach(async () => {
    vi.restoreAllMocks();
    vi.spyOn(currentUser, 'requireCurrentUserId').mockResolvedValue(TEST_USER);
    const db = getDb();
    await db.delete(tasks).where(eq(tasks.userId, TEST_USER));
    await db.delete(tasks).where(eq(tasks.userId, OTHER_USER));
  });

  afterAll(async () => {
    vi.restoreAllMocks();
    const db = getDb();
    await db.delete(tasks).where(eq(tasks.userId, TEST_USER));
    await db.delete(tasks).where(eq(tasks.userId, OTHER_USER));
    await closeDb();
  });

  it('supports full CRUD lifecycle and idempotent completion', async () => {
    const createRes = await createTask(
      new Request('http://localhost:3000/api/tasks', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          title: 'Finish Phase 1 API',
          description: 'Verify all routes',
          priority: 'HIGH',
          dueDate: '2026-12-20T12:00:00.000Z',
        }),
      }),
    );
    expect(createRes.status).toBe(201);
    const createdBody = (await createRes.json()) as { task: TaskDto };
    const taskId = createdBody.task.id;
    expect(createdBody.task.title).toBe('Finish Phase 1 API');

    const listRes = await getTasks(new Request('http://localhost:3000/api/tasks?priority=HIGH'));
    expect(listRes.status).toBe(200);
    const listBody = (await listRes.json()) as { tasks: TaskDto[] };
    expect(listBody.tasks).toHaveLength(1);

    const getRes = await getTaskById(new Request(`http://localhost:3000/api/tasks/${taskId}`), {
      params: Promise.resolve({ id: taskId }),
    });
    expect(getRes.status).toBe(200);

    const patchRes = await patchTask(
      new Request(`http://localhost:3000/api/tasks/${taskId}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ title: 'Finish Phase 1 API (edited)', dueDate: null }),
      }),
      { params: Promise.resolve({ id: taskId }) },
    );
    expect(patchRes.status).toBe(200);
    const patchBody = (await patchRes.json()) as { task: TaskDto };
    expect(patchBody.task.title).toBe('Finish Phase 1 API (edited)');
    expect(patchBody.task.dueDate).toBeNull();
    expect(patchBody.task.priority).toBe('HIGH');

    const completeRes1 = await completeTask(
      new Request(`http://localhost:3000/api/tasks/${taskId}/complete`, { method: 'POST' }),
      { params: Promise.resolve({ id: taskId }) },
    );
    expect(completeRes1.status).toBe(200);
    const completeBody1 = (await completeRes1.json()) as { task: TaskDto };
    expect(completeBody1.task.completed).toBe(true);

    const completeRes2 = await completeTask(
      new Request(`http://localhost:3000/api/tasks/${taskId}/complete`, { method: 'POST' }),
      { params: Promise.resolve({ id: taskId }) },
    );
    expect(completeRes2.status).toBe(200);

    // Other user receives 404 (FR-TASK-010)
    vi.spyOn(currentUser, 'requireCurrentUserId').mockResolvedValue(OTHER_USER);
    const foreignGet = await getTaskById(new Request(`http://localhost:3000/api/tasks/${taskId}`), {
      params: Promise.resolve({ id: taskId }),
    });
    expect(foreignGet.status).toBe(404);

    // Owner deletes -> 204
    vi.spyOn(currentUser, 'requireCurrentUserId').mockResolvedValue(TEST_USER);
    const delRes = await deleteTask(
      new Request(`http://localhost:3000/api/tasks/${taskId}`, { method: 'DELETE' }),
      {
        params: Promise.resolve({ id: taskId }),
      },
    );
    expect(delRes.status).toBe(204);

    const afterDelete = await getTaskById(
      new Request(`http://localhost:3000/api/tasks/${taskId}`),
      {
        params: Promise.resolve({ id: taskId }),
      },
    );
    expect(afterDelete.status).toBe(404);
  });

  it('returns 400 VALIDATION_ERROR for invalid payloads and UUIDs (FR-TASK-008, FR-TASK-009)', async () => {
    const badPost = await createTask(
      new Request('http://localhost:3000/api/tasks', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ title: '' }),
      }),
    );
    expect(badPost.status).toBe(400);
    const errBody = (await badPost.json()) as { error: { code: string } };
    expect(errBody.error.code).toBe('VALIDATION_ERROR');

    const badId = await getTaskById(new Request('http://localhost:3000/api/tasks/not-a-uuid'), {
      params: Promise.resolve({ id: 'not-a-uuid' }),
    });
    expect(badId.status).toBe(400);

    const badRestore = await restoreTask(
      new Request('http://localhost:3000/api/tasks/not-a-uuid/restore', { method: 'POST' }),
      { params: Promise.resolve({ id: 'not-a-uuid' }) },
    );
    expect(badRestore.status).toBe(400);

    const badTrashDel = await permanentDeleteTask(
      new Request('http://localhost:3000/api/trash/not-a-uuid', { method: 'DELETE' }),
      { params: Promise.resolve({ id: 'not-a-uuid' }) },
    );
    expect(badTrashDel.status).toBe(400);
  });

  it('supports Trash listing, idempotent restore, permanent single delete, 30-day retention, and user isolation (FR-EXT-005, D-049)', async () => {
    const createRes = await createTask(
      new Request('http://localhost:3000/api/tasks', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ title: 'API Trash Task', priority: 'HIGH' }),
      }),
    );
    expect(createRes.status).toBe(201);
    const { task } = (await createRes.json()) as { task: TaskDto };

    // Active task cannot be permanently deleted via /api/trash/:id
    const activeHardDel = await permanentDeleteTask(
      new Request(`http://localhost:3000/api/trash/${task.id}`, { method: 'DELETE' }),
      { params: Promise.resolve({ id: task.id }) },
    );
    expect(activeHardDel.status).toBe(404);

    // Owner soft-deletes -> appears in owner's Trash, hidden from active /api/tasks
    const softDelRes = await deleteTask(
      new Request(`http://localhost:3000/api/tasks/${task.id}`, { method: 'DELETE' }),
      { params: Promise.resolve({ id: task.id }) },
    );
    expect(softDelRes.status).toBe(204);

    const activeListRes = await getTasks(new Request('http://localhost:3000/api/tasks'));
    const activeListBody = (await activeListRes.json()) as { tasks: TaskDto[] };
    expect(activeListBody.tasks).toHaveLength(0);

    const trashRes = await getTrash(new Request('http://localhost:3000/api/trash'));
    expect(trashRes.status).toBe(200);
    const trashBody = (await trashRes.json()) as { tasks: TrashedTaskDto[] };
    expect(trashBody.tasks).toHaveLength(1);
    expect(trashBody.tasks[0]?.id).toBe(task.id);
    expect(trashBody.tasks[0]?.daysRemaining).toBe(30);

    // Foreign user cannot list, restore, or hard-delete owner's trashed task -> 404
    vi.spyOn(currentUser, 'requireCurrentUserId').mockResolvedValue(OTHER_USER);
    const foreignTrashRes = await getTrash(new Request('http://localhost:3000/api/trash'));
    expect(((await foreignTrashRes.json()) as { tasks: TrashedTaskDto[] }).tasks).toHaveLength(0);

    const foreignRestore = await restoreTask(
      new Request(`http://localhost:3000/api/tasks/${task.id}/restore`, { method: 'POST' }),
      { params: Promise.resolve({ id: task.id }) },
    );
    expect(foreignRestore.status).toBe(404);

    const foreignHardDel = await permanentDeleteTask(
      new Request(`http://localhost:3000/api/trash/${task.id}`, { method: 'DELETE' }),
      { params: Promise.resolve({ id: task.id }) },
    );
    expect(foreignHardDel.status).toBe(404);

    // Owner restores -> 200 and idempotent on second POST
    vi.spyOn(currentUser, 'requireCurrentUserId').mockResolvedValue(TEST_USER);
    const restoreRes1 = await restoreTask(
      new Request(`http://localhost:3000/api/tasks/${task.id}/restore`, { method: 'POST' }),
      { params: Promise.resolve({ id: task.id }) },
    );
    expect(restoreRes1.status).toBe(200);
    const restoreRes2 = await restoreTask(
      new Request(`http://localhost:3000/api/tasks/${task.id}/restore`, { method: 'POST' }),
      { params: Promise.resolve({ id: task.id }) },
    );
    expect(restoreRes2.status).toBe(200);

    // Soft-delete again and permanently delete via /api/trash/:id -> 204 then 404
    await deleteTask(
      new Request(`http://localhost:3000/api/tasks/${task.id}`, { method: 'DELETE' }),
      {
        params: Promise.resolve({ id: task.id }),
      },
    );
    const permDelRes = await permanentDeleteTask(
      new Request(`http://localhost:3000/api/trash/${task.id}`, { method: 'DELETE' }),
      { params: Promise.resolve({ id: task.id }) },
    );
    expect(permDelRes.status).toBe(204);

    const postPermRestore = await restoreTask(
      new Request(`http://localhost:3000/api/tasks/${task.id}/restore`, { method: 'POST' }),
      { params: Promise.resolve({ id: task.id }) },
    );
    expect(postPermRestore.status).toBe(404);

    // Expired task (>30 days in Trash) is lazily purged and cannot be restored
    const expiredRes = await createTask(
      new Request('http://localhost:3000/api/tasks', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ title: 'Expired Trash Task', priority: 'LOW' }),
      }),
    );
    const { task: expiredTask } = (await expiredRes.json()) as { task: TaskDto };
    const db = getDb();
    await db
      .update(tasks)
      .set({ deletedAt: new Date(getTrashCutoffDate().getTime() - 60_000) })
      .where(eq(tasks.id, expiredTask.id));

    const expiredRestore = await restoreTask(
      new Request(`http://localhost:3000/api/tasks/${expiredTask.id}/restore`, { method: 'POST' }),
      { params: Promise.resolve({ id: expiredTask.id }) },
    );
    expect(expiredRestore.status).toBe(404);

    // Concurrent restore vs hard-delete resolves cleanly without 500
    const raceRes = await createTask(
      new Request('http://localhost:3000/api/tasks', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ title: 'Concurrent API Race', priority: 'MEDIUM' }),
      }),
    );
    const { task: raceTask } = (await raceRes.json()) as { task: TaskDto };
    await deleteTask(
      new Request(`http://localhost:3000/api/tasks/${raceTask.id}`, { method: 'DELETE' }),
      { params: Promise.resolve({ id: raceTask.id }) },
    );

    const [apiRestore, apiHardDel] = await Promise.all([
      restoreTask(
        new Request(`http://localhost:3000/api/tasks/${raceTask.id}/restore`, { method: 'POST' }),
        { params: Promise.resolve({ id: raceTask.id }) },
      ),
      permanentDeleteTask(
        new Request(`http://localhost:3000/api/trash/${raceTask.id}`, { method: 'DELETE' }),
        { params: Promise.resolve({ id: raceTask.id }) },
      ),
    ]);
    expect([200, 404]).toContain(apiRestore.status);
    expect([204, 404]).toContain(apiHardDel.status);
    expect(apiRestore.status === 200 && apiHardDel.status === 204).toBe(false);
  });
});
