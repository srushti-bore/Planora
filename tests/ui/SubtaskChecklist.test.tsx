import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { SWRConfig } from 'swr';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SubtaskChecklist } from '@/components/tasks/SubtaskChecklist';
import * as taskClient from '@/components/tasks/task-client';
import type { SubtaskDto } from '@/validation/subtask.schema';
import type { TaskDto } from '@/validation/task.schema';

function makeTask(overrides: Partial<TaskDto> = {}): TaskDto {
  return {
    id: 'task-1',
    userId: 'local-user',
    title: 'Parent Task',
    description: null,
    completed: false,
    dueDate: null,
    priority: 'MEDIUM',
    projectId: null,
    project: null,
    tags: [],
    subtaskSummary: { total: 0, completed: 0 },
    recurrence: null,
    createdAt: '2026-12-17T08:00:00.000Z',
    updatedAt: '2026-12-17T08:00:00.000Z',
    ...overrides,
  };
}

function makeSubtask(overrides: Partial<SubtaskDto> = {}): SubtaskDto {
  return {
    id: 'sub-1',
    taskId: 'task-1',
    userId: 'local-user',
    title: 'First step',
    completed: false,
    position: 0,
    createdAt: '2026-12-17T08:00:00.000Z',
    updatedAt: '2026-12-17T08:00:00.000Z',
    ...overrides,
  };
}

function renderWithFreshSWR(ui: React.ReactElement) {
  return render(
    <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>{ui}</SWRConfig>,
  );
}

describe('SubtaskChecklist UI component', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('renders loading, error retry, and empty state cleanly', async () => {
    const fetchSpy = vi
      .spyOn(taskClient, 'fetchSubtasks')
      .mockRejectedValueOnce(new taskClient.TaskClientError('Failed to load', 'INTERNAL', 500))
      .mockResolvedValueOnce({ task: makeTask(), subtasks: [] });

    renderWithFreshSWR(<SubtaskChecklist taskId="task-1" parentCompleted={false} />);

    expect(screen.getByText('Loading subtasks...')).toBeInTheDocument();

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Failed to load');

    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    await waitFor(() => {
      expect(
        screen.getByText('No subtasks yet. Add steps below to break down this task.'),
      ).toBeInTheDocument();
    });
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });

  it('creates, toggles (announcing D-046 parent completion), edits, and deletes subtasks', async () => {
    const initialSub = makeSubtask({ id: 'sub-1', title: 'Draft outline', completed: false });
    const completedParent = makeTask({
      completed: true,
      subtaskSummary: { total: 2, completed: 2 },
    });
    const onParentUpdated = vi.fn();
    const onTasksChanged = vi.fn().mockResolvedValue(undefined);

    vi.spyOn(taskClient, 'fetchSubtasks')
      .mockResolvedValueOnce({
        task: makeTask({ subtaskSummary: { total: 1, completed: 0 } }),
        subtasks: [initialSub],
      })
      .mockResolvedValueOnce({
        task: makeTask({ subtaskSummary: { total: 2, completed: 0 } }),
        subtasks: [initialSub, makeSubtask({ id: 'sub-2', title: 'Review draft', position: 1 })],
      })
      .mockResolvedValue({
        task: completedParent,
        subtasks: [
          makeSubtask({ id: 'sub-1', title: 'Draft outline', completed: true }),
          makeSubtask({ id: 'sub-2', title: 'Revised step', completed: true, position: 1 }),
        ],
      });

    const createSpy = vi.spyOn(taskClient, 'createSubtaskRequest').mockResolvedValue({
      subtask: makeSubtask({ id: 'sub-2', title: 'Review draft', position: 1 }),
      task: makeTask({ subtaskSummary: { total: 2, completed: 0 } }),
    });
    const updateSpy = vi
      .spyOn(taskClient, 'updateSubtaskRequest')
      .mockResolvedValueOnce({
        subtask: makeSubtask({ id: 'sub-2', title: 'Review draft', completed: true }),
        task: completedParent,
      })
      .mockResolvedValueOnce({
        subtask: makeSubtask({ id: 'sub-2', title: 'Revised step', completed: true }),
        task: completedParent,
      });
    const deleteSpy = vi
      .spyOn(taskClient, 'deleteSubtaskRequest')
      .mockResolvedValue(makeTask({ subtaskSummary: { total: 1, completed: 1 } }));

    renderWithFreshSWR(
      <SubtaskChecklist
        taskId="task-1"
        parentCompleted={false}
        onTasksChanged={onTasksChanged}
        onParentTaskUpdated={onParentUpdated}
      />,
    );

    expect(await screen.findByText('Draft outline')).toBeInTheDocument();
    expect(screen.getByText('0/1 completed (max 50)')).toBeInTheDocument();

    // Add via Enter key
    const input = screen.getByLabelText('New subtask title');
    fireEvent.change(input, { target: { value: 'Review draft' } });
    fireEvent.keyDown(input, { key: 'Enter' });

    await waitFor(() => {
      expect(createSpy).toHaveBeenCalledWith('task-1', { title: 'Review draft' });
    });

    // Toggle subtask -> announces parent auto-completion
    const toggleBtn = await screen.findByRole('button', {
      name: 'Mark subtask "Review draft" as completed',
    });
    fireEvent.click(toggleBtn);
    await waitFor(() => {
      expect(updateSpy).toHaveBeenCalledWith('task-1', 'sub-2', { completed: true });
      expect(onParentUpdated).toHaveBeenCalledWith(completedParent);
      expect(
        screen.getByText('All subtasks completed. Parent task marked as completed.'),
      ).toBeInTheDocument();
    });

    // Inline edit: Escape cancels, Save updates, empty shows validation error
    fireEvent.click(screen.getByRole('button', { name: 'Edit subtask "Revised step"' }));
    const editInput = screen.getByLabelText('Edit title for subtask "Revised step"');
    fireEvent.keyDown(editInput, { key: 'Escape' });
    expect(
      screen.queryByLabelText('Edit title for subtask "Revised step"'),
    ).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Edit subtask "Revised step"' }));
    const editInput2 = screen.getByLabelText('Edit title for subtask "Revised step"');
    fireEvent.change(editInput2, { target: { value: '   ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByRole('alert')).toBeInTheDocument();

    fireEvent.change(editInput2, { target: { value: 'Final step' } });
    fireEvent.keyDown(editInput2, { key: 'Enter' });
    await waitFor(() => {
      expect(updateSpy).toHaveBeenCalledWith('task-1', 'sub-2', { title: 'Final step' });
    });

    // Delete subtask
    fireEvent.click(screen.getByRole('button', { name: 'Delete subtask "Draft outline"' }));
    await waitFor(() => {
      expect(deleteSpy).toHaveBeenCalledWith('task-1', 'sub-1');
    });
  });

  it('enforces the 50-subtask limit and displays mutation API errors', async () => {
    const fifty = Array.from({ length: 50 }, (_, i) =>
      makeSubtask({ id: `sub-${i}`, title: `Step ${i + 1}`, position: i }),
    );
    vi.spyOn(taskClient, 'fetchSubtasks').mockResolvedValue({
      task: makeTask({ subtaskSummary: { total: 50, completed: 0 } }),
      subtasks: fifty,
    });
    vi.spyOn(taskClient, 'updateSubtaskRequest').mockRejectedValueOnce(
      new taskClient.TaskClientError('Subtask update conflict', 'CONFLICT', 409),
    );

    renderWithFreshSWR(<SubtaskChecklist taskId="task-1" parentCompleted={false} />);

    expect(await screen.findByText('0/50 completed (max 50)')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('Maximum 50 subtasks reached')).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Add step' })).toBeDisabled();

    fireEvent.click(screen.getByRole('button', { name: 'Mark subtask "Step 1" as completed' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Subtask update conflict');
  });
});
