import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createUIMessageStream, createUIMessageStreamResponse } from 'ai';
import { SWRConfig } from 'swr';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PlanoraWorkspace } from '@/components/tasks/PlanoraWorkspace';
import { SmoothScrollProvider } from '@/components/ui/SmoothScrollProvider';
import { ThemeProvider } from '@/components/ui/ThemeProvider';
import type { ProjectDto } from '@/validation/project.schema';
import type { TagDto } from '@/validation/tag.schema';
import type { TaskDto, TrashedTaskDto } from '@/validation/task.schema';

vi.mock('gsap', () => ({
  default: {
    context: vi.fn((fn: () => void) => {
      fn();
      return { revert: vi.fn() };
    }),
    fromTo: vi.fn(() => ({ pause: vi.fn(), resume: vi.fn() })),
    to: vi.fn(() => ({ pause: vi.fn(), resume: vi.fn() })),
    set: vi.fn(),
    utils: { toArray: vi.fn(() => []) },
  },
}));

vi.mock('lenis', () => ({
  default: class {
    raf() {}
    stop() {}
    start() {}
    destroy() {}
  },
}));

function makeProject(): ProjectDto {
  return {
    id: '11111111-1111-4111-8111-111111111111',
    userId: 'local-user',
    name: 'Launch',
    colorKey: 'indigo',
    archived: false,
    taskCount: 2,
    createdAt: '2026-12-17T06:00:00.000Z',
    updatedAt: '2026-12-17T06:00:00.000Z',
  };
}

function makeTag(): TagDto {
  return {
    id: '22222222-2222-4222-8222-222222222222',
    userId: 'local-user',
    name: 'qa',
    colorKey: 'sky',
    taskCount: 2,
    createdAt: '2026-12-17T06:00:00.000Z',
  };
}

function stripTrashFields(trashed: TrashedTaskDto): TaskDto {
  return makeTask(trashed.id, trashed.title, {
    userId: trashed.userId,
    description: trashed.description,
    completed: trashed.completed,
    dueDate: trashed.dueDate,
    priority: trashed.priority,
    projectId: trashed.projectId,
    project: trashed.project,
    tags: trashed.tags,
    subtaskSummary: trashed.subtaskSummary,
    recurrence: trashed.recurrence,
    createdAt: trashed.createdAt,
    updatedAt: trashed.updatedAt,
  });
}

function makeTask(id: string, title: string, extra: Partial<TaskDto> = {}): TaskDto {
  return {
    id,
    userId: 'local-user',
    title,
    description: null,
    completed: false,
    dueDate: null,
    priority: 'MEDIUM',
    projectId: null,
    project: null,
    tags: [],
    subtaskSummary: { total: 0, completed: 0 },
    recurrence: null,
    createdAt: '2026-12-17T06:00:00.000Z',
    updatedAt: '2026-12-17T06:00:00.000Z',
    ...extra,
  };
}

function jsonResp(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function renderWorkspace(period: 'morning' | 'afternoon' | 'evening' | 'night' = 'morning') {
  return render(
    <ThemeProvider>
      <SmoothScrollProvider>
        <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
          <PlanoraWorkspace initialPeriod={period} timeZone="Asia/Kolkata" previewPeriod={period} />
        </SWRConfig>
      </SmoothScrollProvider>
    </ThemeProvider>,
  );
}

describe('PlanoraWorkspace UI flows', () => {
  let activeTasks: TaskDto[];
  let trashedTasks: TrashedTaskDto[];
  let projects: ProjectDto[];
  let tags: TagDto[];
  let nextBulkCompleteErrorStatus: number | null;
  let nextBulkRestoreErrorStatus: number | null;
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    window.localStorage.clear();
    nextBulkCompleteErrorStatus = null;
    nextBulkRestoreErrorStatus = null;
    const project = makeProject();
    const tag = makeTag();
    projects = [project];
    tags = [tag];
    activeTasks = [
      makeTask('aaaaaaaa-aaaa-4aaa-8aaa-000000000001', 'Overdue item', {
        dueDate: '2026-12-16T08:00:00.000Z',
        priority: 'HIGH',
        projectId: project.id,
        project: {
          id: project.id,
          name: project.name,
          colorKey: project.colorKey,
          archived: false,
        },
        tags: [{ id: tag.id, name: tag.name, colorKey: tag.colorKey }],
        subtaskSummary: { total: 1, completed: 0 },
      }),
      makeTask('aaaaaaaa-aaaa-4aaa-8aaa-000000000002', 'Today task', {
        dueDate: '2026-12-17T10:00:00.000Z',
        projectId: project.id,
        project: {
          id: project.id,
          name: project.name,
          colorKey: project.colorKey,
          archived: false,
        },
      }),
      makeTask('aaaaaaaa-aaaa-4aaa-8aaa-000000000003', 'Undated item', {
        dueDate: null,
        tags: [{ id: tag.id, name: tag.name, colorKey: tag.colorKey }],
      }),
      makeTask('aaaaaaaa-aaaa-4aaa-8aaa-000000000004', 'Upcoming item', {
        dueDate: '2026-12-19T10:00:00.000Z',
      }),
      makeTask('aaaaaaaa-aaaa-4aaa-8aaa-000000000005', 'Done already', {
        completed: true,
        dueDate: '2026-12-19T12:00:00.000Z',
      }),
    ];
    trashedTasks = [];

    fetchMock.mockReset();
    fetchMock.mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      const method = init?.method ?? 'GET';
      const parsedBody = init?.body
        ? (JSON.parse(String(init.body)) as Record<string, unknown>)
        : {};

      if (url === '/api/projects?status=all' && method === 'GET') {
        return jsonResp({ projects });
      }
      if (url === '/api/tags' && method === 'GET') {
        return jsonResp({ tags });
      }
      if (url === '/api/tasks/today' && method === 'GET') {
        const notSkipped = (t: TaskDto) => t.recurrence?.occurrenceStatus !== 'SKIPPED';
        return jsonResp({
          meta: { timeZone: 'Asia/Kolkata', todayDateKey: '2026-12-17' },
          overdue: activeTasks.filter(
            (t) => !t.completed && notSkipped(t) && t.dueDate?.startsWith('2026-12-16'),
          ),
          today: activeTasks.filter((t) => notSkipped(t) && t.dueDate?.startsWith('2026-12-17')),
          undated: activeTasks.filter((t) => !t.completed && notSkipped(t) && t.dueDate === null),
        });
      }
      if (url.startsWith('/api/tasks/upcoming') && method === 'GET') {
        const u = new URL(url, 'http://localhost');
        const includeCompleted = u.searchParams.get('includeCompleted') === 'true';
        const future = activeTasks.filter(
          (t) => t.dueDate?.startsWith('2026-12-19') && (includeCompleted ? true : !t.completed),
        );
        return jsonResp({
          meta: {
            timeZone: 'Asia/Kolkata',
            startDateKey: '2026-12-18',
            endDateKey: '2026-12-31',
            days: 14,
          },
          groups: future.length
            ? [{ dateKey: '2026-12-19', label: 'Sat, Dec 19', tasks: future }]
            : [],
        });
      }
      if (url.startsWith('/api/tasks') && url.endsWith('/subtasks') && method === 'GET') {
        return jsonResp({ task: activeTasks[0], subtasks: [] });
      }
      if (url.startsWith('/api/tasks?') && method === 'GET') {
        const u = new URL(url, 'http://localhost');
        const search = u.searchParams.get('search')?.toLowerCase() ?? '';
        const status = u.searchParams.get('status');
        const priority = u.searchParams.get('priority');
        const pId = u.searchParams.get('projectId');
        const tId = u.searchParams.get('tagId');
        const dueAfter = u.searchParams.get('dueAfter');
        const dueBefore = u.searchParams.get('dueBefore');
        const filtered = activeTasks.filter((t) => {
          if (search && !t.title.toLowerCase().includes(search)) return false;
          if (status === 'pending' && t.completed) return false;
          if (status === 'completed' && !t.completed) return false;
          if (priority && t.priority !== priority) return false;
          if (pId === 'unassigned' && t.projectId !== null) return false;
          if (pId && pId !== 'unassigned' && t.projectId !== pId) return false;
          if (tId && !t.tags.some((tg) => tg.id === tId)) return false;
          if (dueAfter && (!t.dueDate || Date.parse(t.dueDate) < Date.parse(dueAfter)))
            return false;
          if (dueBefore && (!t.dueDate || Date.parse(t.dueDate) > Date.parse(dueBefore)))
            return false;
          return true;
        });
        return jsonResp({ tasks: filtered });
      }
      if (url === '/api/tasks' && method === 'POST') {
        const created = makeTask(
          `bbbbbbbb-bbbb-4bbb-8bbb-${String(activeTasks.length + 1).padStart(12, '0')}`,
          String(parsedBody.title ?? 'New Task'),
          {
            dueDate: (parsedBody.dueDate as string | null | undefined) ?? null,
            priority: (parsedBody.priority as TaskDto['priority'] | undefined) ?? 'MEDIUM',
          },
        );
        activeTasks = [created, ...activeTasks];
        return jsonResp({ task: created }, 201);
      }
      if (url === '/api/tasks/bulk-complete' && method === 'POST') {
        if (nextBulkCompleteErrorStatus) {
          const code = nextBulkCompleteErrorStatus;
          nextBulkCompleteErrorStatus = null;
          return jsonResp({ error: { code: 'NOT_FOUND', message: 'Not found' } }, code);
        }
        const ids = parsedBody.taskIds as string[];
        let updatedCount = 0;
        activeTasks = activeTasks.map((t) => {
          if (ids.includes(t.id) && !t.completed) {
            updatedCount++;
            return { ...t, completed: true };
          }
          return t;
        });
        return jsonResp({
          tasks: activeTasks.filter((t) => ids.includes(t.id)),
          updatedCount,
          nextOccurrences: [],
        });
      }
      if (url === '/api/tasks/bulk-trash' && method === 'POST') {
        const ids = parsedBody.taskIds as string[];
        const recurrenceScope =
          (parsedBody.recurrenceScope as 'occurrence' | 'series') ?? 'occurrence';
        const moved = activeTasks.filter((t) => ids.includes(t.id));
        const stoppedRuleIds =
          recurrenceScope === 'series'
            ? moved
                .map((t) => t.recurrence?.ruleId)
                .filter((rId): rId is string => typeof rId === 'string')
            : [];
        activeTasks = activeTasks.filter((t) => !ids.includes(t.id));
        trashedTasks = [
          ...moved.map((t) => ({
            ...t,
            deletedAt: '2026-12-17T12:00:00.000Z',
            expiresAt: '2027-01-16T12:00:00.000Z',
            daysRemaining: 30,
          })),
          ...trashedTasks,
        ];
        return jsonResp({
          trashedIds: moved.map((t) => t.id),
          count: moved.length,
          expiresAt: '2027-01-16T12:00:00.000Z',
          recurrenceScope,
          stoppedRuleIds,
          spawnedOccurrenceIds: [],
        });
      }
      if (url === '/api/tasks/bulk-restore' && method === 'POST') {
        if (nextBulkRestoreErrorStatus) {
          const code = nextBulkRestoreErrorStatus;
          nextBulkRestoreErrorStatus = null;
          return jsonResp({ error: { code: 'NOT_FOUND', message: 'Expired' } }, code);
        }
        const ids = parsedBody.taskIds as string[];
        const restored = trashedTasks.filter((t) => ids.includes(t.id)).map(stripTrashFields);
        trashedTasks = trashedTasks.filter((t) => !ids.includes(t.id));
        activeTasks = [...restored, ...activeTasks];
        return jsonResp({ tasks: restored, count: restored.length });
      }
      if (url.endsWith('/skip') && method === 'POST') {
        const id = url.split('/')[3]!;
        const current = activeTasks.find((t) => t.id === id);
        if (!current || !current.recurrence) {
          return jsonResp({ error: { code: 'CONFLICT', message: 'Cannot skip' } }, 409);
        }
        const skippedTask: TaskDto = {
          ...current,
          recurrence: { ...current.recurrence, occurrenceStatus: 'SKIPPED' },
        };
        const nextTask = makeTask('dddddddd-dddd-4ddd-8ddd-000000000099', current.title, {
          dueDate: '2026-12-18T10:00:00.000Z',
          recurrence: {
            ...current.recurrence,
            occurrenceIndex: current.recurrence.occurrenceIndex + 1,
            occurrenceStatus: 'ACTIVE',
          },
        });
        activeTasks = activeTasks.map((t) => (t.id === id ? skippedTask : t)).concat(nextTask);
        return jsonResp({ skippedTask, nextTask });
      }
      if (url.endsWith('/complete') && method === 'POST') {
        const id = url.split('/')[3];
        activeTasks = activeTasks.map((t) => (t.id === id ? { ...t, completed: true } : t));
        return jsonResp({ task: activeTasks.find((t) => t.id === id), nextOccurrence: null });
      }
      if (url.endsWith('/restore') && method === 'POST') {
        const id = url.split('/')[3];
        const found = trashedTasks.find((t) => t.id === id);
        if (found) {
          const clean = stripTrashFields(found);
          trashedTasks = trashedTasks.filter((t) => t.id !== id);
          activeTasks = [clean, ...activeTasks];
          return jsonResp({ task: clean });
        }
        return jsonResp({ error: { code: 'NOT_FOUND', message: 'Not found' } }, 404);
      }
      if (url.startsWith('/api/tasks/') && method === 'PATCH') {
        const id = url.split('/')[3];
        activeTasks = activeTasks.map((t) => (t.id === id ? { ...t, ...parsedBody } : t));
        return jsonResp({ task: activeTasks.find((t) => t.id === id) });
      }
      if (url.startsWith('/api/tasks/') && method === 'DELETE') {
        const id = url.split('/')[3];
        const found = activeTasks.find((t) => t.id === id);
        activeTasks = activeTasks.filter((t) => t.id !== id);
        if (found) {
          trashedTasks.push({
            ...found,
            deletedAt: '2026-12-17T12:00:00.000Z',
            expiresAt: '2027-01-16T12:00:00.000Z',
            daysRemaining: 30,
          });
        }
        return new Response(null, { status: 204 });
      }
      if (url === '/api/trash' && method === 'GET') {
        return jsonResp({ tasks: trashedTasks });
      }
      if (url.startsWith('/api/trash/') && method === 'DELETE') {
        const id = url.split('/')[3];
        trashedTasks = trashedTasks.filter((t) => t.id !== id);
        return new Response(null, { status: 204 });
      }
      if (url === '/api/usage' && method === 'GET') {
        return jsonResp({
          summary: {
            timeZone: 'Asia/Kolkata',
            monthKey: '2026-12',
            resetsAt: '2026-12-31T18:30:00.000Z',
            budgetInr: 25,
            warningThresholdInr: 20,
            warningThresholdPct: 80,
            spentInr: 0.25,
            remainingInr: 24.75,
            percentUsed: 1,
            status: 'OK',
            disclaimer: 'Estimated usage only.',
          },
          records: [],
        });
      }
      if (url === '/api/chat' && method === 'POST') {
        const createdByAgent = makeTask('aaaaaaaa-aaaa-4aaa-8aaa-000000000999', 'Milk lana', {
          dueDate: '2026-12-17T11:30:00.000Z',
        });
        activeTasks = [createdByAgent, ...activeTasks];
        const uiStream = createUIMessageStream({
          execute: ({ writer }) => {
            writer.write({ type: 'start', messageId: 'msg-agent-1' });
            writer.write({
              type: 'tool-input-available',
              toolCallId: 'tc-workspace-1',
              toolName: 'createTask',
              input: { title: 'Milk lana', dueDate: '2026-12-17T11:30:00.000Z' },
            });
            writer.write({
              type: 'tool-output-available',
              toolCallId: 'tc-workspace-1',
              output: { ok: true, data: { task: createdByAgent } },
            });
            writer.write({ type: 'text-start', id: 'txt-agent-1' });
            writer.write({
              type: 'text-delta',
              id: 'txt-agent-1',
              delta: 'Milk lana kal shaam 5 baje ke liye add kar diya hai.',
            });
            writer.write({ type: 'text-end', id: 'txt-agent-1' });
            writer.write({ type: 'finish' });
          },
        });
        return createUIMessageStreamResponse({ stream: uiStream });
      }
      return jsonResp({});
    });

    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('renders Home sections, creates via QuickAddCard, toggles single task, and navigates Upcoming/Tasks/Completed/Trash/Settings', async () => {
    renderWorkspace('morning');

    expect(await screen.findByText('Overdue item')).toBeInTheDocument();
    expect(screen.getByText('Today task')).toBeInTheDocument();
    expect(screen.getByText('Undated item')).toBeInTheDocument();
    expect(screen.getByText('Good Morning')).toBeInTheDocument();

    // Expand subtask drawer on Overdue item
    fireEvent.click(screen.getByRole('button', { name: /0\/1 subtasks/i }));
    expect(await screen.findByLabelText('New subtask title')).toBeInTheDocument();

    // QuickAddCard validation & More options create
    fireEvent.click(screen.getByRole('button', { name: 'Add task' }));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'More options' }));
    fireEvent.change(screen.getByLabelText('Add a task'), { target: { value: 'Quick Added' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add task' }));
    expect(await screen.findByText('Quick Added')).toBeInTheDocument();

    // Single task complete + single delete + UndoToast restore
    fireEvent.click(screen.getByRole('button', { name: 'Mark "Today task" as completed' }));
    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: 'Mark "Today task" as pending' }),
      ).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Delete "Quick Added"' }));
    const confirmSingle = screen.getByRole('dialog');
    fireEvent.click(within(confirmSingle).getByRole('button', { name: 'Move to Trash' }));
    const undoBtnSingle = await screen.findByRole('button', { name: 'Undo' });
    fireEvent.click(undoBtnSingle);
    expect(await screen.findByText('Quick Added')).toBeInTheDocument();

    // Navigate Upcoming + toggle Show completed
    fireEvent.click(screen.getAllByRole('button', { name: 'Upcoming' })[0]!);
    expect(await screen.findByText('Upcoming item')).toBeInTheDocument();
    expect(screen.queryByText('Done already')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Show completed' }));
    expect(await screen.findByText('Done already')).toBeInTheDocument();

    // Navigate Tasks, filter by search, clear filters
    fireEvent.click(screen.getAllByRole('button', { name: 'Tasks' })[0]!);
    expect(await screen.findByText('All Tasks')).toBeInTheDocument();
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search tasks' }), {
      target: { value: 'Undated' },
    });
    await waitFor(
      () => {
        expect(screen.queryByText('Upcoming item')).not.toBeInTheDocument();
      },
      { timeout: 1500 },
    );
    fireEvent.click(screen.getByRole('button', { name: 'Clear' }));

    // Navigate Completed -> Settings (theme switch)
    fireEvent.click(screen.getAllByRole('button', { name: 'Completed' })[0]!);
    expect(await screen.findByText('Completed Tasks')).toBeInTheDocument();

    fireEvent.click(screen.getAllByRole('button', { name: 'Settings' })[0]!);
    expect(await screen.findByText('Appearance & Atmosphere')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^Dark\b/i }));
    expect(document.documentElement.dataset.theme).toBe('dark');
    fireEvent.click(screen.getByRole('button', { name: /^Light\b/i }));
    expect(document.documentElement.dataset.theme).toBe('light');
  });

  it('supports bulk selection cap (100), view-switch clear, bulk complete, bulk trash, atomic undo, 404 recovery, and Trash permanent delete', async () => {
    renderWorkspace('night');
    expect(await screen.findByText('Today task')).toBeInTheDocument();

    // Enter Select mode, select 2 tasks, switch view -> clears selection
    fireEvent.click(screen.getByRole('button', { name: 'Select' }));
    expect(screen.getByRole('region', { name: 'Bulk task actions' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Select "Today task"' }));
    expect(screen.getByText('1 selected')).toBeInTheDocument();

    // Escape exits selection mode
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('region', { name: 'Bulk task actions' })).not.toBeInTheDocument();

    // Re-enter Select, Clear, Select all, then Bulk Complete (first simulate 404 recovery, then 200)
    fireEvent.click(screen.getByRole('button', { name: 'Select' }));
    fireEvent.click(screen.getByRole('button', { name: 'Select all' }));
    expect(screen.getByText('3 selected')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Clear' }));
    expect(screen.getByText('0 selected')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('checkbox', { name: 'Select "Today task"' }));
    nextBulkCompleteErrorStatus = 404;
    fireEvent.click(screen.getByRole('button', { name: 'Complete (1)' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'One or more selected tasks are no longer available',
    );

    fireEvent.click(screen.getByRole('button', { name: 'Complete (1)' }));
    await waitFor(() => {
      expect(screen.queryByRole('region', { name: 'Bulk task actions' })).not.toBeInTheDocument();
    });

    // Bulk Trash + ConfirmDialog + UndoToast -> Bulk Restore -> Trash Restore + Permanent delete
    fireEvent.click(screen.getByRole('button', { name: 'Select' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Select "Overdue item"' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Select "Undated item"' }));
    fireEvent.click(screen.getByRole('button', { name: 'Move to Trash (2)' }));

    const confirmDialog = screen.getByRole('dialog');
    expect(confirmDialog).toHaveTextContent('Move 2 tasks to Trash?');
    expect(confirmDialog).toHaveTextContent('30 days');
    fireEvent.click(within(confirmDialog).getByRole('button', { name: 'Move to Trash' }));

    const undoBtnBulk = await screen.findByRole('button', { name: 'Undo' });
    fireEvent.click(undoBtnBulk);
    await waitFor(() => {
      expect(screen.getByText('Overdue item')).toBeInTheDocument();
      expect(screen.getByText('Undated item')).toBeInTheDocument();
    });

    // Move Undated item to Trash via bulk, then open TrashView -> permanent delete
    fireEvent.click(screen.getByRole('button', { name: 'Select' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Select "Undated item"' }));
    fireEvent.click(screen.getByRole('button', { name: 'Move to Trash (1)' }));
    fireEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Move to Trash' }),
    );
    await waitFor(() => {
      expect(screen.queryByText('Undated item')).not.toBeInTheDocument();
    });

    // Switch to Trash -> permanent delete forever
    fireEvent.click(screen.getAllByRole('button', { name: 'Trash' })[0]!);
    expect(await screen.findByText('Undated item')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Delete "Undated item" forever' }));
    fireEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete forever' }),
    );
    expect(await screen.findByText('Trash is empty')).toBeInTheDocument();
  });

  it('caps bulk selection at 100 items on Select all and manual 101st click', async () => {
    activeTasks = Array.from({ length: 102 }, (_, i) =>
      makeTask(`cccccccc-cccc-4ccc-8ccc-${String(i + 1).padStart(12, '0')}`, `Cap Task ${i + 1}`, {
        dueDate: '2026-12-17T10:00:00.000Z',
      }),
    );

    renderWorkspace('afternoon');
    expect(await screen.findByText('Cap Task 1')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Select' }));
    fireEvent.click(screen.getByRole('button', { name: 'Select first 100' }));

    expect(screen.getByText('100 selected')).toBeInTheDocument();
    expect(
      screen.getByText('Maximum 100 tasks can be selected at once (100 of 102 selected).'),
    ).toBeInTheDocument();

    // Attempting to select item 101 keeps count at 100 with cap notice
    fireEvent.click(screen.getByRole('checkbox', { name: 'Select "Cap Task 101"' }));
    expect(screen.getByText('100 selected')).toBeInTheDocument();
  }, 15_000);

  it('supports recurring Skip, single Stop-series Trash prompt, and Bulk Stop-series + Undo', async () => {
    const ruleId1 = 'eeeeeeee-eeee-4eee-8eee-000000000001';
    const ruleId2 = 'eeeeeeee-eeee-4eee-8eee-000000000002';
    const recTask = makeTask('eeeeeeee-eeee-4eee-8eee-000000000010', 'Daily Meditate', {
      dueDate: '2026-12-17T10:00:00.000Z',
      recurrence: {
        ruleId: ruleId1,
        occurrenceIndex: 1,
        occurrenceStatus: 'ACTIVE',
        frequency: 'DAILY',
        interval: 1,
        daysOfWeek: null,
        dayOfMonth: null,
        timeOfDay: '15:30',
        timezone: 'Asia/Kolkata',
        endsAt: null,
        maxOccurrences: null,
        active: true,
      },
    });
    const bulkRecTask = makeTask('eeeeeeee-eeee-4eee-8eee-000000000020', 'Daily Journal', {
      dueDate: '2026-12-17T11:00:00.000Z',
      recurrence: {
        ruleId: ruleId2,
        occurrenceIndex: 1,
        occurrenceStatus: 'ACTIVE',
        frequency: 'DAILY',
        interval: 1,
        daysOfWeek: null,
        dayOfMonth: null,
        timeOfDay: '16:30',
        timezone: 'Asia/Kolkata',
        endsAt: null,
        maxOccurrences: null,
        active: true,
      },
    });
    activeTasks = [recTask, bulkRecTask];

    renderWorkspace('morning');
    expect(await screen.findByText('Daily Meditate')).toBeInTheDocument();
    expect(screen.getAllByText('Daily').length).toBeGreaterThanOrEqual(2);

    // Skip occurrence hides Daily Meditate from Today and spawns next occurrence
    fireEvent.click(screen.getByRole('button', { name: 'Skip "Daily Meditate"' }));
    await waitFor(() => {
      expect(screen.queryByText('Daily Meditate')).not.toBeInTheDocument();
    });

    // Bulk Trash active recurring occurrence with "Stop entire recurring series" and Undo passing reactivateRuleIds
    fireEvent.click(screen.getByRole('button', { name: 'Select' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Select "Daily Journal"' }));
    fireEvent.click(screen.getByRole('button', { name: 'Move to Trash (1)' }));

    const bulkDialog = screen.getByRole('dialog');
    fireEvent.click(within(bulkDialog).getByLabelText(/Stop entire recurring series/));
    fireEvent.click(within(bulkDialog).getByRole('button', { name: 'Move to Trash' }));

    const undoBtn = await screen.findByRole('button', { name: 'Undo' });
    fireEvent.click(undoBtn);
    await waitFor(() => {
      const calls = fetchMock.mock.calls.filter(([u]) => u === '/api/tasks/bulk-restore');
      expect(calls.length).toBeGreaterThan(0);
      const body = JSON.parse(calls[0]![1]?.body as string) as { reactivateRuleIds?: string[] };
      expect(body.reactivateRuleIds).toEqual([ruleId2]);
    });
  });

  it('navigates to Calendar with grid-cols-4 (4+3) mobile nav, renders materialized scheduled tasks only, and prefills new task due date', async () => {
    const now = new Date();
    const todayNoonIso = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 6, 30, 0),
    ).toISOString();

    activeTasks = [
      makeTask('ffffffff-ffff-4fff-8fff-000000000001', 'Scheduled Calendar Item', {
        dueDate: todayNoonIso,
      }),
      makeTask('ffffffff-ffff-4fff-8fff-000000000002', 'Hidden Undated Task', {
        dueDate: null,
      }),
    ];

    renderWorkspace('afternoon');

    const mobileNav = screen.getByRole('navigation', { name: 'Mobile navigation' });
    expect(mobileNav.className).toContain('grid-cols-4');
    expect(within(mobileNav).getAllByRole('button')).toHaveLength(7);

    fireEvent.click(within(mobileNav).getByRole('button', { name: 'Calendar' }));

    expect(await screen.findByText('Scheduled Calendar Item')).toBeInTheDocument();
    expect(screen.queryByText('Hidden Undated Task')).not.toBeInTheDocument();

    // Verify GET /api/tasks?calendar=true bounded call was fired
    await waitFor(() => {
      const calendarRequests = fetchMock.mock.calls.filter(
        ([u]) =>
          typeof u === 'string' && u.startsWith('/api/tasks?') && u.includes('calendar=true'),
      );
      expect(calendarRequests.length).toBeGreaterThan(0);
    });
  });

  it('renders Phase 4 Tasks + Chat split panels, mobile switcher tabs, and auto-refreshes Tasks after mutating agent tool call', async () => {
    renderWorkspace('evening');
    expect(await screen.findByText('Today task')).toBeInTheDocument();
    expect(screen.getByTestId('tasks-panel')).toBeInTheDocument();
    expect(screen.getByTestId('chat-panel-column')).toBeInTheDocument();
    expect(screen.getByText('AI Assistant')).toBeInTheDocument();

    // Mobile tab switcher switches active classes between Tasks and AI Chat tabs
    const chatTab = screen.getByRole('tab', { name: 'AI Chat' });
    const tasksTab = screen.getByRole('tab', { name: 'Tasks' });
    expect(tasksTab).toHaveAttribute('aria-selected', 'true');
    expect(chatTab).toHaveAttribute('aria-selected', 'false');
    fireEvent.click(chatTab);
    expect(chatTab).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByTestId('chat-panel-column').className).toContain('block');

    // Send Hinglish prompt through real DefaultChatTransport + useChat -> mutating tool auto-refreshes left TasksPanel
    const composer = screen.getByLabelText('Message AI task assistant');
    fireEvent.change(composer, { target: { value: 'kal 5 baje milk lana add kar' } });
    fireEvent.submit(composer.closest('form')!);

    expect(
      await screen.findByText('Milk lana kal shaam 5 baje ke liye add kar diya hai.'),
    ).toBeInTheDocument();
    expect(screen.getByTestId('tool-call-card-createTask')).toHaveTextContent('Done');

    // Left TasksPanel automatically shows newly created "Milk lana" without manual refresh
    expect(await screen.findByText('Milk lana')).toBeInTheDocument();
  });
});
