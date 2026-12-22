import { eq, inArray } from 'drizzle-orm';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { POST as createProject } from '@/app/api/projects/route';
import { POST as createTag } from '@/app/api/tags/route';
import { GET as getTasks, POST as createTask } from '@/app/api/tasks/route';
import { DELETE as deleteTask, GET as getTaskById } from '@/app/api/tasks/[id]/route';
import { POST as completeTask } from '@/app/api/tasks/[id]/complete/route';
import { POST as restoreTask } from '@/app/api/tasks/[id]/restore/route';
import { GET as getSubtasks, POST as createSubtask } from '@/app/api/tasks/[id]/subtasks/route';
import {
  DELETE as deleteSubtask,
  PATCH as patchSubtask,
} from '@/app/api/tasks/[id]/subtasks/[subtaskId]/route';
import { GET as getTrash } from '@/app/api/trash/route';
import { DELETE as permanentDeleteTask } from '@/app/api/trash/[id]/route';
import { closeDb, getDb } from '@/db/client';
import { projects, tags, tasks, taskSubtasks } from '@/db/schema';
import * as currentUser from '@/lib/current-user';
import { getTrashCutoffDate } from '@/lib/dates';
import type { ProjectDto } from '@/validation/project.schema';
import { MAX_SUBTASKS_PER_TASK, type SubtaskDto } from '@/validation/subtask.schema';
import type { TagDto } from '@/validation/tag.schema';
import type { TaskDto, TrashedTaskDto } from '@/validation/task.schema';

const USER_A = 'subtask-test-user-a';
const USER_B = 'subtask-test-user-b';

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

async function mustCreateSubtask(
  taskId: string,
  title: string,
): Promise<{ subtask: SubtaskDto; task: TaskDto }> {
  const res = await createSubtask(
    new Request(`http://localhost:3000/api/tasks/${taskId}/subtasks`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ title }),
    }),
    { params: Promise.resolve({ id: taskId }) },
  );
  expect(res.status).toBe(201);
  return (await res.json()) as { subtask: SubtaskDto; task: TaskDto };
}

describe('Subtasks REST API integration tests (FR-EXT-002, D-046, PO-1B-EDGE-05)', () => {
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

  it('supports CRUD, deterministic ordering, and 2-user IDOR isolation (FR-EXT-002, FR-TASK-010)', async () => {
    const parent = await mustCreateTask('Build checklist feature');
    expect(parent.subtaskSummary).toEqual({ total: 0, completed: 0 });

    const { subtask: s1 } = await mustCreateSubtask(parent.id, 'Schema');
    const { subtask: s2 } = await mustCreateSubtask(parent.id, 'API');
    const { subtask: s3, task: afterCreate3 } = await mustCreateSubtask(parent.id, 'UI');

    expect([s1.position, s2.position, s3.position]).toEqual([0, 1, 2]);
    expect(afterCreate3.subtaskSummary).toEqual({ total: 3, completed: 0 });

    const listRes = await getSubtasks(
      new Request(`http://localhost:3000/api/tasks/${parent.id}/subtasks`),
      { params: Promise.resolve({ id: parent.id }) },
    );
    expect(listRes.status).toBe(200);
    const listBody = (await listRes.json()) as { task: TaskDto; subtasks: SubtaskDto[] };
    expect(listBody.subtasks.map((s) => s.title)).toEqual(['Schema', 'API', 'UI']);

    const renameRes = await patchSubtask(
      new Request(`http://localhost:3000/api/tasks/${parent.id}/subtasks/${s2.id}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ title: 'API & validation' }),
      }),
      { params: Promise.resolve({ id: parent.id, subtaskId: s2.id }) },
    );
    expect(renameRes.status).toBe(200);
    const renameBody = (await renameRes.json()) as { subtask: SubtaskDto; task: TaskDto };
    expect(renameBody.subtask.title).toBe('API & validation');

    // Cross-user access must return 404 across all subtask endpoints
    vi.spyOn(currentUser, 'requireCurrentUserId').mockResolvedValue(USER_B);
    expect(
      (
        await getSubtasks(new Request(`http://localhost:3000/api/tasks/${parent.id}/subtasks`), {
          params: Promise.resolve({ id: parent.id }),
        })
      ).status,
    ).toBe(404);
    expect(
      (
        await createSubtask(
          new Request(`http://localhost:3000/api/tasks/${parent.id}/subtasks`, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ title: 'Hijack' }),
          }),
          { params: Promise.resolve({ id: parent.id }) },
        )
      ).status,
    ).toBe(404);
    expect(
      (
        await patchSubtask(
          new Request(`http://localhost:3000/api/tasks/${parent.id}/subtasks/${s1.id}`, {
            method: 'PATCH',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ completed: true }),
          }),
          { params: Promise.resolve({ id: parent.id, subtaskId: s1.id }) },
        )
      ).status,
    ).toBe(404);
    expect(
      (
        await deleteSubtask(
          new Request(`http://localhost:3000/api/tasks/${parent.id}/subtasks/${s1.id}`, {
            method: 'DELETE',
          }),
          { params: Promise.resolve({ id: parent.id, subtaskId: s1.id }) },
        )
      ).status,
    ).toBe(404);

    // Owner deletes middle subtask and verifies remaining deterministic order
    vi.spyOn(currentUser, 'requireCurrentUserId').mockResolvedValue(USER_A);
    const delRes = await deleteSubtask(
      new Request(`http://localhost:3000/api/tasks/${parent.id}/subtasks/${s2.id}`, {
        method: 'DELETE',
      }),
      { params: Promise.resolve({ id: parent.id, subtaskId: s2.id }) },
    );
    expect(delRes.status).toBe(200);
    const delBody = (await delRes.json()) as { task: TaskDto };
    expect(delBody.task.subtaskSummary).toEqual({ total: 2, completed: 0 });

    const listAfterDel = (await (
      await getSubtasks(new Request(`http://localhost:3000/api/tasks/${parent.id}/subtasks`), {
        params: Promise.resolve({ id: parent.id }),
      })
    ).json()) as { subtasks: SubtaskDto[] };
    expect(listAfterDel.subtasks.map((s) => s.title)).toEqual(['Schema', 'UI']);
  });

  it('rejects nested subtasks when a subtaskId is passed as parent taskId (D-046)', async () => {
    const parent = await mustCreateTask('Top-level parent');
    const { subtask } = await mustCreateSubtask(parent.id, 'Child item');

    const nestedAttempt = await createSubtask(
      new Request(`http://localhost:3000/api/tasks/${subtask.id}/subtasks`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ title: 'Grandchild attempt' }),
      }),
      { params: Promise.resolve({ id: subtask.id }) },
    );
    expect(nestedAttempt.status).toBe(404);

    const db = getDb();
    const rows = await db.select().from(taskSubtasks).where(eq(taskSubtasks.userId, USER_A));
    expect(rows).toHaveLength(1);
  });

  it('enforces D-046 auto-complete and PO-1B-EDGE-05 parent completion rules', async () => {
    const parent = await mustCreateTask('Ship release');
    const { subtask: s1 } = await mustCreateSubtask(parent.id, 'Run checks');
    const { subtask: s2 } = await mustCreateSubtask(parent.id, 'Tag release');

    // Completing 1 of 2 keeps parent pending
    const p1 = await patchSubtask(
      new Request(`http://localhost:3000/api/tasks/${parent.id}/subtasks/${s1.id}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ completed: true }),
      }),
      { params: Promise.resolve({ id: parent.id, subtaskId: s1.id }) },
    );
    expect(p1.status).toBe(200);
    const body1 = (await p1.json()) as { task: TaskDto };
    expect(body1.task.completed).toBe(false);
    expect(body1.task.subtaskSummary).toEqual({ total: 2, completed: 1 });

    // Completing final subtask auto-completes parent (D-046)
    const p2 = await patchSubtask(
      new Request(`http://localhost:3000/api/tasks/${parent.id}/subtasks/${s2.id}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ completed: true }),
      }),
      { params: Promise.resolve({ id: parent.id, subtaskId: s2.id }) },
    );
    expect(p2.status).toBe(200);
    const body2 = (await p2.json()) as { task: TaskDto };
    expect(body2.task.completed).toBe(true);
    expect(body2.task.subtaskSummary).toEqual({ total: 2, completed: 2 });

    // Reopening a subtask does NOT auto-reopen parent (PO-1B-EDGE-05)
    const reopenRes = await patchSubtask(
      new Request(`http://localhost:3000/api/tasks/${parent.id}/subtasks/${s1.id}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ completed: false }),
      }),
      { params: Promise.resolve({ id: parent.id, subtaskId: s1.id }) },
    );
    expect(reopenRes.status).toBe(200);
    const reopenBody = (await reopenRes.json()) as { subtask: SubtaskDto; task: TaskDto };
    expect(reopenBody.subtask.completed).toBe(false);
    expect(reopenBody.task.completed).toBe(true);

    // Adding a new pending subtask to already-completed parent leaves parent completed
    const { task: afterAddOnCompleted } = await mustCreateSubtask(parent.id, 'Post-release note');
    expect(afterAddOnCompleted.completed).toBe(true);
    expect(afterAddOnCompleted.subtaskSummary).toEqual({ total: 3, completed: 1 });

    // Independent manual parent completion leaves incomplete subtasks false (PO-1B-EDGE-05)
    const manualParent = await mustCreateTask('Manual parent');
    const { subtask: pendingSub } = await mustCreateSubtask(manualParent.id, 'Optional check');
    const manualCompleteRes = await completeTask(
      new Request(`http://localhost:3000/api/tasks/${manualParent.id}/complete`, {
        method: 'POST',
      }),
      { params: Promise.resolve({ id: manualParent.id }) },
    );
    expect(manualCompleteRes.status).toBe(200);
    const manualCompleteBody = (await manualCompleteRes.json()) as { task: TaskDto };
    expect(manualCompleteBody.task.completed).toBe(true);
    const manualList = (await (
      await getSubtasks(
        new Request(`http://localhost:3000/api/tasks/${manualParent.id}/subtasks`),
        {
          params: Promise.resolve({ id: manualParent.id }),
        },
      )
    ).json()) as { subtasks: SubtaskDto[] };
    expect(manualList.subtasks[0]?.id).toBe(pendingSub.id);
    expect(manualList.subtasks[0]?.completed).toBe(false);

    // Deleting last remaining subtask (1 -> 0) does NOT auto-complete parent
    const zeroSubParent = await mustCreateTask('Zero-subtask boundary');
    const { subtask: onlySub } = await mustCreateSubtask(zeroSubParent.id, 'Single item');
    const delOnly = await deleteSubtask(
      new Request(`http://localhost:3000/api/tasks/${zeroSubParent.id}/subtasks/${onlySub.id}`, {
        method: 'DELETE',
      }),
      { params: Promise.resolve({ id: zeroSubParent.id, subtaskId: onlySub.id }) },
    );
    expect(delOnly.status).toBe(200);
    const delOnlyBody = (await delOnly.json()) as { task: TaskDto };
    expect(delOnlyBody.task.completed).toBe(false);
    expect(delOnlyBody.task.subtaskSummary).toEqual({ total: 0, completed: 0 });

    // Deleting sole pending subtask when completed subtasks remain auto-completes parent
    const delPendingParent = await mustCreateTask('Delete pending tail');
    const { subtask: doneSub } = await mustCreateSubtask(delPendingParent.id, 'Done');
    const { subtask: pendingTail } = await mustCreateSubtask(delPendingParent.id, 'Drop me');
    await patchSubtask(
      new Request(`http://localhost:3000/api/tasks/${delPendingParent.id}/subtasks/${doneSub.id}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ completed: true }),
      }),
      { params: Promise.resolve({ id: delPendingParent.id, subtaskId: doneSub.id }) },
    );
    const delTailRes = await deleteSubtask(
      new Request(
        `http://localhost:3000/api/tasks/${delPendingParent.id}/subtasks/${pendingTail.id}`,
        { method: 'DELETE' },
      ),
      { params: Promise.resolve({ id: delPendingParent.id, subtaskId: pendingTail.id }) },
    );
    expect(delTailRes.status).toBe(200);
    const delTailBody = (await delTailRes.json()) as { task: TaskDto };
    expect(delTailBody.task.completed).toBe(true);
    expect(delTailBody.task.subtaskSummary).toEqual({ total: 1, completed: 1 });
  });

  it('guarantees parent auto-completion under concurrent Promise.all subtask completions', async () => {
    const parent = await mustCreateTask('Concurrent completion parent');
    const { subtask: s1 } = await mustCreateSubtask(parent.id, 'Parallel A');
    const { subtask: s2 } = await mustCreateSubtask(parent.id, 'Parallel B');

    const [res1, res2] = await Promise.all([
      patchSubtask(
        new Request(`http://localhost:3000/api/tasks/${parent.id}/subtasks/${s1.id}`, {
          method: 'PATCH',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ completed: true }),
        }),
        { params: Promise.resolve({ id: parent.id, subtaskId: s1.id }) },
      ),
      patchSubtask(
        new Request(`http://localhost:3000/api/tasks/${parent.id}/subtasks/${s2.id}`, {
          method: 'PATCH',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ completed: true }),
        }),
        { params: Promise.resolve({ id: parent.id, subtaskId: s2.id }) },
      ),
    ]);

    expect(res1.status).toBe(200);
    expect(res2.status).toBe(200);

    const parentRes = await getTaskById(
      new Request(`http://localhost:3000/api/tasks/${parent.id}`),
      { params: Promise.resolve({ id: parent.id }) },
    );
    expect(parentRes.status).toBe(200);
    const parentBody = (await parentRes.json()) as { task: TaskDto };
    expect(parentBody.task.completed).toBe(true);
    expect(parentBody.task.subtaskSummary).toEqual({ total: 2, completed: 2 });

    const listBody = (await (
      await getSubtasks(new Request(`http://localhost:3000/api/tasks/${parent.id}/subtasks`), {
        params: Promise.resolve({ id: parent.id }),
      })
    ).json()) as { subtasks: SubtaskDto[] };
    expect(listBody.subtasks.every((s) => s.completed)).toBe(true);
  });

  it('enforces 50-subtask cap including concurrent creation at boundary (PO-1B-EDGE-07)', async () => {
    const parent = await mustCreateTask('Cap boundary task');
    const db = getDb();

    await db.insert(taskSubtasks).values(
      Array.from({ length: MAX_SUBTASKS_PER_TASK - 1 }, (_, i) => ({
        taskId: parent.id,
        userId: USER_A,
        title: `Step ${i + 1}`,
        completed: false,
        position: i,
      })),
    );

    // Concurrent creation at 49 subtasks: exactly 1 succeeds (201), 1 rejected (400)
    const [r1, r2] = await Promise.all([
      createSubtask(
        new Request(`http://localhost:3000/api/tasks/${parent.id}/subtasks`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ title: '50th race A' }),
        }),
        { params: Promise.resolve({ id: parent.id }) },
      ),
      createSubtask(
        new Request(`http://localhost:3000/api/tasks/${parent.id}/subtasks`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ title: '50th race B' }),
        }),
        { params: Promise.resolve({ id: parent.id }) },
      ),
    ]);

    const statuses = [r1.status, r2.status].sort((a, b) => a - b);
    expect(statuses).toEqual([201, 400]);

    const listBody = (await (
      await getSubtasks(new Request(`http://localhost:3000/api/tasks/${parent.id}/subtasks`), {
        params: Promise.resolve({ id: parent.id }),
      })
    ).json()) as { subtasks: SubtaskDto[] };
    expect(listBody.subtasks).toHaveLength(MAX_SUBTASKS_PER_TASK);
  });

  it('preserves subtasks, projects, and tags across Trash/Restore and cascades on permanent delete & 30-day purge (AC-1B-007)', async () => {
    const projRes = await createProject(
      new Request('http://localhost:3000/api/projects', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ name: 'Checklist Project', colorKey: 'indigo' }),
      }),
    );
    const { project } = (await projRes.json()) as { project: ProjectDto };

    const tagRes = await createTag(
      new Request('http://localhost:3000/api/tags', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ name: 'critical', colorKey: 'rose' }),
      }),
    );
    const { tag } = (await tagRes.json()) as { tag: TagDto };

    const parent = await mustCreateTask('Trashed parent with checklist', {
      projectId: project.id,
      tagIds: [tag.id],
    });
    const { subtask: s1 } = await mustCreateSubtask(parent.id, 'Keep across trash');
    await mustCreateSubtask(parent.id, 'Keep completed state');
    await patchSubtask(
      new Request(`http://localhost:3000/api/tasks/${parent.id}/subtasks/${s1.id}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ completed: true }),
      }),
      { params: Promise.resolve({ id: parent.id, subtaskId: s1.id }) },
    );

    // Move parent to Trash -> soft-delete preserves subtask rows, rejects mutations (404)
    expect(
      (
        await deleteTask(
          new Request(`http://localhost:3000/api/tasks/${parent.id}`, { method: 'DELETE' }),
          {
            params: Promise.resolve({ id: parent.id }),
          },
        )
      ).status,
    ).toBe(204);

    expect(
      (
        await getSubtasks(new Request(`http://localhost:3000/api/tasks/${parent.id}/subtasks`), {
          params: Promise.resolve({ id: parent.id }),
        })
      ).status,
    ).toBe(404);
    expect(
      (
        await patchSubtask(
          new Request(`http://localhost:3000/api/tasks/${parent.id}/subtasks/${s1.id}`, {
            method: 'PATCH',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ title: 'Mutate while trashed' }),
          }),
          { params: Promise.resolve({ id: parent.id, subtaskId: s1.id }) },
        )
      ).status,
    ).toBe(404);

    const trashRes = await getTrash(new Request('http://localhost:3000/api/trash'));
    const trashBody = (await trashRes.json()) as { tasks: TrashedTaskDto[] };
    expect(trashBody.tasks).toHaveLength(1);
    expect(trashBody.tasks[0]?.subtaskSummary).toEqual({ total: 2, completed: 1 });
    expect(trashBody.tasks[0]?.project?.id).toBe(project.id);
    expect(trashBody.tasks[0]?.tags.map((t) => t.id)).toEqual([tag.id]);

    // Restore parent -> checklist, project, and tag restored intact
    const restoreRes = await restoreTask(
      new Request(`http://localhost:3000/api/tasks/${parent.id}/restore`, { method: 'POST' }),
      { params: Promise.resolve({ id: parent.id }) },
    );
    expect(restoreRes.status).toBe(200);
    const restoredBody = (await restoreRes.json()) as { task: TaskDto };
    expect(restoredBody.task.subtaskSummary).toEqual({ total: 2, completed: 1 });
    expect(restoredBody.task.project?.id).toBe(project.id);
    expect(restoredBody.task.tags.map((t) => t.id)).toEqual([tag.id]);

    // Trash & permanently delete -> ON DELETE CASCADE cleans up task_subtasks
    await deleteTask(
      new Request(`http://localhost:3000/api/tasks/${parent.id}`, { method: 'DELETE' }),
      {
        params: Promise.resolve({ id: parent.id }),
      },
    );
    expect(
      (
        await permanentDeleteTask(
          new Request(`http://localhost:3000/api/trash/${parent.id}`, { method: 'DELETE' }),
          { params: Promise.resolve({ id: parent.id }) },
        )
      ).status,
    ).toBe(204);

    const db = getDb();
    expect(await db.select().from(taskSubtasks).where(eq(taskSubtasks.taskId, parent.id))).toEqual(
      [],
    );

    // 30-day lazy purge also cascades subtasks
    const expiredParent = await mustCreateTask('Expired parent');
    await mustCreateSubtask(expiredParent.id, 'Expired subtask');
    const thirtyOneDaysAgo = new Date(getTrashCutoffDate().getTime() - 24 * 60 * 60 * 1000);
    await db
      .update(tasks)
      .set({ deletedAt: thirtyOneDaysAgo })
      .where(eq(tasks.id, expiredParent.id));

    const trashAfterExpiry = (await (
      await getTrash(new Request('http://localhost:3000/api/trash'))
    ).json()) as { tasks: TrashedTaskDto[] };
    expect(trashAfterExpiry.tasks).toEqual([]);
    expect(
      await db.select().from(taskSubtasks).where(eq(taskSubtasks.taskId, expiredParent.id)),
    ).toEqual([]);
    expect(
      (
        await getSubtasks(
          new Request(`http://localhost:3000/api/tasks/${expiredParent.id}/subtasks`),
          { params: Promise.resolve({ id: expiredParent.id }) },
        )
      ).status,
    ).toBe(404);
  });

  it('lists 1,000 tasks with batched subtaskSummary hydration under 300ms locally (NFR-PERF-001)', async () => {
    const db = getDb();
    const insertedParents = await db
      .insert(tasks)
      .values(
        Array.from({ length: 1000 }, (_, i) => ({
          userId: USER_A,
          title: `Perf task ${i + 1}`,
          priority: 'MEDIUM' as const,
        })),
      )
      .returning({ id: tasks.id });

    await db.insert(taskSubtasks).values(
      insertedParents.slice(0, 250).flatMap((p) => [
        { taskId: p.id, userId: USER_A, title: 'S1', completed: true, position: 0 },
        { taskId: p.id, userId: USER_A, title: 'S2', completed: false, position: 1 },
      ]),
    );

    const start = performance.now();
    const listRes = await getTasks(new Request('http://localhost:3000/api/tasks?limit=1000'));
    const durationMs = performance.now() - start;

    expect(listRes.status).toBe(200);
    const body = (await listRes.json()) as { tasks: TaskDto[] };
    expect(body.tasks).toHaveLength(1000);
    expect(durationMs).toBeLessThan(300);
  });
});
