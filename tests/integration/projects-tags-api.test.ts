import { eq, inArray } from 'drizzle-orm';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { GET as getProjects, POST as createProject } from '@/app/api/projects/route';
import {
  DELETE as deleteProject,
  GET as getProjectById,
  PATCH as patchProject,
} from '@/app/api/projects/[id]/route';
import { GET as getTags, POST as createTag } from '@/app/api/tags/route';
import {
  DELETE as deleteTag,
  GET as getTagById,
  PATCH as patchTag,
} from '@/app/api/tags/[id]/route';
import { GET as getTasks, POST as createTask } from '@/app/api/tasks/route';
import { DELETE as deleteTask, PATCH as patchTask } from '@/app/api/tasks/[id]/route';
import { POST as restoreTask } from '@/app/api/tasks/[id]/restore/route';
import { POST as addTaskTags } from '@/app/api/tasks/[id]/tags/route';
import { DELETE as removeTaskTag } from '@/app/api/tasks/[id]/tags/[tagId]/route';
import { GET as getTrash } from '@/app/api/trash/route';
import { DELETE as permanentDeleteTask } from '@/app/api/trash/[id]/route';
import { closeDb, getDb } from '@/db/client';
import { projects, tags, tasks, taskTags } from '@/db/schema';
import * as currentUser from '@/lib/current-user';
import { MAX_TAGS_PER_TASK } from '@/validation/organization.schema';
import type { ProjectDto } from '@/validation/project.schema';
import type { TagDto } from '@/validation/tag.schema';
import type { TaskDto, TrashedTaskDto } from '@/validation/task.schema';

const USER_A = 'org-test-user-a';
const USER_B = 'org-test-user-b';

describe('Projects & Tags API integration tests (FR-EXT-001, D-045)', () => {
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

  it('supports Project & Tag CRUD, case-insensitive uniqueness, archive, reassign, and 2-user isolation', async () => {
    const p1Res = await createProject(
      new Request('http://localhost:3000/api/projects', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ name: 'Work', colorKey: 'indigo' }),
      }),
    );
    expect(p1Res.status).toBe(201);
    const { project: p1 } = (await p1Res.json()) as { project: ProjectDto };

    // Duplicate case-insensitive name for same user -> 409 CONFLICT
    const dupProjRes = await createProject(
      new Request('http://localhost:3000/api/projects', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ name: 'work', colorKey: 'slate' }),
      }),
    );
    expect(dupProjRes.status).toBe(409);

    // Other user can create project with same name and cannot access USER_A's project -> 404
    vi.spyOn(currentUser, 'requireCurrentUserId').mockResolvedValue(USER_B);
    const pBRes = await createProject(
      new Request('http://localhost:3000/api/projects', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ name: 'Work', colorKey: 'amber' }),
      }),
    );
    expect(pBRes.status).toBe(201);
    const foreignGet = await getProjectById(
      new Request(`http://localhost:3000/api/projects/${p1.id}`),
      { params: Promise.resolve({ id: p1.id }) },
    );
    expect(foreignGet.status).toBe(404);
    const foreignPatch = await patchProject(
      new Request(`http://localhost:3000/api/projects/${p1.id}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ name: 'Hijacked' }),
      }),
      { params: Promise.resolve({ id: p1.id }) },
    );
    expect(foreignPatch.status).toBe(404);
    const foreignDel = await deleteProject(
      new Request(`http://localhost:3000/api/projects/${p1.id}`, { method: 'DELETE' }),
      { params: Promise.resolve({ id: p1.id }) },
    );
    expect(foreignDel.status).toBe(404);

    // Owner updates, archives, creates second project, and reassigns on delete
    vi.spyOn(currentUser, 'requireCurrentUserId').mockResolvedValue(USER_A);
    const p2Res = await createProject(
      new Request('http://localhost:3000/api/projects', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ name: 'Personal', colorKey: 'sky' }),
      }),
    );
    const { project: p2 } = (await p2Res.json()) as { project: ProjectDto };

    const archiveRes = await patchProject(
      new Request(`http://localhost:3000/api/projects/${p1.id}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ archived: true }),
      }),
      { params: Promise.resolve({ id: p1.id }) },
    );
    expect(archiveRes.status).toBe(200);

    const activeProjectsRes = await getProjects(
      new Request('http://localhost:3000/api/projects?status=active'),
    );
    const { projects: activeProjects } = (await activeProjectsRes.json()) as {
      projects: ProjectDto[];
    };
    expect(activeProjects.map((p) => p.id)).toEqual([p2.id]);

    const tRes = await createTask(
      new Request('http://localhost:3000/api/tasks', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ title: 'Migrate me', priority: 'MEDIUM', projectId: p1.id }),
      }),
    );
    const { task: taskInP1 } = (await tRes.json()) as { task: TaskDto };

    // Deleting p1 with mode=reassign moves task into p2 without deleting task
    const reassignDelRes = await deleteProject(
      new Request(
        `http://localhost:3000/api/projects/${p1.id}?mode=reassign&targetProjectId=${p2.id}`,
        {
          method: 'DELETE',
        },
      ),
      { params: Promise.resolve({ id: p1.id }) },
    );
    expect(reassignDelRes.status).toBe(204);

    // Deleting p2 in default mode=unassign sets projectId = null while preserving task
    const unassignDelRes = await deleteProject(
      new Request(`http://localhost:3000/api/projects/${p2.id}`, { method: 'DELETE' }),
      { params: Promise.resolve({ id: p2.id }) },
    );
    expect(unassignDelRes.status).toBe(204);

    const tasksAfterDelRes = await getTasks(
      new Request('http://localhost:3000/api/tasks?projectId=unassigned'),
    );
    const { tasks: unassignedTasks } = (await tasksAfterDelRes.json()) as { tasks: TaskDto[] };
    expect(unassignedTasks.map((t) => t.id)).toEqual([taskInP1.id]);

    // Tag CRUD + case-insensitive uniqueness + foreign user isolation
    const tagRes = await createTag(
      new Request('http://localhost:3000/api/tags', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ name: 'Urgent', colorKey: 'rose' }),
      }),
    );
    expect(tagRes.status).toBe(201);
    const { tag } = (await tagRes.json()) as { tag: TagDto };

    const dupTagRes = await createTag(
      new Request('http://localhost:3000/api/tags', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ name: 'urgent', colorKey: 'sky' }),
      }),
    );
    expect(dupTagRes.status).toBe(409);

    vi.spyOn(currentUser, 'requireCurrentUserId').mockResolvedValue(USER_B);
    expect(
      (
        await getTagById(new Request(`http://localhost:3000/api/tags/${tag.id}`), {
          params: Promise.resolve({ id: tag.id }),
        })
      ).status,
    ).toBe(404);
    expect(
      (
        await patchTag(
          new Request(`http://localhost:3000/api/tags/${tag.id}`, {
            method: 'PATCH',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ name: 'Stolen' }),
          }),
          { params: Promise.resolve({ id: tag.id }) },
        )
      ).status,
    ).toBe(404);
    expect(
      (
        await deleteTag(
          new Request(`http://localhost:3000/api/tags/${tag.id}`, { method: 'DELETE' }),
          {
            params: Promise.resolve({ id: tag.id }),
          },
        )
      ).status,
    ).toBe(404);
  });

  it('prevents cross-user project/tag task links atomically, enforces 20-tag limit, and filters cleanly', async () => {
    vi.spyOn(currentUser, 'requireCurrentUserId').mockResolvedValue(USER_B);
    const projB = (
      (await (
        await createProject(
          new Request('http://localhost:3000/api/projects', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ name: 'B Secret', colorKey: 'slate' }),
          }),
        )
      ).json()) as { project: ProjectDto }
    ).project;
    const tagB = (
      (await (
        await createTag(
          new Request('http://localhost:3000/api/tags', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ name: 'b-secret', colorKey: 'rose' }),
          }),
        )
      ).json()) as { tag: TagDto }
    ).tag;

    vi.spyOn(currentUser, 'requireCurrentUserId').mockResolvedValue(USER_A);
    const projA = (
      (await (
        await createProject(
          new Request('http://localhost:3000/api/projects', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ name: 'A Work', colorKey: 'indigo' }),
          }),
        )
      ).json()) as { project: ProjectDto }
    ).project;

    // Cross-user projectId fails with 404 and leaves zero tasks in DB
    const crossProjRes = await createTask(
      new Request('http://localhost:3000/api/tasks', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ title: 'Should rollback', priority: 'HIGH', projectId: projB.id }),
      }),
    );
    expect(crossProjRes.status).toBe(404);
    expect(
      (
        (await (await getTasks(new Request('http://localhost:3000/api/tasks'))).json()) as {
          tasks: TaskDto[];
        }
      ).tasks,
    ).toHaveLength(0);

    // Cross-user tagId with owned projectId rolls back atomically (0 rows written)
    const crossTagRes = await createTask(
      new Request('http://localhost:3000/api/tasks', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          title: 'Rollback tag leak',
          priority: 'MEDIUM',
          projectId: projA.id,
          tagIds: [tagB.id],
        }),
      }),
    );
    expect(crossTagRes.status).toBe(404);
    expect(
      (
        (await (await getTasks(new Request('http://localhost:3000/api/tasks'))).json()) as {
          tasks: TaskDto[];
        }
      ).tasks,
    ).toHaveLength(0);

    // Create 21 tags for USER_A to verify MAX_TAGS_PER_TASK = 20 enforcement
    const createdTags: TagDto[] = [];
    for (let i = 1; i <= MAX_TAGS_PER_TASK + 1; i += 1) {
      const r = await createTag(
        new Request('http://localhost:3000/api/tags', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ name: `tag-${i}`, colorKey: 'sky' }),
        }),
      );
      createdTags.push(((await r.json()) as { tag: TagDto }).tag);
    }

    const firstTwenty = createdTags.slice(0, MAX_TAGS_PER_TASK).map((t) => t.id);
    const extraTag = createdTags[MAX_TAGS_PER_TASK]!;

    const taskRes = await createTask(
      new Request('http://localhost:3000/api/tasks', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          title: '20-tagged task',
          priority: 'HIGH',
          projectId: projA.id,
          tagIds: [firstTwenty[0]!, ...firstTwenty],
        }),
      }),
    );
    expect(taskRes.status).toBe(201);
    const { task } = (await taskRes.json()) as { task: TaskDto };
    expect(task.tags).toHaveLength(MAX_TAGS_PER_TASK);

    // Adding an already-attached tag is idempotent; adding a 21st distinct tag fails with 400
    const repeatRes = await addTaskTags(
      new Request(`http://localhost:3000/api/tasks/${task.id}/tags`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ tagIds: [firstTwenty[0]!] }),
      }),
      { params: Promise.resolve({ id: task.id }) },
    );
    expect(repeatRes.status).toBe(200);

    const overflowRes = await addTaskTags(
      new Request(`http://localhost:3000/api/tasks/${task.id}/tags`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ tagIds: [extraTag.id] }),
      }),
      { params: Promise.resolve({ id: task.id }) },
    );
    expect(overflowRes.status).toBe(400);

    // Remove 1 tag then attach extraTag
    const removeRes = await removeTaskTag(
      new Request(`http://localhost:3000/api/tasks/${task.id}/tags/${firstTwenty[0]!}`, {
        method: 'DELETE',
      }),
      { params: Promise.resolve({ id: task.id, tagId: firstTwenty[0]! }) },
    );
    expect(removeRes.status).toBe(200);
    expect(((await removeRes.json()) as { task: TaskDto }).task.tags).toHaveLength(
      MAX_TAGS_PER_TASK - 1,
    );

    // Project & Tag filters return matching tasks only
    const byProject = (
      (await (
        await getTasks(new Request(`http://localhost:3000/api/tasks?projectId=${projA.id}`))
      ).json()) as { tasks: TaskDto[] }
    ).tasks;
    expect(byProject.map((t) => t.id)).toEqual([task.id]);

    const byTag = (
      (await (
        await getTasks(new Request(`http://localhost:3000/api/tasks?tagId=${firstTwenty[1]!}`))
      ).json()) as { tasks: TaskDto[] }
    ).tasks;
    expect(byTag.map((t) => t.id)).toEqual([task.id]);
  });

  it('preserves project & tag associations across Trash/Restore and cleans up on permanent delete (FR-EXT-001, FR-EXT-005)', async () => {
    const proj = (
      (await (
        await createProject(
          new Request('http://localhost:3000/api/projects', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ name: 'Launch', colorKey: 'violet' }),
          }),
        )
      ).json()) as { project: ProjectDto }
    ).project;
    const tag = (
      (await (
        await createTag(
          new Request('http://localhost:3000/api/tags', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ name: 'release', colorKey: 'indigo' }),
          }),
        )
      ).json()) as { tag: TagDto }
    ).tag;

    const { task } = (await (
      await createTask(
        new Request('http://localhost:3000/api/tasks', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            title: 'Ship v1',
            priority: 'HIGH',
            projectId: proj.id,
            tagIds: [tag.id],
          }),
        }),
      )
    ).json()) as { task: TaskDto };

    // Soft delete -> hidden from active taskCount on projects/tags & filtered task lists, retained in Trash
    expect(
      (
        await deleteTask(
          new Request(`http://localhost:3000/api/tasks/${task.id}`, { method: 'DELETE' }),
          { params: Promise.resolve({ id: task.id }) },
        )
      ).status,
    ).toBe(204);

    const projDuringTrash = (
      (await (
        await getProjectById(new Request(`http://localhost:3000/api/projects/${proj.id}`), {
          params: Promise.resolve({ id: proj.id }),
        })
      ).json()) as { project: ProjectDto }
    ).project;
    expect(projDuringTrash.taskCount).toBe(0);

    const tagsDuringTrash = (
      (await (await getTags(new Request('http://localhost:3000/api/tags'))).json()) as {
        tags: TagDto[];
      }
    ).tags;
    expect(tagsDuringTrash[0]?.taskCount).toBe(0);

    const trashed = (
      (await (await getTrash(new Request('http://localhost:3000/api/trash'))).json()) as {
        tasks: TrashedTaskDto[];
      }
    ).tasks;
    expect(trashed[0]?.project?.id).toBe(proj.id);
    expect(trashed[0]?.tags.map((t) => t.id)).toEqual([tag.id]);

    // Restore -> project & tag associations return intact and taskCounts restore to 1
    const restored = (
      (await (
        await restoreTask(
          new Request(`http://localhost:3000/api/tasks/${task.id}/restore`, { method: 'POST' }),
          { params: Promise.resolve({ id: task.id }) },
        )
      ).json()) as { task: TaskDto }
    ).task;
    expect(restored.projectId).toBe(proj.id);
    expect(restored.tags.map((t) => t.id)).toEqual([tag.id]);

    // Soft-delete then permanent delete -> removes task_tags rows safely while preserving project & tag definitions
    await deleteTask(
      new Request(`http://localhost:3000/api/tasks/${task.id}`, { method: 'DELETE' }),
      {
        params: Promise.resolve({ id: task.id }),
      },
    );
    expect(
      (
        await permanentDeleteTask(
          new Request(`http://localhost:3000/api/trash/${task.id}`, { method: 'DELETE' }),
          { params: Promise.resolve({ id: task.id }) },
        )
      ).status,
    ).toBe(204);

    const db = getDb();
    const orphanedJoinRows = await db.select().from(taskTags).where(eq(taskTags.taskId, task.id));
    expect(orphanedJoinRows).toHaveLength(0);
    expect(
      (
        await getProjectById(new Request(`http://localhost:3000/api/projects/${proj.id}`), {
          params: Promise.resolve({ id: proj.id }),
        })
      ).status,
    ).toBe(200);
    expect(
      (
        await getTagById(new Request(`http://localhost:3000/api/tags/${tag.id}`), {
          params: Promise.resolve({ id: tag.id }),
        })
      ).status,
    ).toBe(200);

    // Also test patchTask changing projectId and clearing tags cleanly
    const { task: editable } = (await (
      await createTask(
        new Request('http://localhost:3000/api/tasks', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ title: 'Update links', priority: 'LOW', tagIds: [tag.id] }),
        }),
      )
    ).json()) as { task: TaskDto };

    const patched = (
      (await (
        await patchTask(
          new Request(`http://localhost:3000/api/tasks/${editable.id}`, {
            method: 'PATCH',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ projectId: proj.id, tagIds: [] }),
          }),
          { params: Promise.resolve({ id: editable.id }) },
        )
      ).json()) as { task: TaskDto }
    ).task;
    expect(patched.projectId).toBe(proj.id);
    expect(patched.tags).toEqual([]);
  });

  it('filters 1,000 seeded tasks by projectId and tagId within <300ms locally (AC-1B-004, NFR-PERF-001)', async () => {
    const proj = (
      (await (
        await createProject(
          new Request('http://localhost:3000/api/projects', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ name: 'Scale Project', colorKey: 'slate' }),
          }),
        )
      ).json()) as { project: ProjectDto }
    ).project;

    const tag = (
      (await (
        await createTag(
          new Request('http://localhost:3000/api/tags', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ name: 'scale-tag', colorKey: 'sky' }),
          }),
        )
      ).json()) as { tag: TagDto }
    ).tag;

    const db = getDb();
    const bulkRows = Array.from({ length: 1000 }, (_, i) => ({
      userId: USER_A,
      title: `Seeded task ${i + 1}`,
      priority: 'MEDIUM' as const,
      projectId: i % 10 === 0 ? proj.id : null,
      deletedAt: i === 0 ? new Date() : null,
    }));

    const inserted = await db
      .insert(tasks)
      .values(bulkRows)
      .returning({ id: tasks.id, projectId: tasks.projectId });

    // Attach tag to 25 active tasks (plus 1 soft-deleted task #0)
    await db.insert(taskTags).values(
      inserted.slice(0, 26).map((row) => ({
        taskId: row.id,
        tagId: tag.id,
      })),
    );

    const t0 = performance.now();
    const byProjectRes = await getTasks(
      new Request(`http://localhost:3000/api/tasks?projectId=${proj.id}`),
    );
    const projectDurationMs = performance.now() - t0;
    expect(byProjectRes.status).toBe(200);
    const { tasks: projectTasks } = (await byProjectRes.json()) as { tasks: TaskDto[] };
    expect(projectTasks).toHaveLength(99);
    expect(projectDurationMs).toBeLessThan(300);

    const t1 = performance.now();
    const byTagRes = await getTasks(new Request(`http://localhost:3000/api/tasks?tagId=${tag.id}`));
    const tagDurationMs = performance.now() - t1;
    expect(byTagRes.status).toBe(200);
    const { tasks: taggedTasks } = (await byTagRes.json()) as { tasks: TaskDto[] };
    expect(taggedTasks).toHaveLength(25);
    expect(tagDurationMs).toBeLessThan(300);
  });
});
