import { inArray } from 'drizzle-orm';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { POST as createProject } from '@/app/api/projects/route';
import { POST as createTag } from '@/app/api/tags/route';
import { GET as getTasks, POST as createTask } from '@/app/api/tasks/route';
import { POST as completeTask } from '@/app/api/tasks/[id]/complete/route';
import { POST as restoreTask } from '@/app/api/tasks/[id]/restore/route';
import { DELETE as deleteTask } from '@/app/api/tasks/[id]/route';
import { POST as skipTask } from '@/app/api/tasks/[id]/skip/route';
import { closeDb, getDb } from '@/db/client';
import { projects, recurrenceRules, tags, taskSubtasks, taskTags, tasks } from '@/db/schema';
import * as currentUser from '@/lib/current-user';
import { buildCalendarGridBounds, zonedLocalToUtcDate } from '@/lib/dates';
import type { ProjectDto } from '@/validation/project.schema';
import type { TagDto } from '@/validation/tag.schema';
import type { CompleteTaskResponseDto, TaskDto } from '@/validation/task.schema';

const USER_A = 'calendar-user-a';
const USER_B = 'calendar-user-b';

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
  return ((await res.json()) as { task: TaskDto }).task;
}

describe('WP-1B-08 Calendar View REST API integration tests (FR-EXT-007, DEC-01, DEC-05)', () => {
  beforeEach(async () => {
    vi.restoreAllMocks();
    vi.spyOn(currentUser, 'requireCurrentUserId').mockResolvedValue(USER_A);
    const db = getDb();
    await db.delete(tasks).where(inArray(tasks.userId, [USER_A, USER_B]));
    await db.delete(recurrenceRules).where(inArray(recurrenceRules.userId, [USER_A, USER_B]));
    await db.delete(projects).where(inArray(projects.userId, [USER_A, USER_B]));
    await db.delete(tags).where(inArray(tags.userId, [USER_A, USER_B]));
  });

  afterAll(async () => {
    vi.restoreAllMocks();
    const db = getDb();
    await db.delete(tasks).where(inArray(tasks.userId, [USER_A, USER_B]));
    await db.delete(recurrenceRules).where(inArray(recurrenceRules.userId, [USER_A, USER_B]));
    await db.delete(projects).where(inArray(projects.userId, [USER_A, USER_B]));
    await db.delete(tags).where(inArray(tags.userId, [USER_A, USER_B]));
    await closeDb();
  });

  it('returns materialized scheduled tasks inside APP_TIMEZONE & DST bounds, enforces 42-day limit, and isolates users (AC-1B-021)', async () => {
    const projRes = await createProject(
      new Request('http://localhost:3000/api/projects', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ name: 'Calendar Proj', colorKey: 'indigo' }),
      }),
    );
    const { project } = (await projRes.json()) as { project: ProjectDto };

    const tagRes = await createTag(
      new Request('http://localhost:3000/api/tags', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ name: 'sprint', colorKey: 'sky' }),
      }),
    );
    const { tag } = (await tagRes.json()) as { tag: TagDto };

    // December 2026 grid in Asia/Kolkata: 2026-11-29..2027-01-02 (35 days)
    const decBounds = buildCalendarGridBounds('2026-12-18', 'month', 'Asia/Kolkata');

    // Exact midnight boundary: 2026-12-01 00:00:00 IST (2026-11-30T18:30:00.000Z) & 2026-12-31 23:59:59 IST
    const startBoundary = await mustCreateTask('Dec 1 00:00 IST', {
      dueDate: zonedLocalToUtcDate(2026, 12, 1, 0, 0, 'Asia/Kolkata').toISOString(),
      projectId: project.id,
      tagIds: [tag.id],
      priority: 'HIGH',
    });
    const endBoundary = await mustCreateTask('Dec 31 23:59 IST', {
      dueDate: '2026-12-31T18:29:59.000Z',
    });
    await mustCreateTask('Out of window Feb 2027', {
      dueDate: '2027-02-10T09:00:00.000Z',
    });
    await mustCreateTask('Undated Inbox item', { dueDate: null });

    // Recurring daily task shows ONLY materialized #1 before completion (no projected future previews per DEC-01)
    const recurring1 = await mustCreateTask('Daily Sync', {
      dueDate: zonedLocalToUtcDate(2026, 12, 10, 9, 0, 'Asia/Kolkata').toISOString(),
      recurrence: { frequency: 'DAILY', interval: 1 },
    });

    // Foreign user task inside the exact same date window must stay invisible
    vi.spyOn(currentUser, 'requireCurrentUserId').mockResolvedValue(USER_B);
    await mustCreateTask('Foreign Dec Task', {
      dueDate: zonedLocalToUtcDate(2026, 12, 15, 10, 0, 'Asia/Kolkata').toISOString(),
    });
    vi.spyOn(currentUser, 'requireCurrentUserId').mockResolvedValue(USER_A);

    const calUrl =
      `http://localhost:3000/api/tasks?calendar=true` +
      `&dueAfter=${encodeURIComponent(decBounds.dueAfter)}` +
      `&dueBefore=${encodeURIComponent(decBounds.dueBefore)}` +
      `&sortBy=dueDate&sortOrder=asc`;

    const res1 = await getTasks(new Request(calUrl));
    expect(res1.status).toBe(200);
    const body1 = (await res1.json()) as { tasks: TaskDto[] };
    expect(body1.tasks.map((t) => t.title)).toEqual([
      'Dec 1 00:00 IST',
      'Daily Sync',
      'Dec 31 23:59 IST',
    ]);
    // Exactly 1 materialized row for Daily Sync (zero projected ghosts)
    expect(body1.tasks.filter((t) => t.title === 'Daily Sync')).toHaveLength(1);

    // Completing #1 spawns #2 and immediately reflects in Calendar query
    const compRes = await completeTask(
      new Request(`http://localhost:3000/api/tasks/${recurring1.id}/complete`, { method: 'POST' }),
      { params: Promise.resolve({ id: recurring1.id }) },
    );
    const compBody = (await compRes.json()) as CompleteTaskResponseDto;
    expect(compBody.nextOccurrence?.recurrence?.occurrenceIndex).toBe(2);

    // Project/Tag/Priority filter inside Calendar
    const filteredUrl = `${calUrl}&projectId=${project.id}&tagId=${tag.id}&priority=HIGH`;
    const filteredRes = await getTasks(new Request(filteredUrl));
    expect(filteredRes.status).toBe(200);
    const filteredBody = (await filteredRes.json()) as { tasks: TaskDto[] };
    expect(filteredBody.tasks.map((t) => t.id)).toEqual([startBoundary.id]);

    // Soft-deleting hides task from Calendar; Restore returns it cleanly
    await deleteTask(
      new Request(`http://localhost:3000/api/tasks/${endBoundary.id}`, { method: 'DELETE' }),
      {
        params: Promise.resolve({ id: endBoundary.id }),
      },
    );
    const afterTrash = (
      (await (await getTasks(new Request(calUrl))).json()) as { tasks: TaskDto[] }
    ).tasks;
    expect(afterTrash.some((t) => t.id === endBoundary.id)).toBe(false);

    await restoreTask(
      new Request(`http://localhost:3000/api/tasks/${endBoundary.id}/restore`, { method: 'POST' }),
      { params: Promise.resolve({ id: endBoundary.id }) },
    );
    const afterRestore = (
      (await (await getTasks(new Request(calUrl))).json()) as { tasks: TaskDto[] }
    ).tasks;
    expect(afterRestore.some((t) => t.id === endBoundary.id)).toBe(true);

    // Skip hides occurrence when status=pending
    await skipTask(
      new Request(`http://localhost:3000/api/tasks/${compBody.nextOccurrence!.id}/skip`, {
        method: 'POST',
      }),
      { params: Promise.resolve({ id: compBody.nextOccurrence!.id }) },
    );
    const pendingCal = (
      (await (await getTasks(new Request(`${calUrl}&status=pending`))).json()) as {
        tasks: TaskDto[];
      }
    ).tasks;
    expect(pendingCal.some((t) => t.id === compBody.nextOccurrence!.id)).toBe(false);

    // Bounded <= 42-day Calendar validation rejects > 42-day range or missing bound
    const over42Res = await getTasks(
      new Request(
        'http://localhost:3000/api/tasks?calendar=true&dueAfter=2026-11-01T00:00:00.000Z&dueBefore=2026-12-20T00:00:00.000Z',
      ),
    );
    expect(over42Res.status).toBe(400);

    const missingBoundRes = await getTasks(
      new Request(
        'http://localhost:3000/api/tasks?calendar=true&dueAfter=2026-12-01T00:00:00.000Z',
      ),
    );
    expect(missingBoundRes.status).toBe(400);

    // America/New_York DST Fall-back 7-day week query succeeds within 42-day bound
    const nyDstWeek = buildCalendarGridBounds('2026-11-01', 'week', 'America/New_York');
    const nyRes = await getTasks(
      new Request(
        `http://localhost:3000/api/tasks?calendar=true&dueAfter=${encodeURIComponent(nyDstWeek.dueAfter)}&dueBefore=${encodeURIComponent(nyDstWeek.dueBefore)}`,
      ),
    );
    expect(nyRes.status).toBe(200);
  });

  it('executes 1,000-task 42-day Calendar query under 300ms on planora_test (1 warm-up + 5 measured runs, AC-1B-022 / TD-TEST-003)', async () => {
    const db = getDb();

    const [proj] = await db
      .insert(projects)
      .values({ userId: USER_A, name: 'Perf Proj', colorKey: 'sky' })
      .returning();
    const [tag] = await db
      .insert(tags)
      .values({ userId: USER_A, name: 'perf', colorKey: 'indigo' })
      .returning();

    // Seed 1,000 mixed tasks: inside 42-day grid, outside grid, undated, trashed, completed
    const gridBounds = buildCalendarGridBounds('2026-08-15', 'month', 'Asia/Kolkata'); // 42 days
    const startMs = gridBounds.start.getTime();
    const rowsToInsert = Array.from({ length: 1000 }, (_, i) => {
      const isUndated = i % 10 === 9;
      const isTrashed = i % 20 === 0;
      const isOutside = i % 5 === 4;
      const dayOffset = i % 42;
      const dueDate = isUndated
        ? null
        : isOutside
          ? new Date('2027-03-15T09:00:00.000Z')
          : new Date(startMs + dayOffset * 24 * 60 * 60 * 1000 + 9 * 60 * 60 * 1000);
      return {
        userId: USER_A,
        title: `Cal Seed Task ${i + 1}`,
        priority: (['LOW', 'MEDIUM', 'HIGH'] as const)[i % 3]!,
        completed: i % 4 === 0,
        dueDate,
        projectId: i % 2 === 0 ? proj!.id : null,
        deletedAt: isTrashed ? new Date() : null,
      };
    });

    const inserted = await db.insert(tasks).values(rowsToInsert).returning({ id: tasks.id });
    await db
      .insert(taskTags)
      .values(inserted.slice(0, 200).map((t) => ({ taskId: t.id, tagId: tag!.id })));
    await db.insert(taskSubtasks).values(
      inserted.slice(0, 200).map((t, idx) => ({
        taskId: t.id,
        userId: USER_A,
        title: `Sub ${idx + 1}`,
        completed: idx % 2 === 0,
        position: 0,
      })),
    );

    const url =
      `http://localhost:3000/api/tasks?calendar=true` +
      `&dueAfter=${encodeURIComponent(gridBounds.dueAfter)}` +
      `&dueBefore=${encodeURIComponent(gridBounds.dueBefore)}` +
      `&sortBy=dueDate&sortOrder=asc`;

    const samplesMs: number[] = [];
    for (let run = 0; run < 6; run += 1) {
      const t0 = performance.now();
      const res = await getTasks(new Request(url));
      const elapsed = performance.now() - t0;
      expect(res.status).toBe(200);
      const data = (await res.json()) as { tasks: TaskDto[] };
      expect(data.tasks.length).toBeGreaterThan(500);
      if (run > 0) {
        samplesMs.push(elapsed);
      }
    }

    const sorted = [...samplesMs].sort((a, b) => a - b);
    const min = sorted[0]!;
    const median = sorted[Math.floor(sorted.length / 2)]!;
    const max = sorted[sorted.length - 1]!;
    console.info(
      `[WP-1B-08 Benchmark] 1000-task Calendar 42-day query min=${min.toFixed(1)}ms median=${median.toFixed(1)}ms max=${max.toFixed(1)}ms`,
    );
    expect(max).toBeLessThan(300);
  });
});
