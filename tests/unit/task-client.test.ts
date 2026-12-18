import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  addTaskTagsRequest,
  buildCalendarTasksUrl,
  buildSubtasksUrl,
  buildTasksUrl,
  buildUpcomingUrl,
  bulkCompleteTasksRequest,
  bulkRestoreTasksRequest,
  bulkTrashTasksRequest,
  completeTaskRequest,
  createProjectRequest,
  createSubtaskRequest,
  createTagRequest,
  createTaskRequest,
  deleteProjectRequest,
  deleteSubtaskRequest,
  deleteTagRequest,
  deleteTaskRequest,
  fetchProjects,
  fetchRecurrences,
  fetchSubtasks,
  fetchTags,
  fetchTasks,
  fetchTodayTasks,
  fetchTrash,
  fetchUpcomingTasks,
  permanentDeleteTaskRequest,
  PROJECTS_ALL_URL,
  removeTaskTagRequest,
  restoreTaskRequest,
  skipTaskRequest,
  stopRecurrenceRequest,
  TAGS_URL,
  TaskClientError,
  TODAY_URL,
  TRASH_URL,
  updateProjectRequest,
  updateRecurrenceRequest,
  updateSubtaskRequest,
  updateTagRequest,
  updateTaskRequest,
} from '@/components/tasks/task-client';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('task-client URL builders & REST request helpers', () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('builds URLs cleanly with optional query parameters', () => {
    expect(TRASH_URL).toBe('/api/trash');
    expect(TODAY_URL).toBe('/api/tasks/today');
    expect(PROJECTS_ALL_URL).toBe('/api/projects?status=all');
    expect(TAGS_URL).toBe('/api/tags');

    expect(buildSubtasksUrl('t-1')).toBe('/api/tasks/t-1/subtasks');
    expect(buildUpcomingUrl()).toBe('/api/tasks/upcoming');
    expect(buildUpcomingUrl({ includeCompleted: true, projectId: 'p-1', tagId: 'tag-1' })).toBe(
      '/api/tasks/upcoming?includeCompleted=true&projectId=p-1&tagId=tag-1',
    );

    expect(buildTasksUrl()).toBe('/api/tasks');
    expect(buildTasksUrl({ status: 'all', search: '   ' })).toBe('/api/tasks');
    expect(
      buildTasksUrl({
        status: 'pending',
        priority: 'HIGH',
        projectId: 'p-1',
        tagId: 'tag-1',
        dueBefore: '2026-12-20T00:00:00.000Z',
        dueAfter: '2026-12-17T00:00:00.000Z',
        search: '  audit  ',
        sortBy: 'dueDate',
        sortOrder: 'asc',
        limit: 25,
      }),
    ).toBe(
      '/api/tasks?status=pending&priority=HIGH&projectId=p-1&tagId=tag-1&dueBefore=2026-12-20T00%3A00%3A00.000Z&dueAfter=2026-12-17T00%3A00%3A00.000Z&search=audit&sortBy=dueDate&sortOrder=asc&limit=25',
    );

    expect(
      buildCalendarTasksUrl({
        dueAfter: '2026-11-30T18:30:00.000Z',
        dueBefore: '2027-01-02T18:29:59.999Z',
        projectId: 'unassigned',
        status: 'pending',
        priority: 'HIGH',
      }),
    ).toBe(
      '/api/tasks?status=pending&priority=HIGH&projectId=unassigned&dueBefore=2027-01-02T18%3A29%3A59.999Z&dueAfter=2026-11-30T18%3A30%3A00.000Z&calendar=true&sortBy=dueDate&sortOrder=asc',
    );
  });

  it('executes task, today, upcoming, trash, and bulk requests and returns parsed payloads', async () => {
    const sampleTask = { id: 't-1', title: 'Task' };
    const sampleToday = {
      meta: { timeZone: 'UTC', todayDateKey: '2026-12-17' },
      overdue: [],
      today: [],
      undated: [],
    };
    const sampleUpcoming = {
      meta: { timeZone: 'UTC', startDateKey: '2026-12-18', endDateKey: '2026-12-31', days: 14 },
      groups: [],
    };

    fetchMock
      .mockResolvedValueOnce(jsonResponse({ tasks: [sampleTask] }))
      .mockResolvedValueOnce(jsonResponse(sampleToday))
      .mockResolvedValueOnce(jsonResponse(sampleUpcoming))
      .mockResolvedValueOnce(jsonResponse({ task: sampleTask }, 201))
      .mockResolvedValueOnce(jsonResponse({ task: sampleTask }))
      .mockResolvedValueOnce(jsonResponse({ task: sampleTask }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(jsonResponse({ tasks: [sampleTask] }))
      .mockResolvedValueOnce(jsonResponse({ task: sampleTask }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(jsonResponse({ tasks: [sampleTask], updatedCount: 1 }))
      .mockResolvedValueOnce(
        jsonResponse({ trashedIds: ['t-1'], count: 1, expiresAt: '2027-01-16T00:00:00.000Z' }),
      )
      .mockResolvedValueOnce(jsonResponse({ tasks: [sampleTask], count: 1 }))
      .mockResolvedValueOnce(jsonResponse({ task: sampleTask }))
      .mockResolvedValueOnce(jsonResponse({ task: sampleTask }));

    expect(await fetchTasks('/api/tasks')).toEqual([sampleTask]);
    expect(await fetchTodayTasks()).toEqual(sampleToday);
    expect(await fetchUpcomingTasks('/api/tasks/upcoming')).toEqual(sampleUpcoming);
    expect(await createTaskRequest({ title: 'Task', priority: 'MEDIUM' })).toEqual(sampleTask);
    expect(await updateTaskRequest('t-1', { title: 'Updated' })).toEqual(sampleTask);
    expect(await completeTaskRequest('t-1')).toEqual(sampleTask);
    await expect(deleteTaskRequest('t-1')).resolves.toBeUndefined();
    expect(await fetchTrash()).toEqual([sampleTask]);
    expect(await restoreTaskRequest('t-1')).toEqual(sampleTask);
    await expect(permanentDeleteTaskRequest('t-1')).resolves.toBeUndefined();
    expect(await bulkCompleteTasksRequest(['t-1'])).toEqual({
      tasks: [sampleTask],
      updatedCount: 1,
    });
    expect(await bulkTrashTasksRequest(['t-1'])).toMatchObject({ count: 1 });
    expect(await bulkRestoreTasksRequest(['t-1'])).toEqual({ tasks: [sampleTask], count: 1 });
    expect(await addTaskTagsRequest('t-1', ['tag-1'])).toEqual(sampleTask);
    expect(await removeTaskTagRequest('t-1', 'tag-1')).toEqual(sampleTask);
    expect(fetchMock).toHaveBeenCalledTimes(15);
  });

  it('executes project, tag, and subtask REST helpers accurately', async () => {
    const proj = { id: 'p-1', name: 'Work', colorKey: 'indigo', archived: false, taskCount: 0 };
    const tag = { id: 'g-1', name: 'urgent', colorKey: 'rose', taskCount: 0 };
    const sub = { id: 's-1', taskId: 't-1', title: 'Step', completed: false, position: 0 };
    const task = { id: 't-1', title: 'Parent' };

    fetchMock
      .mockResolvedValueOnce(jsonResponse({ projects: [proj] }))
      .mockResolvedValueOnce(jsonResponse({ project: proj }, 201))
      .mockResolvedValueOnce(jsonResponse({ project: proj }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(jsonResponse({ tags: [tag] }))
      .mockResolvedValueOnce(jsonResponse({ tag }, 201))
      .mockResolvedValueOnce(jsonResponse({ tag }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(jsonResponse({ task, subtasks: [sub] }))
      .mockResolvedValueOnce(jsonResponse({ subtask: sub, task }, 201))
      .mockResolvedValueOnce(jsonResponse({ subtask: sub, task }))
      .mockResolvedValueOnce(jsonResponse({ task }));

    expect(await fetchProjects()).toEqual([proj]);
    expect(await createProjectRequest({ name: 'Work', colorKey: 'indigo' })).toEqual(proj);
    expect(await updateProjectRequest('p-1', { archived: true })).toEqual(proj);
    await expect(deleteProjectRequest('p-1')).resolves.toBeUndefined();
    await expect(
      deleteProjectRequest('p-1', { mode: 'reassign', targetProjectId: 'p-2' }),
    ).resolves.toBeUndefined();
    expect(fetchMock).toHaveBeenNthCalledWith(
      5,
      '/api/projects/p-1?mode=reassign&targetProjectId=p-2',
      {
        method: 'DELETE',
      },
    );

    expect(await fetchTags()).toEqual([tag]);
    expect(await createTagRequest({ name: 'urgent', colorKey: 'rose' })).toEqual(tag);
    expect(await updateTagRequest('g-1', { name: 'crit' })).toEqual(tag);
    await expect(deleteTagRequest('g-1')).resolves.toBeUndefined();

    expect(await fetchSubtasks('/api/tasks/t-1/subtasks')).toEqual({ task, subtasks: [sub] });
    expect(await createSubtaskRequest('t-1', { title: 'Step' })).toEqual({ subtask: sub, task });
    expect(await updateSubtaskRequest('t-1', 's-1', { completed: true })).toEqual({
      subtask: sub,
      task,
    });
    expect(await deleteSubtaskRequest('t-1', 's-1')).toEqual(task);
  });

  it('throws structured TaskClientError on API JSON errors and generic fallback on non-JSON errors', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(
        {
          error: {
            code: 'VALIDATION_ERROR',
            message: 'Invalid payload',
            details: { title: ['Required'] },
          },
        },
        400,
      ),
    );

    await expect(createTaskRequest({ title: '', priority: 'LOW' })).rejects.toMatchObject({
      name: 'TaskClientError',
      code: 'VALIDATION_ERROR',
      message: 'Invalid payload',
      status: 400,
      details: { title: ['Required'] },
    });

    // Empty JSON body falls back to INTERNAL defaults
    fetchMock.mockResolvedValueOnce(jsonResponse({}, 422));
    await expect(fetchTodayTasks()).rejects.toMatchObject({
      code: 'INTERNAL',
      message: 'Something went wrong. Please try again.',
      status: 422,
    });

    // Non-JSON / HTML gateway error triggers parse catch branch
    const badJsonCalls = [
      () => fetchTasks('/api/tasks'),
      () => fetchUpcomingTasks('/api/tasks/upcoming'),
      () => updateTaskRequest('t-1', { completed: true }),
      () => completeTaskRequest('t-1'),
      () => deleteTaskRequest('t-1'),
      () => fetchTrash(),
      () => restoreTaskRequest('t-1'),
      () => permanentDeleteTaskRequest('t-1'),
      () => bulkCompleteTasksRequest(['t-1']),
      () => bulkTrashTasksRequest(['t-1']),
      () => bulkRestoreTasksRequest(['t-1']),
      () => addTaskTagsRequest('t-1', ['g-1']),
      () => removeTaskTagRequest('t-1', 'g-1'),
      () => fetchProjects(),
      () => createProjectRequest({ name: 'P', colorKey: 'sky' }),
      () => updateProjectRequest('p-1', { name: 'Q' }),
      () => deleteProjectRequest('p-1'),
      () => fetchTags(),
      () => createTagRequest({ name: 'T', colorKey: 'sky' }),
      () => updateTagRequest('g-1', { name: 'U' }),
      () => deleteTagRequest('g-1'),
      () => fetchSubtasks('/api/tasks/t-1/subtasks'),
      () => createSubtaskRequest('t-1', { title: 'S' }),
      () => updateSubtaskRequest('t-1', 's-1', { title: 'S2' }),
      () => deleteSubtaskRequest('t-1', 's-1'),
      () => skipTaskRequest('t-1'),
      () => deleteTaskRequest('t-1', 'series'),
      () => bulkTrashTasksRequest(['t-1'], 'series'),
      () => bulkRestoreTasksRequest(['t-1'], { reactivateRuleIds: ['r-1'] }),
      () => bulkRestoreTasksRequest(['t-1'], { revertSpawnedTaskIds: ['t-2'] }),
      () => fetchRecurrences(),
      () => updateRecurrenceRequest('r-1', { active: false }),
      () => stopRecurrenceRequest('r-1'),
    ];

    for (const call of badJsonCalls) {
      fetchMock.mockResolvedValueOnce(new Response('Bad Gateway', { status: 502 }));
      await expect(call()).rejects.toBeInstanceOf(TaskClientError);
    }

    fetchMock
      .mockResolvedValueOnce(jsonResponse({ skippedTask: { id: 't-1' }, nextTask: null }))
      .mockResolvedValueOnce(jsonResponse({ recurrences: [{ id: 'r-1' }] }))
      .mockResolvedValueOnce(jsonResponse({ recurrence: { id: 'r-1', active: false } }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }));

    expect((await skipTaskRequest('t-1')).nextTask).toBeNull();
    expect(await fetchRecurrences()).toEqual([{ id: 'r-1' }]);
    expect((await updateRecurrenceRequest('r-1', { active: false })).active).toBe(false);
    await expect(stopRecurrenceRequest('r-1')).resolves.toBeUndefined();
  });
});
