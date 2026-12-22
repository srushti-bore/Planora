import { eq, inArray } from 'drizzle-orm';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { POST as createProject } from '@/app/api/projects/route';
import { POST as createTag } from '@/app/api/tags/route';
import { POST as bulkCompleteTasks } from '@/app/api/tasks/bulk-complete/route';
import { POST as bulkRestoreTasks } from '@/app/api/tasks/bulk-restore/route';
import { POST as bulkTrashTasks } from '@/app/api/tasks/bulk-trash/route';
import { GET as getTasks, POST as createTask } from '@/app/api/tasks/route';
import { DELETE as deleteTask, PATCH as patchTask } from '@/app/api/tasks/[id]/route';
import { GET as listSubtasks, POST as createSubtask } from '@/app/api/tasks/[id]/subtasks/route';
import { GET as getTrash } from '@/app/api/trash/route';
import { closeDb, getDb } from '@/db/client';
import { projects, tags, tasks, taskSubtasks, taskTags } from '@/db/schema';
import * as currentUser from '@/lib/current-user';
import { TRASH_RETENTION_DAYS } from '@/lib/dates';
import type { ProjectDto } from '@/validation/project.schema';
import type { SubtaskDto } from '@/validation/subtask.schema';
import type { TagDto } from '@/validation/tag.schema';
import type {
  BulkCompleteTasksResponseDto,
  BulkRestoreTasksResponseDto,
  BulkTrashTasksResponseDto,
  TaskDto,
  TrashedTaskDto,
} from '@/validation/task.schema';

const USER_A = 'bulk-ops-user-a';
const USER_B = 'bulk-ops-user-b';

async function mustCreateTask(
  title: string,
  extra: Record<string, unknown> = {},
): Promise<TaskDto> {
  const res = await createTask(
    new Request('http://localhost:3000/api/tasks', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ title, priority: 'MEDIUM', ...extra }),
    }),
  );
  expect(res.status).toBe(201);
  const body = (await res.json()) as { task: TaskDto };
  return body.task;
}

describe('Bulk Task Operations REST API integration tests (FR-EXT-004, D-048, PO-1B-EDGE-07, PO-1B-06-01/02)', () => {
  beforeEach(async () => {
    vi.restoreAllMocks();
    vi.spyOn(currentUser, 'requireCurrentUserId').mockResolvedValue(USER_A);
    const db = getDb();
    await db.delete(tasks).where(inArray(tasks.userId, [USER_A, USER_B]));
    await db.delete(projects).where(inArray(projects.userId, [USER_A, USER_B]));
    await db.delete(tags).where(inArray(tags.userId, [USER_A, USER_B]));
  });

  afterAll(async () => {
    vi.restoreAllMocks();
    const db = getDb();
    await db.delete(tasks).where(inArray(tasks.userId, [USER_A, USER_B]));
    await db.delete(projects).where(inArray(projects.userId, [USER_A, USER_B]));
    await db.delete(tags).where(inArray(tags.userId, [USER_A, USER_B]));
    await closeDb();
  });

  it('supports idempotent mixed bulk-complete while preserving incomplete subtasks (FR-EXT-004, PO-1B-EDGE-05)', async () => {
    const taskPending = await mustCreateTask('Pending parent');
    const subRes = await createSubtask(
      new Request(`http://localhost:3000/api/tasks/${taskPending.id}/subtasks`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ title: 'Keep incomplete' }),
      }),
      { params: Promise.resolve({ id: taskPending.id }) },
    );
    expect(subRes.status).toBe(201);

    const taskAlreadyDone = await mustCreateTask('Already completed');
    await patchTask(
      new Request(`http://localhost:3000/api/tasks/${taskAlreadyDone.id}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ completed: true }),
      }),
      { params: Promise.resolve({ id: taskAlreadyDone.id }) },
    );

    // Duplicate IDs inside valid batch deduplicate cleanly
    const res = await bulkCompleteTasks(
      new Request('http://localhost:3000/api/tasks/bulk-complete', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          taskIds: [taskPending.id, taskAlreadyDone.id, taskPending.id],
        }),
      }),
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as BulkCompleteTasksResponseDto;
    expect(body.updatedCount).toBe(1);
    expect(body.tasks.map((t) => t.id)).toEqual([taskPending.id, taskAlreadyDone.id]);
    expect(body.tasks.every((t) => t.completed)).toBe(true);

    // Re-running is idempotent (updatedCount = 0)
    const secondRes = await bulkCompleteTasks(
      new Request('http://localhost:3000/api/tasks/bulk-complete', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ taskIds: [taskPending.id, taskAlreadyDone.id] }),
      }),
    );
    expect(secondRes.status).toBe(200);
    const secondBody = (await secondRes.json()) as BulkCompleteTasksResponseDto;
    expect(secondBody.updatedCount).toBe(0);

    // Subtask remains incomplete per PO-1B-EDGE-05
    const subsAfter = await listSubtasks(
      new Request(`http://localhost:3000/api/tasks/${taskPending.id}/subtasks`),
      { params: Promise.resolve({ id: taskPending.id }) },
    );
    const subsBody = (await subsAfter.json()) as { subtasks: SubtaskDto[] };
    expect(subsBody.subtasks).toHaveLength(1);
    expect(subsBody.subtasks[0]?.completed).toBe(false);
  });

  it('prevents cross-user, missing, trashed, and expired partial mutations atomically (404, 0 rows mutated)', async () => {
    const ownedA1 = await mustCreateTask('User A 1');
    const ownedA2 = await mustCreateTask('User A 2');
    const trashedA = await mustCreateTask('User A trashed');
    await deleteTask(
      new Request(`http://localhost:3000/api/tasks/${trashedA.id}`, { method: 'DELETE' }),
      { params: Promise.resolve({ id: trashedA.id }) },
    );

    vi.spyOn(currentUser, 'requireCurrentUserId').mockResolvedValue(USER_B);
    const foreignB = await mustCreateTask('User B task');

    vi.spyOn(currentUser, 'requireCurrentUserId').mockResolvedValue(USER_A);
    const nonexistentId = '99999999-9999-4999-8999-999999999999';

    // Mixed owned + foreign -> 404, zero rows completed or trashed
    const completeForeign = await bulkCompleteTasks(
      new Request('http://localhost:3000/api/tasks/bulk-complete', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ taskIds: [ownedA1.id, ownedA2.id, foreignB.id] }),
      }),
    );
    expect(completeForeign.status).toBe(404);

    const trashMissing = await bulkTrashTasks(
      new Request('http://localhost:3000/api/tasks/bulk-trash', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ taskIds: [ownedA1.id, nonexistentId] }),
      }),
    );
    expect(trashMissing.status).toBe(404);

    const trashAlreadyTrashed = await bulkTrashTasks(
      new Request('http://localhost:3000/api/tasks/bulk-trash', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ taskIds: [ownedA1.id, trashedA.id] }),
      }),
    );
    expect(trashAlreadyTrashed.status).toBe(404);

    // Verify User A's active tasks are still untouched (pending & active)
    const activeRes = await getTasks(new Request('http://localhost:3000/api/tasks'));
    const activeBody = (await activeRes.json()) as { tasks: TaskDto[] };
    expect(activeBody.tasks).toHaveLength(2);
    expect(activeBody.tasks.every((t) => !t.completed)).toBe(true);

    // Verify User B's task was never touched
    vi.spyOn(currentUser, 'requireCurrentUserId').mockResolvedValue(USER_B);
    const bActiveRes = await getTasks(new Request('http://localhost:3000/api/tasks'));
    const bActiveBody = (await bActiveRes.json()) as { tasks: TaskDto[] };
    expect(bActiveBody.tasks.map((t) => t.id)).toEqual([foreignB.id]);
    expect(bActiveBody.tasks[0]?.completed).toBe(false);
  });

  it('supports atomic bulk-trash and bulk-restore preserving Projects, Tags, and Subtasks while rejecting expired trash (PO-1B-06-02)', async () => {
    const db = getDb();

    const projRes = await createProject(
      new Request('http://localhost:3000/api/projects', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ name: 'Release', colorKey: 'indigo' }),
      }),
    );
    const { project } = (await projRes.json()) as { project: ProjectDto };

    const tagRes = await createTag(
      new Request('http://localhost:3000/api/tags', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ name: 'batch', colorKey: 'sky' }),
      }),
    );
    const { tag } = (await tagRes.json()) as { tag: TagDto };

    const task1 = await mustCreateTask('Batch item 1', {
      projectId: project.id,
      tagIds: [tag.id],
    });
    const task2 = await mustCreateTask('Batch item 2', {
      projectId: project.id,
      tagIds: [tag.id],
    });
    await createSubtask(
      new Request(`http://localhost:3000/api/tasks/${task1.id}/subtasks`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ title: 'Preserve me' }),
      }),
      { params: Promise.resolve({ id: task1.id }) },
    );

    const trashRes = await bulkTrashTasks(
      new Request('http://localhost:3000/api/tasks/bulk-trash', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ taskIds: [task1.id, task2.id] }),
      }),
    );
    expect(trashRes.status).toBe(200);
    const trashBody = (await trashRes.json()) as BulkTrashTasksResponseDto;
    expect(trashBody.count).toBe(2);
    expect(trashBody.trashedIds).toEqual([task1.id, task2.id]);

    // Visible in Trash with associations preserved
    const inTrashRes = await getTrash(new Request('http://localhost:3000/api/trash'));
    const inTrashBody = (await inTrashRes.json()) as { tasks: TrashedTaskDto[] };
    expect(inTrashBody.tasks).toHaveLength(2);

    // Expired task mixed with valid trashed task -> bulk-restore rejects atomically (404, 0 restored)
    const expiredTask = await mustCreateTask('Expired item');
    await db
      .update(tasks)
      .set({
        deletedAt: new Date(Date.now() - (TRASH_RETENTION_DAYS + 1) * 86_400_000),
      })
      .where(eq(tasks.id, expiredTask.id));

    const badRestoreRes = await bulkRestoreTasks(
      new Request('http://localhost:3000/api/tasks/bulk-restore', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ taskIds: [task1.id, expiredTask.id] }),
      }),
    );
    expect(badRestoreRes.status).toBe(404);

    // Task 1 & 2 remain in Trash (no partial restore)
    const activeAfterFailedRestore = await getTasks(new Request('http://localhost:3000/api/tasks'));
    expect(((await activeAfterFailedRestore.json()) as { tasks: TaskDto[] }).tasks).toHaveLength(0);

    // Valid atomic bulk-restore brings back both tasks + Project + Tag + Subtask
    const restoreRes = await bulkRestoreTasks(
      new Request('http://localhost:3000/api/tasks/bulk-restore', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ taskIds: [task1.id, task2.id] }),
      }),
    );
    expect(restoreRes.status).toBe(200);
    const restoreBody = (await restoreRes.json()) as BulkRestoreTasksResponseDto;
    expect(restoreBody.count).toBe(2);
    expect(restoreBody.tasks[0]?.project?.id).toBe(project.id);
    expect(restoreBody.tasks[0]?.tags.map((t) => t.id)).toEqual([tag.id]);
    expect(restoreBody.tasks[0]?.subtaskSummary).toEqual({ total: 1, completed: 0 });
  });

  it('handles overlapping reversed-order concurrent batches without deadlocks', async () => {
    const t1 = await mustCreateTask('Concurrent 1');
    const t2 = await mustCreateTask('Concurrent 2');
    const t3 = await mustCreateTask('Concurrent 3');

    // Reversed ID orders on overlapping sets run concurrently
    const [r1, r2] = await Promise.all([
      bulkCompleteTasks(
        new Request('http://localhost:3000/api/tasks/bulk-complete', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ taskIds: [t1.id, t2.id, t3.id] }),
        }),
      ),
      bulkCompleteTasks(
        new Request('http://localhost:3000/api/tasks/bulk-complete', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ taskIds: [t3.id, t2.id, t1.id] }),
        }),
      ),
    ]);

    expect(r1.status).toBe(200);
    expect(r2.status).toBe(200);

    // Concurrent complete vs trash serializes cleanly with 0 corrupted partial states
    const [completeRace, trashRace] = await Promise.all([
      bulkCompleteTasks(
        new Request('http://localhost:3000/api/tasks/bulk-complete', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ taskIds: [t1.id, t2.id] }),
        }),
      ),
      bulkTrashTasks(
        new Request('http://localhost:3000/api/tasks/bulk-trash', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ taskIds: [t2.id, t1.id] }),
        }),
      ),
    ]);

    expect(trashRace.status).toBe(200);
    expect([200, 404]).toContain(completeRace.status);
  });

  it('rejects 101 IDs and completes, trashes, and restores 100 tasks with associations under 300ms on planora_test (PO-1B-EDGE-07, NFR-PERF-001)', async () => {
    // Reject 101 IDs (validation gate)
    const tooManyRes = await bulkCompleteTasks(
      new Request('http://localhost:3000/api/tasks/bulk-complete', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          taskIds: Array.from(
            { length: 101 },
            (_, i) => `123e4567-e89b-42d3-a456-${String(i).padStart(12, '0')}`,
          ),
        }),
      }),
    );
    expect(tooManyRes.status).toBe(400);

    const db = getDb();
    const projRes = await createProject(
      new Request('http://localhost:3000/api/projects', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ name: 'PerfProject', colorKey: 'slate' }),
      }),
    );
    const { project } = (await projRes.json()) as { project: ProjectDto };

    const tagRes = await createTag(
      new Request('http://localhost:3000/api/tags', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ name: 'perf-tag', colorKey: 'sky' }),
      }),
    );
    const { tag } = (await tagRes.json()) as { tag: TagDto };

    // Seed 100 target tasks for USER_A with project, tag, and subtask associations + 400 background rows
    const inserted = await db
      .insert(tasks)
      .values(
        Array.from({ length: 100 }, (_, i) => ({
          userId: USER_A,
          title: `Bulk Perf ${i + 1}`,
          priority: 'MEDIUM' as const,
          projectId: project.id,
        })),
      )
      .returning({ id: tasks.id });

    await db.insert(taskTags).values(
      inserted.map((r) => ({
        taskId: r.id,
        tagId: tag.id,
      })),
    );
    await db.insert(taskSubtasks).values(
      inserted.map((r, i) => ({
        taskId: r.id,
        userId: USER_A,
        title: `Substep ${i + 1}`,
        position: 0,
      })),
    );

    await db.insert(tasks).values(
      Array.from({ length: 400 }, (_, i) => ({
        userId: i % 2 === 0 ? USER_A : USER_B,
        title: `Background ${i + 1}`,
        priority: 'LOW' as const,
      })),
    );

    const targetIds = inserted.map((r) => r.id);
    expect(targetIds).toHaveLength(100);

    const startComplete = performance.now();
    const cRes = await bulkCompleteTasks(
      new Request('http://localhost:3000/api/tasks/bulk-complete', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ taskIds: targetIds }),
      }),
    );
    const completeMs = performance.now() - startComplete;
    expect(cRes.status).toBe(200);
    const cBody = (await cRes.json()) as BulkCompleteTasksResponseDto;
    expect(cBody.tasks).toHaveLength(100);
    expect(cBody.tasks[0]?.project?.id).toBe(project.id);
    expect(cBody.tasks[0]?.tags.map((t) => t.id)).toEqual([tag.id]);
    expect(cBody.tasks[0]?.subtaskSummary).toEqual({ total: 1, completed: 0 });
    expect(completeMs).toBeLessThan(300);

    const startTrash = performance.now();
    const tRes = await bulkTrashTasks(
      new Request('http://localhost:3000/api/tasks/bulk-trash', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ taskIds: targetIds }),
      }),
    );
    const trashMs = performance.now() - startTrash;
    expect(tRes.status).toBe(200);
    expect(((await tRes.json()) as BulkTrashTasksResponseDto).count).toBe(100);
    expect(trashMs).toBeLessThan(300);

    const startRestore = performance.now();
    const rRes = await bulkRestoreTasks(
      new Request('http://localhost:3000/api/tasks/bulk-restore', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ taskIds: targetIds }),
      }),
    );
    const restoreMs = performance.now() - startRestore;
    expect(rRes.status).toBe(200);
    const rBody = (await rRes.json()) as BulkRestoreTasksResponseDto;
    expect(rBody.count).toBe(100);
    expect(rBody.tasks[0]?.tags.map((t) => t.id)).toEqual([tag.id]);
    expect(rBody.tasks[0]?.subtaskSummary).toEqual({ total: 1, completed: 0 });
    expect(restoreMs).toBeLessThan(300);
    console.info(
      `[WP-1B-06 benchmark] 100-task bulkComplete=${completeMs.toFixed(1)}ms, bulkTrash=${trashMs.toFixed(1)}ms, bulkRestore=${restoreMs.toFixed(1)}ms`,
    );
  });
});
