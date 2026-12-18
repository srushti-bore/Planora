import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { SWRConfig } from 'swr';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TaskFormDialog } from '@/components/tasks/TaskFormDialog';
import * as taskClient from '@/components/tasks/task-client';
import { SmoothScrollProvider } from '@/components/ui/SmoothScrollProvider';
import type { ProjectDto } from '@/validation/project.schema';
import type { TagDto } from '@/validation/tag.schema';
import type { TaskDto } from '@/validation/task.schema';

vi.mock('lenis', () => ({
  default: class {
    raf() {}
    stop() {}
    start() {}
    destroy() {}
  },
}));

const projects: ProjectDto[] = [
  {
    id: '11111111-1111-4111-8111-111111111111',
    userId: 'local-user',
    name: 'Work',
    colorKey: 'indigo',
    archived: false,
    taskCount: 1,
    createdAt: '2026-12-17T08:00:00.000Z',
    updatedAt: '2026-12-17T08:00:00.000Z',
  },
  {
    id: '22222222-2222-4222-8222-222222222222',
    userId: 'local-user',
    name: 'Old Archive',
    colorKey: 'slate',
    archived: true,
    taskCount: 0,
    createdAt: '2026-12-17T08:00:00.000Z',
    updatedAt: '2026-12-17T08:00:00.000Z',
  },
];

const tags: TagDto[] = Array.from({ length: 21 }, (_, i) => ({
  id: `33333333-3333-4333-8333-${String(i + 1).padStart(12, '0')}`,
  userId: 'local-user',
  name: `tag-${i + 1}`,
  colorKey: 'sky',
  taskCount: 0,
  createdAt: '2026-12-17T08:00:00.000Z',
}));

function renderDialog(ui: React.ReactElement) {
  return render(
    <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
      <SmoothScrollProvider>{ui}</SmoothScrollProvider>
    </SWRConfig>,
  );
}

describe('TaskFormDialog & ModalDialog interactions', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(taskClient, 'fetchSubtasks').mockResolvedValue({
      task: {
        id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
        userId: 'local-user',
        title: 'Existing task',
        description: 'Notes',
        completed: false,
        dueDate: '2026-12-18T10:00:00.000Z',
        priority: 'HIGH',
        projectId: projects[1]!.id,
        project: {
          id: projects[1]!.id,
          name: 'Old Archive',
          colorKey: 'slate',
          archived: true,
        },
        tags: [{ id: tags[0]!.id, name: tags[0]!.name, colorKey: 'sky' }],
        subtaskSummary: { total: 0, completed: 0 },
        recurrence: null,
        createdAt: '2026-12-17T08:00:00.000Z',
        updatedAt: '2026-12-17T08:00:00.000Z',
      },
      subtasks: [],
    });
  });

  it('validates create fields, enforces 20-tag selection cap, submits payload, and surfaces errors', async () => {
    const onClose = vi.fn();
    const onCreate = vi
      .fn()
      .mockRejectedValueOnce(new taskClient.TaskClientError('Server unavailable', 'INTERNAL', 500))
      .mockResolvedValueOnce(undefined);
    const onUpdate = vi.fn();

    renderDialog(
      <TaskFormDialog
        open={true}
        task={null}
        timeZone="Asia/Kolkata"
        projects={projects}
        tags={tags}
        defaultProjectId={projects[0]!.id}
        onClose={onClose}
        onCreate={onCreate}
        onUpdate={onUpdate}
      />,
    );

    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(
      screen.queryByRole('option', { name: 'Old Archive (Archived)' }),
    ).not.toBeInTheDocument();

    // Empty title rejected client-side
    fireEvent.click(screen.getByRole('button', { name: 'Create task' }));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(onCreate).not.toHaveBeenCalled();

    // Enforce 20-tag cap
    for (let i = 0; i < 21; i++) {
      fireEvent.click(screen.getByRole('button', { name: `tag-${i + 1}` }));
    }
    expect(screen.getByRole('alert')).toHaveTextContent('A task can have at most 20 tags.');
    expect(screen.getByText('20/20')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Title/), { target: { value: 'Ship tests' } });
    fireEvent.change(screen.getByLabelText('Description'), { target: { value: 'Unit coverage' } });
    fireEvent.change(screen.getByLabelText('Priority'), { target: { value: 'HIGH' } });
    fireEvent.change(screen.getByLabelText(/Due date/), {
      target: { value: '2026-12-20T09:30' },
    });

    // Clear due date toggle works cleanly
    fireEvent.click(screen.getByRole('button', { name: 'Clear' }));
    expect((screen.getByLabelText(/Due date/) as HTMLInputElement).value).toBe('');

    // First submit surfaces server error without closing
    fireEvent.click(screen.getByRole('button', { name: 'Create task' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Server unavailable');
    expect(onClose).not.toHaveBeenCalled();

    // Retry succeeds and closes
    fireEvent.click(screen.getByRole('button', { name: 'Create task' }));
    await waitFor(() => {
      expect(onCreate).toHaveBeenCalledTimes(2);
      expect(onClose).toHaveBeenCalled();
    });
  });

  it('supports editing task diffs, no-op close, archived project retention, and Escape close', async () => {
    const task: TaskDto = {
      id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      userId: 'local-user',
      title: 'Existing task',
      description: 'Notes',
      completed: false,
      dueDate: '2026-12-18T10:00:00.000Z',
      priority: 'HIGH',
      projectId: projects[1]!.id,
      project: { id: projects[1]!.id, name: 'Old Archive', colorKey: 'slate', archived: true },
      tags: [{ id: tags[0]!.id, name: tags[0]!.name, colorKey: 'sky' }],
      subtaskSummary: { total: 0, completed: 0 },
      recurrence: null,
      createdAt: '2026-12-17T08:00:00.000Z',
      updatedAt: '2026-12-17T08:00:00.000Z',
    };
    const onClose = vi.fn();
    const onUpdate = vi.fn().mockResolvedValue(undefined);

    const { rerender } = renderDialog(
      <TaskFormDialog
        open={true}
        task={task}
        timeZone="UTC"
        projects={projects}
        tags={tags.slice(0, 3)}
        onClose={onClose}
        onCreate={vi.fn()}
        onUpdate={onUpdate}
      />,
    );

    expect(screen.getByRole('option', { name: 'Old Archive (Archived)' })).toBeInTheDocument();

    // Unchanged form closes immediately without API call
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(onUpdate).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalledTimes(1);

    // Edit fields and submit diff
    rerender(
      <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
        <SmoothScrollProvider>
          <TaskFormDialog
            open={true}
            task={task}
            timeZone="UTC"
            projects={projects}
            tags={tags.slice(0, 3)}
            onClose={onClose}
            onCreate={vi.fn()}
            onUpdate={onUpdate}
          />
        </SmoothScrollProvider>
      </SWRConfig>,
    );

    fireEvent.change(screen.getByLabelText(/Title/), { target: { value: 'Renamed task' } });
    fireEvent.click(screen.getByLabelText('Completed'));
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));

    await waitFor(() => {
      expect(onUpdate).toHaveBeenCalledWith(task.id, {
        title: 'Renamed task',
        completed: true,
      });
    });

    // Escape closes dialog via ModalDialog listener
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalled();
  });

  it('builds weekly recurrence schedule, requires due date, and sends Future series editScope', async () => {
    const onCreate = vi.fn().mockResolvedValue(undefined);
    const onUpdate = vi.fn().mockResolvedValue(undefined);
    const onClose = vi.fn();

    const { rerender } = renderDialog(
      <TaskFormDialog
        open={true}
        task={null}
        timeZone="Asia/Kolkata"
        projects={projects}
        tags={tags.slice(0, 2)}
        onClose={onClose}
        onCreate={onCreate}
        onUpdate={onUpdate}
      />,
    );

    fireEvent.change(screen.getByLabelText(/Title/), { target: { value: 'Team sync' } });
    fireEvent.change(screen.getByLabelText('Repeat'), { target: { value: 'WEEKLY' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create task' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Recurring tasks require a due date',
    );

    fireEvent.change(screen.getByLabelText(/Due date/), { target: { value: '2026-12-21T09:00' } });
    fireEvent.click(screen.getByRole('button', { name: 'Wednesday' }));
    fireEvent.change(screen.getByLabelText('Ends'), { target: { value: 'COUNT' } });
    fireEvent.change(screen.getByLabelText('Max occurrences'), { target: { value: '6' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create task' }));

    await waitFor(() => {
      expect(onCreate).toHaveBeenCalledWith(
        expect.objectContaining({
          title: 'Team sync',
          recurrence: expect.objectContaining({
            frequency: 'WEEKLY',
            interval: 1,
            daysOfWeek: [1, 3],
            maxOccurrences: 6,
          }),
        }),
      );
    });

    const recurringTask: TaskDto = {
      id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
      userId: 'local-user',
      title: 'Team sync',
      description: null,
      completed: false,
      dueDate: '2026-12-21T03:30:00.000Z',
      priority: 'MEDIUM',
      projectId: null,
      project: null,
      tags: [],
      subtaskSummary: { total: 0, completed: 0 },
      recurrence: {
        ruleId: '99999999-9999-4999-8999-999999999999',
        occurrenceIndex: 1,
        occurrenceStatus: 'ACTIVE',
        frequency: 'WEEKLY',
        interval: 1,
        daysOfWeek: [1, 3],
        dayOfMonth: null,
        timeOfDay: '09:00',
        timezone: 'Asia/Kolkata',
        endsAt: null,
        maxOccurrences: 6,
        active: true,
      },
      createdAt: '2026-12-17T08:00:00.000Z',
      updatedAt: '2026-12-17T08:00:00.000Z',
    };

    rerender(
      <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
        <SmoothScrollProvider>
          <TaskFormDialog
            open={true}
            task={recurringTask}
            timeZone="Asia/Kolkata"
            projects={projects}
            tags={tags.slice(0, 2)}
            onClose={onClose}
            onCreate={onCreate}
            onUpdate={onUpdate}
          />
        </SmoothScrollProvider>
      </SWRConfig>,
    );

    fireEvent.click(screen.getByLabelText('Future series'));
    fireEvent.change(screen.getByLabelText(/Title/), { target: { value: 'Updated Team Sync' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));

    await waitFor(() => {
      expect(onUpdate).toHaveBeenCalledWith(recurringTask.id, {
        title: 'Updated Team Sync',
        editScope: 'series',
      });
    });
  });
});
