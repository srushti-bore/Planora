import { eq } from 'drizzle-orm';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { GET as getTasks, POST as createTask } from '@/app/api/tasks/route';
import {
  DELETE as deleteTask,
  GET as getTaskById,
  PATCH as patchTask,
} from '@/app/api/tasks/[id]/route';
import { POST as completeTask } from '@/app/api/tasks/[id]/complete/route';
import { closeDb, getDb } from '@/db/client';
import { tasks } from '@/db/schema';
import * as currentUser from '@/lib/current-user';
import type { TaskDto } from '@/validation/task.schema';

const TEST_USER = 'api-test-user';
const OTHER_USER = 'api-other-user';

describe('Tasks REST API integration tests (FR-TASK-001 to FR-TASK-010, NFR-PERF-001)', () => {
  beforeEach(async () => {
    vi.restoreAllMocks();
    vi.spyOn(currentUser, 'getCurrentUserId').mockReturnValue(TEST_USER);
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
    vi.spyOn(currentUser, 'getCurrentUserId').mockReturnValue(OTHER_USER);
    const foreignGet = await getTaskById(new Request(`http://localhost:3000/api/tasks/${taskId}`), {
      params: Promise.resolve({ id: taskId }),
    });
    expect(foreignGet.status).toBe(404);

    // Owner deletes -> 204
    vi.spyOn(currentUser, 'getCurrentUserId').mockReturnValue(TEST_USER);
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
  });
});
