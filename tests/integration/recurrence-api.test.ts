import { eq, inArray } from 'drizzle-orm';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { POST as createProject } from '@/app/api/projects/route';
import {
  PATCH as patchRecurrence,
  DELETE as deleteRecurrence,
} from '@/app/api/recurrences/[id]/route';
import { GET as listRecurrences } from '@/app/api/recurrences/route';
import { POST as createTag } from '@/app/api/tags/route';
import { POST as bulkCompleteTasks } from '@/app/api/tasks/bulk-complete/route';
import { POST as bulkRestoreTasks } from '@/app/api/tasks/bulk-restore/route';
import { POST as bulkTrashTasks } from '@/app/api/tasks/bulk-trash/route';
import { GET as getTasks, POST as createTask } from '@/app/api/tasks/route';
import { GET as getToday } from '@/app/api/tasks/today/route';
import { GET as getUpcoming } from '@/app/api/tasks/upcoming/route';
import { POST as completeTask } from '@/app/api/tasks/[id]/complete/route';
import { POST as restoreTask } from '@/app/api/tasks/[id]/restore/route';
import { DELETE as deleteTask, PATCH as patchTask } from '@/app/api/tasks/[id]/route';
import { POST as skipTask } from '@/app/api/tasks/[id]/skip/route';
import { GET as listSubtasks, POST as createSubtask } from '@/app/api/tasks/[id]/subtasks/route';
import { PATCH as patchSubtask } from '@/app/api/tasks/[id]/subtasks/[subtaskId]/route';
import { GET as getTrash } from '@/app/api/trash/route';
import { closeDb, getDb } from '@/db/client';
import { projects, recurrenceRules, tags, tasks } from '@/db/schema';
import * as currentUser from '@/lib/current-user';
import { addCalendarDays, getZonedParts, zonedLocalToUtcDate } from '@/lib/dates';
import type { ProjectDto } from '@/validation/project.schema';
import type { RecurrenceRuleDto } from '@/validation/recurrence.schema';
import type { SubtaskDto } from '@/validation/subtask.schema';
import type { TagDto } from '@/validation/tag.schema';
import type {
  BulkCompleteTasksResponseDto,
  BulkRestoreTasksResponseDto,
  BulkTrashTasksResponseDto,
  CompleteTaskResponseDto,
  SkipTaskResponseDto,
  TaskDto,
  TodayTasksResponseDto,
  UpcomingTasksResponseDto,
} from '@/validation/task.schema';

const USER_A = 'recurrence-user-a';
const USER_B = 'recurrence-user-b';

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

describe('WP-1B-07 Recurrence Engine REST API integration tests (FR-EXT-006, DEC-01..DEC-06)', () => {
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

  it('spawns next occurrence on completion, preserves project/tags, clones subtasks unchecked, and honors maxOccurrences (AC-1B-017, AC-1B-019)', async () => {
    const projRes = await createProject(
      new Request('http://localhost:3000/api/projects', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ name: 'Health', colorKey: 'indigo' }),
      }),
    );
    const { project } = (await projRes.json()) as { project: ProjectDto };

    const tagRes = await createTag(
      new Request('http://localhost:3000/api/tags', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ name: 'habit', colorKey: 'sky' }),
      }),
    );
    const { tag } = (await tagRes.json()) as { tag: TagDto };

    // Create undated recurring task -> rejected 400
    const badRes = await createTask(
      new Request('http://localhost:3000/api/tasks', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          title: 'Invalid undated recurring',
          priority: 'MEDIUM',
          recurrence: { frequency: 'DAILY', interval: 1 },
        }),
      }),
    );
    expect(badRes.status).toBe(400);

    // Create future recurring task bounded to 2 maxOccurrences
    const now = new Date();
    const parts = getZonedParts(now, 'Asia/Kolkata');
    const tomorrow = addCalendarDays(parts.year, parts.month, parts.day, 1);
    const due1 = zonedLocalToUtcDate(
      tomorrow.year,
      tomorrow.month,
      tomorrow.day,
      9,
      0,
      'Asia/Kolkata',
    );

    const task1 = await mustCreateTask('Morning stretch', {
      dueDate: due1.toISOString(),
      projectId: project.id,
      tagIds: [tag.id],
      recurrence: {
        frequency: 'DAILY',
        interval: 1,
        maxOccurrences: 2,
      },
    });
    expect(task1.recurrence?.occurrenceIndex).toBe(1);
    expect(task1.recurrence?.active).toBe(true);

    // Add 2 subtasks and check off the first one before parent completion
    const sub1Res = await createSubtask(
      new Request(`http://localhost:3000/api/tasks/${task1.id}/subtasks`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ title: 'Warm up' }),
      }),
      { params: Promise.resolve({ id: task1.id }) },
    );
    const sub1 = ((await sub1Res.json()) as { subtask: SubtaskDto }).subtask;

    await createSubtask(
      new Request(`http://localhost:3000/api/tasks/${task1.id}/subtasks`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ title: 'Cooldown' }),
      }),
      { params: Promise.resolve({ id: task1.id }) },
    );

    await patchSubtask(
      new Request(`http://localhost:3000/api/tasks/${task1.id}/subtasks/${sub1.id}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ completed: true }),
      }),
      { params: Promise.resolve({ id: task1.id, subtaskId: sub1.id }) },
    );

    // Complete occurrence #1 -> atomically spawns #2 with unchecked subtasks (PO-1B-EDGE-04)
    const comp1Res = await completeTask(
      new Request(`http://localhost:3000/api/tasks/${task1.id}/complete`, { method: 'POST' }),
      { params: Promise.resolve({ id: task1.id }) },
    );
    expect(comp1Res.status).toBe(200);
    const comp1 = (await comp1Res.json()) as CompleteTaskResponseDto;
    expect(comp1.task.completed).toBe(true);
    expect(comp1.nextOccurrence).not.toBeNull();

    const occ2 = comp1.nextOccurrence!;
    expect(occ2.recurrence?.occurrenceIndex).toBe(2);
    expect(occ2.projectId).toBe(project.id);
    expect(occ2.tags.map((t) => t.id)).toEqual([tag.id]);
    expect(occ2.subtaskSummary).toEqual({ total: 2, completed: 0 });

    const occ2SubsRes = await listSubtasks(
      new Request(`http://localhost:3000/api/tasks/${occ2.id}/subtasks`),
      { params: Promise.resolve({ id: occ2.id }) },
    );
    const occ2Subs = ((await occ2SubsRes.json()) as { subtasks: SubtaskDto[] }).subtasks;
    expect(occ2Subs.map((s) => ({ title: s.title, completed: s.completed }))).toEqual([
      { title: 'Warm up', completed: false },
      { title: 'Cooldown', completed: false },
    ]);

    // Completing occurrence #2 reaches maxOccurrences=2 -> stops series, no #3 spawned
    const comp2Res = await completeTask(
      new Request(`http://localhost:3000/api/tasks/${occ2.id}/complete`, { method: 'POST' }),
      { params: Promise.resolve({ id: occ2.id }) },
    );
    const comp2 = (await comp2Res.json()) as CompleteTaskResponseDto;
    expect(comp2.nextOccurrence).toBeNull();

    const rulesRes = await listRecurrences(new Request('http://localhost:3000/api/recurrences'));
    const rules = ((await rulesRes.json()) as { recurrences: RecurrenceRuleDto[] }).recurrences;
    expect(rules[0]?.active).toBe(false);
    expect(rules[0]?.generatedCount).toBe(2);
  });

  it('prevents duplicate next occurrence under Promise.all double-complete and spawns via final subtask D-046 (AC-1B-018)', async () => {
    const due = new Date('2026-12-20T03:30:00.000Z');
    const raceTask = await mustCreateTask('Concurrent Standup', {
      dueDate: due.toISOString(),
      recurrence: { frequency: 'DAILY', interval: 1 },
    });

    const [r1, r2] = await Promise.all([
      completeTask(
        new Request(`http://localhost:3000/api/tasks/${raceTask.id}/complete`, { method: 'POST' }),
        { params: Promise.resolve({ id: raceTask.id }) },
      ),
      completeTask(
        new Request(`http://localhost:3000/api/tasks/${raceTask.id}/complete`, { method: 'POST' }),
        { params: Promise.resolve({ id: raceTask.id }) },
      ),
    ]);
    expect(r1.status).toBe(200);
    expect(r2.status).toBe(200);
    const b1 = (await r1.json()) as CompleteTaskResponseDto;
    const b2 = (await r2.json()) as CompleteTaskResponseDto;
    const spawnedList = [b1.nextOccurrence, b2.nextOccurrence].filter((x) => x !== null);
    expect(spawnedList).toHaveLength(1);

    // Final subtask auto-completion (D-046) on a recurring parent spawns occurrence #2 cleanly
    const parent = await mustCreateTask('Checklist Recurring', {
      dueDate: due.toISOString(),
      recurrence: { frequency: 'WEEKLY', interval: 1, daysOfWeek: [0] },
    });
    const subRes = await createSubtask(
      new Request(`http://localhost:3000/api/tasks/${parent.id}/subtasks`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ title: 'Only item' }),
      }),
      { params: Promise.resolve({ id: parent.id }) },
    );
    const sub = ((await subRes.json()) as { subtask: SubtaskDto }).subtask;

    const finishRes = await patchSubtask(
      new Request(`http://localhost:3000/api/tasks/${parent.id}/subtasks/${sub.id}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ completed: true }),
      }),
      { params: Promise.resolve({ id: parent.id, subtaskId: sub.id }) },
    );
    expect(finishRes.status).toBe(200);

    const allTasksRes = await getTasks(
      new Request('http://localhost:3000/api/tasks?status=pending'),
    );
    const pendingTitles = ((await allTasksRes.json()) as { tasks: TaskDto[] }).tasks;
    const matchingParentSeries = pendingTitles.filter(
      (t) => t.recurrence?.ruleId === parent.recurrence?.ruleId,
    );
    expect(matchingParentSeries).toHaveLength(1);
    expect(matchingParentSeries[0]?.recurrence?.occurrenceIndex).toBe(2);
    expect(matchingParentSeries[0]?.subtaskSummary).toEqual({ total: 1, completed: 0 });
  });

  it('supports Skip occurrence, Edit Scopes (occurrence vs series), Single Trash Scopes, and Restore lifecycle (PO-1B-EDGE-02/03, DEC-04/06)', async () => {
    const now = new Date();
    const parts = getZonedParts(now, 'Asia/Kolkata');
    const dueToday = zonedLocalToUtcDate(parts.year, parts.month, parts.day, 21, 0, 'Asia/Kolkata');

    const occ1 = await mustCreateTask('Evening Review', {
      dueDate: dueToday.toISOString(),
      recurrence: { frequency: 'DAILY', interval: 1 },
    });

    // Skip occurrence #1 -> #1 hidden from Today/Upcoming/Pending and #2 spawned
    const skipRes = await skipTask(
      new Request(`http://localhost:3000/api/tasks/${occ1.id}/skip`, { method: 'POST' }),
      { params: Promise.resolve({ id: occ1.id }) },
    );
    expect(skipRes.status).toBe(200);
    const skipBody = (await skipRes.json()) as SkipTaskResponseDto;
    expect(skipBody.skippedTask.recurrence?.occurrenceStatus).toBe('SKIPPED');
    expect(skipBody.nextTask?.recurrence?.occurrenceIndex).toBe(2);

    const todayRes = await getToday(new Request('http://localhost:3000/api/tasks/today'));
    const todayBody = (await todayRes.json()) as TodayTasksResponseDto;
    expect(todayBody.today.some((t) => t.id === occ1.id)).toBe(false);

    // Repeating skip on already-skipped task returns 409 CONFLICT
    const repeatSkip = await skipTask(
      new Request(`http://localhost:3000/api/tasks/${occ1.id}/skip`, { method: 'POST' }),
      { params: Promise.resolve({ id: occ1.id }) },
    );
    expect(repeatSkip.status).toBe(409);

    // Occurrence edit on #2 leaves recurrence_rules title unchanged when #3 spawns
    const occ2Id = skipBody.nextTask!.id;
    const occEditRes = await patchTask(
      new Request(`http://localhost:3000/api/tasks/${occ2Id}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ title: 'Evening Review (Extended)', editScope: 'occurrence' }),
      }),
      { params: Promise.resolve({ id: occ2Id }) },
    );
    expect(occEditRes.status).toBe(200);

    const comp2Res = await completeTask(
      new Request(`http://localhost:3000/api/tasks/${occ2Id}/complete`, { method: 'POST' }),
      { params: Promise.resolve({ id: occ2Id }) },
    );
    const occ3 = ((await comp2Res.json()) as CompleteTaskResponseDto).nextOccurrence!;
    expect(occ3.title).toBe('Evening Review');

    // Future series edit on #3 updates rule AND #3 while keeping #2 historical row untouched
    const seriesEditRes = await patchTask(
      new Request(`http://localhost:3000/api/tasks/${occ3.id}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ title: 'Nightly Reflection', editScope: 'series' }),
      }),
      { params: Promise.resolve({ id: occ3.id }) },
    );
    expect(seriesEditRes.status).toBe(200);
    expect(((await seriesEditRes.json()) as { task: TaskDto }).task.title).toBe(
      'Nightly Reflection',
    );

    // Occurrence Trash on #3 -> trashes #3, keeps series active, spawns #4; Manual restore detaches #3 cleanly
    const delOccRes = await deleteTask(
      new Request(`http://localhost:3000/api/tasks/${occ3.id}?scope=occurrence`, {
        method: 'DELETE',
      }),
      { params: Promise.resolve({ id: occ3.id }) },
    );
    expect(delOccRes.status).toBe(204);

    const upcomingRes = await getUpcoming(new Request('http://localhost:3000/api/tasks/upcoming'));
    const upcoming = (await upcomingRes.json()) as UpcomingTasksResponseDto;
    const spawned4 = upcoming.groups
      .flatMap((g) => g.tasks)
      .find((t) => t.recurrence?.ruleId === occ1.recurrence?.ruleId);
    expect(spawned4?.title).toBe('Nightly Reflection');
    expect(spawned4?.recurrence?.occurrenceIndex).toBe(4);

    const manualRestoreOcc3 = await restoreTask(
      new Request(`http://localhost:3000/api/tasks/${occ3.id}/restore`, { method: 'POST' }),
      { params: Promise.resolve({ id: occ3.id }) },
    );
    expect(manualRestoreOcc3.status).toBe(200);
    const restoredOcc3 = ((await manualRestoreOcc3.json()) as { task: TaskDto }).task;
    expect(restoredOcc3.recurrence).toBeNull(); // detached standalone so #4 stays clean

    // Stop series Trash on #4 -> deactivates rule; manual restore restores #4 paused (active=false)
    const delSeriesRes = await deleteTask(
      new Request(`http://localhost:3000/api/tasks/${spawned4!.id}?scope=series`, {
        method: 'DELETE',
      }),
      { params: Promise.resolve({ id: spawned4!.id }) },
    );
    expect(delSeriesRes.status).toBe(204);

    const manualRestore4 = await restoreTask(
      new Request(`http://localhost:3000/api/tasks/${spawned4!.id}/restore`, { method: 'POST' }),
      { params: Promise.resolve({ id: spawned4!.id }) },
    );
    expect(manualRestore4.status).toBe(200);
    const paused4 = ((await manualRestore4.json()) as { task: TaskDto }).task;
    expect(paused4.recurrence?.active).toBe(false);
  });

  it('supports Bulk Complete, Bulk Occurrence/Series Trash, Immediate Bulk Undo, Later Manual Restore, and 2-user IDOR isolation (DEC-02, DEC-06)', async () => {
    const db = getDb();
    const due = new Date('2026-12-20T03:30:00.000Z');

    const rTask1 = await mustCreateTask('Bulk Rec 1', {
      dueDate: due.toISOString(),
      recurrence: { frequency: 'DAILY', interval: 1 },
    });
    const rTask2 = await mustCreateTask('Bulk Rec 2', {
      dueDate: due.toISOString(),
      recurrence: { frequency: 'DAILY', interval: 1 },
    });

    // Bulk Complete spawns next occurrences atomically (DEC-02)
    const bulkCompRes = await bulkCompleteTasks(
      new Request('http://localhost:3000/api/tasks/bulk-complete', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ taskIds: [rTask1.id, rTask2.id] }),
      }),
    );
    expect(bulkCompRes.status).toBe(200);
    const bulkComp = (await bulkCompRes.json()) as BulkCompleteTasksResponseDto;
    expect(bulkComp.updatedCount).toBe(2);
    expect(bulkComp.nextOccurrences).toHaveLength(2);

    const occ2A = bulkComp.nextOccurrences[0]!;
    const occ2B = bulkComp.nextOccurrences[1]!;

    // 1. Bulk Occurrence Trash -> spawns #3, Immediate Bulk Undo removes unmodified #3 & restores #2
    const bulkTrashOccRes = await bulkTrashTasks(
      new Request('http://localhost:3000/api/tasks/bulk-trash', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ taskIds: [occ2A.id], recurrenceScope: 'occurrence' }),
      }),
    );
    expect(bulkTrashOccRes.status).toBe(200);
    const trashOccBody = (await bulkTrashOccRes.json()) as BulkTrashTasksResponseDto;
    expect(trashOccBody.recurrenceScope).toBe('occurrence');
    expect(trashOccBody.spawnedOccurrenceIds).toHaveLength(1);

    const undoOccRes = await bulkRestoreTasks(
      new Request('http://localhost:3000/api/tasks/bulk-restore', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          taskIds: trashOccBody.trashedIds,
          revertSpawnedTaskIds: trashOccBody.spawnedOccurrenceIds,
        }),
      }),
    );
    expect(undoOccRes.status).toBe(200);
    const [ruleRowAfterUndo] = await db
      .select()
      .from(recurrenceRules)
      .where(eq(recurrenceRules.id, rTask1.recurrence!.ruleId));
    expect(ruleRowAfterUndo?.generatedCount).toBe(2);
    expect(ruleRowAfterUndo?.active).toBe(true);

    // 2. Bulk Series Trash -> stops rule, Immediate Bulk Undo reactivates stopped rule
    const bulkTrashSeriesRes = await bulkTrashTasks(
      new Request('http://localhost:3000/api/tasks/bulk-trash', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ taskIds: [occ2A.id, occ2B.id], recurrenceScope: 'series' }),
      }),
    );
    expect(bulkTrashSeriesRes.status).toBe(200);
    const trashSeriesBody = (await bulkTrashSeriesRes.json()) as BulkTrashTasksResponseDto;
    expect(trashSeriesBody.stoppedRuleIds).toHaveLength(2);

    const undoSeriesRes = await bulkRestoreTasks(
      new Request('http://localhost:3000/api/tasks/bulk-restore', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          taskIds: trashSeriesBody.trashedIds,
          reactivateRuleIds: trashSeriesBody.stoppedRuleIds,
        }),
      }),
    );
    expect(undoSeriesRes.status).toBe(200);
    const restoredAfterUndo = ((await undoSeriesRes.json()) as BulkRestoreTasksResponseDto).tasks;
    expect(restoredAfterUndo.every((t) => t.recurrence?.active === true)).toBe(true);

    // 3. Re-trash via series and restore LATER manually (no reactivateRuleIds) -> stays paused!
    const trashSeriesAgain = await bulkTrashTasks(
      new Request('http://localhost:3000/api/tasks/bulk-trash', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ taskIds: [occ2A.id], recurrenceScope: 'series' }),
      }),
    );
    const againBody = (await trashSeriesAgain.json()) as BulkTrashTasksResponseDto;

    // Cross-user IDOR isolation checks
    vi.spyOn(currentUser, 'requireCurrentUserId').mockResolvedValue(USER_B);
    expect(
      (await listRecurrences(new Request('http://localhost:3000/api/recurrences'))).status,
    ).toBe(200);
    const bSkip = await skipTask(
      new Request(`http://localhost:3000/api/tasks/${occ2B.id}/skip`, { method: 'POST' }),
      { params: Promise.resolve({ id: occ2B.id }) },
    );
    expect(bSkip.status).toBe(404);
    const bPatchRule = await patchRecurrence(
      new Request(`http://localhost:3000/api/recurrences/${rTask1.recurrence!.ruleId}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ active: true }),
      }),
      { params: Promise.resolve({ id: rTask1.recurrence!.ruleId }) },
    );
    expect(bPatchRule.status).toBe(404);
    const bDelRule = await deleteRecurrence(
      new Request(`http://localhost:3000/api/recurrences/${rTask1.recurrence!.ruleId}`, {
        method: 'DELETE',
      }),
      { params: Promise.resolve({ id: rTask1.recurrence!.ruleId }) },
    );
    expect(bDelRule.status).toBe(404);

    vi.spyOn(currentUser, 'requireCurrentUserId').mockResolvedValue(USER_A);
    const manualBulkRestore = await bulkRestoreTasks(
      new Request('http://localhost:3000/api/tasks/bulk-restore', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ taskIds: againBody.trashedIds }),
      }),
    );
    expect(manualBulkRestore.status).toBe(200);
    const manualTasks = ((await manualBulkRestore.json()) as BulkRestoreTasksResponseDto).tasks;
    expect(manualTasks[0]?.recurrence?.active).toBe(false);

    // Direct PATCH + DELETE /api/recurrences/:id for owner works cleanly
    const ownerPatchRule = await patchRecurrence(
      new Request(`http://localhost:3000/api/recurrences/${rTask2.recurrence!.ruleId}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ title: 'Updated Rule Direct' }),
      }),
      { params: Promise.resolve({ id: rTask2.recurrence!.ruleId }) },
    );
    expect(ownerPatchRule.status).toBe(200);
    const ownerDelRule = await deleteRecurrence(
      new Request(`http://localhost:3000/api/recurrences/${rTask2.recurrence!.ruleId}`, {
        method: 'DELETE',
      }),
      { params: Promise.resolve({ id: rTask2.recurrence!.ruleId }) },
    );
    expect(ownerDelRule.status).toBe(204);

    // 4. 30-day retention expiration rejects restore cleanly (404)
    const expTask = await mustCreateTask('Expiring recurring', {
      dueDate: due.toISOString(),
      recurrence: { frequency: 'DAILY', interval: 1 },
    });
    await deleteTask(
      new Request(`http://localhost:3000/api/tasks/${expTask.id}?scope=series`, {
        method: 'DELETE',
      }),
      { params: Promise.resolve({ id: expTask.id }) },
    );
    const expiredAt = new Date(Date.now() - 31 * 24 * 60 * 60 * 1000);
    await db.update(tasks).set({ deletedAt: expiredAt }).where(eq(tasks.id, expTask.id));
    const trashListRes = await getTrash(new Request('http://localhost:3000/api/trash'));
    expect(trashListRes.status).toBe(200);
    const expiredRestore = await restoreTask(
      new Request(`http://localhost:3000/api/tasks/${expTask.id}/restore`, { method: 'POST' }),
      { params: Promise.resolve({ id: expTask.id }) },
    );
    expect(expiredRestore.status).toBe(404);
  });

  it('spawns next occurrence with 50 cloned subtasks and 20 tags under <300ms (1 warm-up + 5 measured runs)', async () => {
    const tagIds: string[] = [];
    for (let i = 0; i < 20; i += 1) {
      const tagRes = await createTag(
        new Request('http://localhost:3000/api/tags', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ name: `perf-tag-${i}`, colorKey: 'sky' }),
        }),
      );
      tagIds.push(((await tagRes.json()) as { tag: TagDto }).tag.id);
    }

    let current = await mustCreateTask('Heavy Recurring Checklist', {
      dueDate: '2026-12-20T03:30:00.000Z',
      tagIds,
      recurrence: { frequency: 'DAILY', interval: 1 },
    });

    for (let s = 0; s < 50; s += 1) {
      const subRes = await createSubtask(
        new Request(`http://localhost:3000/api/tasks/${current.id}/subtasks`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ title: `Subtask ${s + 1}` }),
        }),
        { params: Promise.resolve({ id: current.id }) },
      );
      expect(subRes.status).toBe(201);
    }

    // 1 warm-up + 5 measured runs
    const samplesMs: number[] = [];
    for (let run = 0; run < 6; run += 1) {
      const t0 = performance.now();
      const compRes = await completeTask(
        new Request(`http://localhost:3000/api/tasks/${current.id}/complete`, { method: 'POST' }),
        { params: Promise.resolve({ id: current.id }) },
      );
      const elapsed = performance.now() - t0;
      expect(compRes.status).toBe(200);
      const body = (await compRes.json()) as CompleteTaskResponseDto;
      expect(body.nextOccurrence?.subtaskSummary).toEqual({ total: 50, completed: 0 });
      expect(body.nextOccurrence?.tags).toHaveLength(20);
      current = body.nextOccurrence!;
      if (run > 0) {
        samplesMs.push(elapsed);
      }
    }

    const sorted = [...samplesMs].sort((a, b) => a - b);
    const min = sorted[0]!;
    const median = sorted[Math.floor(sorted.length / 2)]!;
    const max = sorted[sorted.length - 1]!;
    console.info(
      `[WP-1B-07 Benchmark] complete+spawn(50 subtasks, 20 tags) min=${min.toFixed(1)}ms median=${median.toFixed(1)}ms max=${max.toFixed(1)}ms`,
    );
    expect(max).toBeLessThan(300);
  });
});
