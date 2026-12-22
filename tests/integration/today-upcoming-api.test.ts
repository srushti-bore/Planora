import { inArray } from 'drizzle-orm';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { POST as createProject } from '@/app/api/projects/route';
import { POST as createTag } from '@/app/api/tags/route';
import { GET as getTasks, POST as createTask } from '@/app/api/tasks/route';
import { DELETE as deleteTask, PATCH as patchTask } from '@/app/api/tasks/[id]/route';
import { POST as restoreTask } from '@/app/api/tasks/[id]/restore/route';
import { POST as createSubtask } from '@/app/api/tasks/[id]/subtasks/route';
import { PATCH as patchSubtask } from '@/app/api/tasks/[id]/subtasks/[subtaskId]/route';
import { GET as getToday } from '@/app/api/tasks/today/route';
import { GET as getUpcoming } from '@/app/api/tasks/upcoming/route';
import { closeDb, getDb } from '@/db/client';
import { projects, tags, tasks } from '@/db/schema';
import * as currentUser from '@/lib/current-user';
import {
  addCalendarDays,
  getUpcomingWindowBounds,
  getZonedDayBounds,
  zonedLocalToUtcDate,
} from '@/lib/dates';
import * as envModule from '@/lib/env';
import type { ProjectDto } from '@/validation/project.schema';
import type { SubtaskDto } from '@/validation/subtask.schema';
import type { TagDto } from '@/validation/tag.schema';
import type {
  TaskDto,
  TodayTasksResponseDto,
  UpcomingTasksResponseDto,
} from '@/validation/task.schema';

const USER_A = 'today-upcoming-user-a';
const USER_B = 'today-upcoming-user-b';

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

describe('Today & Upcoming REST API integration tests (FR-EXT-003, D-047, PO-1B-EDGE-06/07, PO-1B-05-01/02)', () => {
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

  it('buckets Overdue, Today (pending before completed), and Undated in APP_TIMEZONE with 2-user isolation', async () => {
    const timeZone = envModule.getEnv().APP_TIMEZONE;
    const now = new Date();
    const todayBounds = getZonedDayBounds(now, timeZone);

    const yesterdayLate = new Date(todayBounds.start.getTime() - 1000).toISOString(); // 23:59:59 yesterday
    const todayStart = todayBounds.start.toISOString(); // 00:00:00 today
    const todayLate = new Date(todayBounds.endExclusive.getTime() - 1000).toISOString(); // 23:59:59 today
    const tomorrowStart = todayBounds.endExclusive.toISOString(); // 00:00:00 tomorrow

    const overduePending = await mustCreateTask('Overdue pending', { dueDate: yesterdayLate });
    await mustCreateTask('Overdue completed', { dueDate: yesterdayLate });
    const overdueCompleted = await mustCreateTask('Overdue completed actual', {
      dueDate: yesterdayLate,
    });
    await patchTask(
      new Request(`http://localhost:3000/api/tasks/${overdueCompleted.id}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ completed: true }),
      }),
      { params: Promise.resolve({ id: overdueCompleted.id }) },
    );

    const todayCompleted = await mustCreateTask('Today completed', { dueDate: todayStart });
    await patchTask(
      new Request(`http://localhost:3000/api/tasks/${todayCompleted.id}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ completed: true }),
      }),
      { params: Promise.resolve({ id: todayCompleted.id }) },
    );
    const todayPending = await mustCreateTask('Today pending', { dueDate: todayLate });

    const undatedPending = await mustCreateTask('Undated pending');
    const undatedCompleted = await mustCreateTask('Undated completed');
    await patchTask(
      new Request(`http://localhost:3000/api/tasks/${undatedCompleted.id}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ completed: true }),
      }),
      { params: Promise.resolve({ id: undatedCompleted.id }) },
    );

    // Tomorrow task must NOT appear in Today
    await mustCreateTask('Tomorrow task', { dueDate: tomorrowStart });

    // User B tasks must NOT leak into User A
    vi.spyOn(currentUser, 'requireCurrentUserId').mockResolvedValue(USER_B);
    await mustCreateTask('User B today task', { dueDate: todayStart });
    await mustCreateTask('User B undated task');

    vi.spyOn(currentUser, 'requireCurrentUserId').mockResolvedValue(USER_A);
    const res = await getToday(new Request('http://localhost:3000/api/tasks/today'));
    expect(res.status).toBe(200);
    const body = (await res.json()) as TodayTasksResponseDto;

    expect(body.meta.todayDateKey).toBe(todayBounds.dateKey);
    expect(body.overdue.map((t) => t.id)).toContain(overduePending.id);
    expect(body.overdue.map((t) => t.id)).not.toContain(overdueCompleted.id);

    // PO-1B-05-01: Today's Tasks keeps completed tasks at the bottom after pending tasks
    expect(body.today.map((t) => t.id)).toEqual([todayPending.id, todayCompleted.id]);

    // Undated section includes pending undated only
    expect(body.undated.map((t) => t.id)).toEqual([undatedPending.id]);
    expect(body.undated.map((t) => t.id)).not.toContain(undatedCompleted.id);
  });

  it('enforces fixed 14-day Upcoming boundaries, rejects ?days=30, and honors PO-1B-05-02 Show completed toggle', async () => {
    const timeZone = envModule.getEnv().APP_TIMEZONE;
    const now = new Date();
    const todayBounds = getZonedDayBounds(now, timeZone);
    const window = getUpcomingWindowBounds(now, timeZone, 14);

    // Reject disallowed horizon override
    const badHorizon = await getUpcoming(
      new Request('http://localhost:3000/api/tasks/upcoming?days=30'),
    );
    expect(badHorizon.status).toBe(400);

    const [y15, m15, d15] = window.endDateKey.split('-').map(Number) as [number, number, number];
    const day15 = addCalendarDays(y15, m15, d15, 1);
    const day15Start = zonedLocalToUtcDate(day15.year, day15.month, day15.day, 0, 0, timeZone);

    // Excluded items: Overdue, Today, Undated, Day +15
    await mustCreateTask('Past due', {
      dueDate: new Date(todayBounds.start.getTime() - 60_000).toISOString(),
    });
    await mustCreateTask('Due today', { dueDate: todayBounds.start.toISOString() });
    await mustCreateTask('No date');
    await mustCreateTask('Day 15 excluded', { dueDate: day15Start.toISOString() });

    // Included items: Day +1 (00:00:00), Day +14 (23:59:59), and completed Day +1
    const day1Pending = await mustCreateTask('Tomorrow pending', {
      dueDate: window.start.toISOString(),
    });
    const day1Completed = await mustCreateTask('Tomorrow completed', {
      dueDate: new Date(window.start.getTime() + 3600_000).toISOString(),
    });
    await patchTask(
      new Request(`http://localhost:3000/api/tasks/${day1Completed.id}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ completed: true }),
      }),
      { params: Promise.resolve({ id: day1Completed.id }) },
    );

    const day14Pending = await mustCreateTask('Day 14 boundary', {
      dueDate: new Date(window.endExclusive.getTime() - 1000).toISOString(),
    });

    // Default Upcoming hides completed tasks
    const defaultRes = await getUpcoming(new Request('http://localhost:3000/api/tasks/upcoming'));
    expect(defaultRes.status).toBe(200);
    const defaultBody = (await defaultRes.json()) as UpcomingTasksResponseDto;
    expect(defaultBody.meta.days).toBe(14);
    expect(defaultBody.groups.map((g) => g.dateKey)).toEqual([
      window.startDateKey,
      window.endDateKey,
    ]);
    expect(defaultBody.groups[0]?.tasks.map((t) => t.id)).toEqual([day1Pending.id]);
    expect(defaultBody.groups[1]?.tasks.map((t) => t.id)).toEqual([day14Pending.id]);

    // Show completed reveals completed within the SAME 14-day window (still excludes Day +15 and Today)
    const withCompletedRes = await getUpcoming(
      new Request('http://localhost:3000/api/tasks/upcoming?includeCompleted=true'),
    );
    expect(withCompletedRes.status).toBe(200);
    const withCompletedBody = (await withCompletedRes.json()) as UpcomingTasksResponseDto;
    expect(withCompletedBody.groups.map((g) => g.dateKey)).toEqual([
      window.startDateKey,
      window.endDateKey,
    ]);
    expect(withCompletedBody.groups[0]?.tasks.map((t) => t.id)).toEqual([
      day1Pending.id,
      day1Completed.id,
    ]);
  });

  it('preserves Projects, Tags, Subtasks (D-046/PO-1B-EDGE-05), Trash/Restore, date moves, and /api/tasks backward compatibility', async () => {
    const timeZone = envModule.getEnv().APP_TIMEZONE;
    const now = new Date();
    const todayBounds = getZonedDayBounds(now, timeZone);
    const window = getUpcomingWindowBounds(now, timeZone, 14);

    const projRes = await createProject(
      new Request('http://localhost:3000/api/projects', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ name: 'Sprint', colorKey: 'sky' }),
      }),
    );
    const { project } = (await projRes.json()) as { project: ProjectDto };

    const tagRes = await createTag(
      new Request('http://localhost:3000/api/tags', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ name: 'focus', colorKey: 'indigo' }),
      }),
    );
    const { tag } = (await tagRes.json()) as { tag: TagDto };

    // Create undated task with project, tag, and 1 subtask -> starts in Undated
    const task = await mustCreateTask('Moveable task', {
      projectId: project.id,
      tagIds: [tag.id],
    });
    const subRes = await createSubtask(
      new Request(`http://localhost:3000/api/tasks/${task.id}/subtasks`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ title: 'Substep' }),
      }),
      { params: Promise.resolve({ id: task.id }) },
    );
    const { subtask } = (await subRes.json()) as { subtask: SubtaskDto };

    // Move to Today and auto-complete via final subtask (D-046)
    await patchTask(
      new Request(`http://localhost:3000/api/tasks/${task.id}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ dueDate: todayBounds.start.toISOString() }),
      }),
      { params: Promise.resolve({ id: task.id }) },
    );
    await patchSubtask(
      new Request(`http://localhost:3000/api/tasks/${task.id}/subtasks/${subtask.id}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ completed: true }),
      }),
      { params: Promise.resolve({ id: task.id, subtaskId: subtask.id }) },
    );

    const todayAfterAutoComplete = (await (
      await getToday(new Request('http://localhost:3000/api/tasks/today'))
    ).json()) as TodayTasksResponseDto;
    expect(todayAfterAutoComplete.today).toHaveLength(1);
    expect(todayAfterAutoComplete.today[0]?.completed).toBe(true);
    expect(todayAfterAutoComplete.today[0]?.project?.id).toBe(project.id);
    expect(todayAfterAutoComplete.today[0]?.tags.map((t) => t.id)).toEqual([tag.id]);
    expect(todayAfterAutoComplete.today[0]?.subtaskSummary).toEqual({ total: 1, completed: 1 });

    // Reopen parent and reschedule to Tomorrow -> moves to Upcoming with project/tag filter match
    await patchTask(
      new Request(`http://localhost:3000/api/tasks/${task.id}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ completed: false, dueDate: window.start.toISOString() }),
      }),
      { params: Promise.resolve({ id: task.id }) },
    );

    const filteredUpcoming = (await (
      await getUpcoming(
        new Request(
          `http://localhost:3000/api/tasks/upcoming?projectId=${project.id}&tagId=${tag.id}`,
        ),
      )
    ).json()) as UpcomingTasksResponseDto;
    expect(filteredUpcoming.groups).toHaveLength(1);
    expect(filteredUpcoming.groups[0]?.tasks[0]?.id).toBe(task.id);

    // Trash excludes task from Upcoming; Restore returns it
    await deleteTask(
      new Request(`http://localhost:3000/api/tasks/${task.id}`, { method: 'DELETE' }),
      {
        params: Promise.resolve({ id: task.id }),
      },
    );
    const upcomingWhileTrashed = (await (
      await getUpcoming(new Request('http://localhost:3000/api/tasks/upcoming'))
    ).json()) as UpcomingTasksResponseDto;
    expect(upcomingWhileTrashed.groups).toEqual([]);

    await restoreTask(
      new Request(`http://localhost:3000/api/tasks/${task.id}/restore`, { method: 'POST' }),
      { params: Promise.resolve({ id: task.id }) },
    );
    const upcomingAfterRestore = (await (
      await getUpcoming(new Request('http://localhost:3000/api/tasks/upcoming'))
    ).json()) as UpcomingTasksResponseDto;
    expect(upcomingAfterRestore.groups).toHaveLength(1);

    // Existing GET /api/tasks contract stays intact
    const legacyList = await getTasks(new Request('http://localhost:3000/api/tasks'));
    expect(legacyList.status).toBe(200);
    const legacyBody = (await legacyList.json()) as { tasks: TaskDto[] };
    expect(legacyBody.tasks.map((t) => t.id)).toEqual([task.id]);
  });

  it('responds under 300ms for Today and Upcoming endpoints across 1,000 seeded tasks (NFR-PERF-001, TD-TEST-003)', async () => {
    const db = getDb();
    const timeZone = envModule.getEnv().APP_TIMEZONE;
    const now = new Date();
    const todayBounds = getZonedDayBounds(now, timeZone);
    const window = getUpcomingWindowBounds(now, timeZone, 14);

    await db.insert(tasks).values(
      Array.from({ length: 1000 }, (_, i) => {
        const bucket = i % 4;
        const dueDate =
          bucket === 0
            ? new Date(todayBounds.start.getTime() - 3600_000)
            : bucket === 1
              ? new Date(todayBounds.start.getTime() + 3600_000)
              : bucket === 2
                ? new Date(window.start.getTime() + (i % 14) * 86_400_000)
                : null;
        return {
          userId: USER_A,
          title: `Perf item ${i + 1}`,
          priority: 'MEDIUM' as const,
          dueDate,
        };
      }),
    );

    const startToday = performance.now();
    const todayRes = await getToday(new Request('http://localhost:3000/api/tasks/today'));
    const todayMs = performance.now() - startToday;
    expect(todayRes.status).toBe(200);
    expect(todayMs).toBeLessThan(300);

    const startUpcoming = performance.now();
    const upcomingRes = await getUpcoming(new Request('http://localhost:3000/api/tasks/upcoming'));
    const upcomingMs = performance.now() - startUpcoming;
    expect(upcomingRes.status).toBe(200);
    expect(upcomingMs).toBeLessThan(300);
  });
});
