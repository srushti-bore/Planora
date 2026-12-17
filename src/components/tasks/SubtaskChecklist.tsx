'use client';

import { useState, type KeyboardEvent } from 'react';
import useSWR from 'swr';
import { Button } from '@/components/ui/Button';
import {
  createSubtaskSchema,
  MAX_SUBTASKS_PER_TASK,
  MAX_SUBTASK_TITLE_LENGTH,
  updateSubtaskSchema,
  type SubtaskDto,
} from '@/validation/subtask.schema';
import type { TaskDto } from '@/validation/task.schema';
import {
  buildSubtasksUrl,
  createSubtaskRequest,
  deleteSubtaskRequest,
  fetchSubtasks,
  TaskClientError,
  updateSubtaskRequest,
  type SubtasksResponse,
} from './task-client';

interface SubtaskChecklistProps {
  taskId: string;
  parentCompleted: boolean;
  onTasksChanged?: () => Promise<void>;
  onParentTaskUpdated?: (task: TaskDto) => void;
}

export function SubtaskChecklist({
  taskId,
  parentCompleted,
  onTasksChanged,
  onParentTaskUpdated,
}: SubtaskChecklistProps) {
  const url = buildSubtasksUrl(taskId);
  const { data, error, isLoading, mutate } = useSWR<SubtasksResponse, TaskClientError>(
    url,
    fetchSubtasks,
  );

  const [newTitle, setNewTitle] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState('');
  const [pendingSubtaskId, setPendingSubtaskId] = useState<string | null>(null);
  const [isAdding, setIsAdding] = useState(false);
  const [mutationError, setMutationError] = useState<string | null>(null);
  const [liveMessage, setLiveMessage] = useState('');

  const subtasks = data?.subtasks ?? [];
  const completedCount = subtasks.filter((item) => item.completed).length;
  const atLimit = subtasks.length >= MAX_SUBTASKS_PER_TASK;

  const syncAfterMutation = async (nextTask: TaskDto, previousCompleted: boolean) => {
    onParentTaskUpdated?.(nextTask);
    if (!previousCompleted && nextTask.completed) {
      setLiveMessage('All subtasks completed. Parent task marked as completed.');
    }
    await mutate();
    if (onTasksChanged) {
      await onTasksChanged();
    }
  };

  const handleAdd = async () => {
    setMutationError(null);
    setLiveMessage('');

    const parsed = createSubtaskSchema.safeParse({ title: newTitle });
    if (!parsed.success) {
      setMutationError(parsed.error.issues[0]?.message ?? 'Please enter a subtask title.');
      return;
    }

    setIsAdding(true);
    try {
      const wasCompleted = data?.task.completed ?? parentCompleted;
      const result = await createSubtaskRequest(taskId, parsed.data);
      setNewTitle('');
      await syncAfterMutation(result.task, wasCompleted);
    } catch (err) {
      setMutationError(
        err instanceof TaskClientError ? err.message : 'Could not add subtask. Please try again.',
      );
    } finally {
      setIsAdding(false);
    }
  };

  const handleToggle = async (subtask: SubtaskDto) => {
    setMutationError(null);
    setLiveMessage('');
    setPendingSubtaskId(subtask.id);
    try {
      const wasCompleted = data?.task.completed ?? parentCompleted;
      const result = await updateSubtaskRequest(taskId, subtask.id, {
        completed: !subtask.completed,
      });
      await syncAfterMutation(result.task, wasCompleted);
    } catch (err) {
      setMutationError(
        err instanceof TaskClientError
          ? err.message
          : 'Could not update subtask. Please try again.',
      );
    } finally {
      setPendingSubtaskId(null);
    }
  };

  const startEdit = (subtask: SubtaskDto) => {
    setMutationError(null);
    setEditingId(subtask.id);
    setEditingTitle(subtask.title);
  };

  const cancelEdit = () => {
    setEditingId(null);
    setEditingTitle('');
  };

  const saveEdit = async (subtask: SubtaskDto) => {
    setMutationError(null);
    const trimmed = editingTitle.trim();
    if (trimmed === subtask.title) {
      cancelEdit();
      return;
    }
    const parsed = updateSubtaskSchema.safeParse({ title: trimmed });
    if (!parsed.success) {
      setMutationError(parsed.error.issues[0]?.message ?? 'Invalid subtask title.');
      return;
    }

    setPendingSubtaskId(subtask.id);
    try {
      const wasCompleted = data?.task.completed ?? parentCompleted;
      const result = await updateSubtaskRequest(taskId, subtask.id, parsed.data);
      cancelEdit();
      await syncAfterMutation(result.task, wasCompleted);
    } catch (err) {
      setMutationError(
        err instanceof TaskClientError
          ? err.message
          : 'Could not rename subtask. Please try again.',
      );
    } finally {
      setPendingSubtaskId(null);
    }
  };

  const handleDelete = async (subtask: SubtaskDto) => {
    setMutationError(null);
    setLiveMessage('');
    setPendingSubtaskId(subtask.id);
    try {
      const wasCompleted = data?.task.completed ?? parentCompleted;
      const updatedTask = await deleteSubtaskRequest(taskId, subtask.id);
      if (editingId === subtask.id) {
        cancelEdit();
      }
      await syncAfterMutation(updatedTask, wasCompleted);
    } catch (err) {
      setMutationError(
        err instanceof TaskClientError
          ? err.message
          : 'Could not delete subtask. Please try again.',
      );
    } finally {
      setPendingSubtaskId(null);
    }
  };

  const handleAddKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      void handleAdd();
    }
  };

  const handleEditKeyDown = (event: KeyboardEvent<HTMLInputElement>, subtask: SubtaskDto) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      void saveEdit(subtask);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      cancelEdit();
    }
  };

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold tracking-wide text-[var(--muted-color)] uppercase">
          Subtasks
        </span>
        <span className="text-xs text-[var(--muted-color)]">
          {completedCount}/{subtasks.length} completed (max {MAX_SUBTASKS_PER_TASK})
        </span>
      </div>

      <p className="sr-only" aria-live="polite">
        {liveMessage}
      </p>

      {isLoading ? (
        <div aria-busy="true" role="status" className="space-y-1.5">
          <span className="sr-only">Loading subtasks...</span>
          {[0, 1].map((idx) => (
            <div
              key={idx}
              className="h-9 animate-pulse rounded-[var(--radius-sm)] border border-[var(--border-color)] bg-[var(--card-alt-bg)]"
            />
          ))}
        </div>
      ) : error ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-sm)] border border-[var(--overdue-border)] bg-[var(--overdue-bg)] px-3 py-2 text-xs text-[var(--overdue-fg)]"
        >
          <span>{error.message || 'Could not load subtasks.'}</span>
          <Button variant="secondary" size="sm" onClick={() => void mutate()}>
            Retry
          </Button>
        </div>
      ) : subtasks.length === 0 ? (
        <p className="rounded-[var(--radius-sm)] border border-dashed border-[var(--border-color)] px-3 py-2.5 text-xs text-[var(--muted-color)]">
          No subtasks yet. Add steps below to break down this task.
        </p>
      ) : (
        <ul className="space-y-1.5">
          {subtasks.map((subtask) => {
            const isBusy = pendingSubtaskId === subtask.id;
            const isEditingRow = editingId === subtask.id;

            return (
              <li
                key={subtask.id}
                className={`flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-sm)] border border-[var(--border-color)] bg-[var(--card-alt-bg)]/50 px-2.5 py-1.5 ${
                  isBusy ? 'opacity-60' : ''
                }`}
              >
                <div className="flex min-w-0 flex-1 items-center gap-2">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void handleToggle(subtask)}
                    aria-pressed={subtask.completed}
                    aria-label={
                      subtask.completed
                        ? `Mark subtask "${subtask.title}" as pending`
                        : `Mark subtask "${subtask.title}" as completed`
                    }
                    className="inline-flex min-h-[44px] min-w-[44px] shrink-0 cursor-pointer items-center justify-center rounded-[var(--radius-sm)] sm:min-h-[32px] sm:min-w-[32px]"
                  >
                    <span
                      className={`flex h-4 w-4 items-center justify-center rounded-[5px] border transition-colors ${
                        subtask.completed
                          ? 'border-[var(--scene-accent)] bg-[var(--scene-accent)] text-white'
                          : 'border-[var(--muted-color)]/60 bg-transparent text-transparent hover:border-[var(--scene-accent)]'
                      }`}
                    >
                      <svg viewBox="0 0 16 16" className="h-3 w-3" fill="none" aria-hidden="true">
                        <path
                          d="M3.5 8.5 6.5 11.5 12.5 4.5"
                          stroke="currentColor"
                          strokeWidth="2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                    </span>
                  </button>

                  {isEditingRow ? (
                    <input
                      type="text"
                      value={editingTitle}
                      maxLength={MAX_SUBTASK_TITLE_LENGTH}
                      onChange={(e) => setEditingTitle(e.target.value)}
                      onKeyDown={(e) => handleEditKeyDown(e, subtask)}
                      aria-label={`Edit title for subtask "${subtask.title}"`}
                      className="min-h-[36px] min-w-0 flex-1 rounded-[var(--radius-sm)] border border-[var(--border-color)] bg-[var(--input-bg)] px-2.5 text-xs text-[var(--text-color)]"
                    />
                  ) : (
                    <span
                      className={`min-w-0 flex-1 break-words text-xs ${
                        subtask.completed
                          ? 'text-[var(--muted-color)] line-through'
                          : 'text-[var(--text-color)]'
                      }`}
                    >
                      {subtask.title}
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-1 pl-[44px] sm:pl-0">
                  {isEditingRow ? (
                    <>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void saveEdit(subtask)}
                        className="inline-flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center rounded-[var(--radius-sm)] px-2 text-xs font-medium text-[var(--text-color)] hover:bg-[var(--card-bg)] sm:min-h-[30px] sm:min-w-[36px]"
                      >
                        Save
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={cancelEdit}
                        className="inline-flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center rounded-[var(--radius-sm)] px-2 text-xs font-medium text-[var(--muted-color)] hover:bg-[var(--card-bg)] sm:min-h-[30px] sm:min-w-[36px]"
                      >
                        Cancel
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => startEdit(subtask)}
                        aria-label={`Edit subtask "${subtask.title}"`}
                        className="inline-flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center rounded-[var(--radius-sm)] px-2 text-xs font-medium text-[var(--muted-color)] hover:bg-[var(--card-bg)] hover:text-[var(--text-color)] sm:min-h-[30px] sm:min-w-[34px]"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleDelete(subtask)}
                        aria-label={`Delete subtask "${subtask.title}"`}
                        className="inline-flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center rounded-[var(--radius-sm)] px-2 text-xs font-medium text-[var(--danger-fg)] hover:bg-[var(--danger-hover-bg)] sm:min-h-[30px] sm:min-w-[40px]"
                      >
                        Delete
                      </button>
                    </>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {mutationError ? (
        <p
          role="alert"
          className="rounded-[var(--radius-sm)] border border-[var(--overdue-border)] bg-[var(--overdue-bg)] px-2.5 py-1.5 text-xs text-[var(--overdue-fg)]"
        >
          {mutationError}
        </p>
      ) : null}

      <div role="group" aria-label="Add subtask" className="flex flex-col gap-2 sm:flex-row">
        <input
          type="text"
          value={newTitle}
          maxLength={MAX_SUBTASK_TITLE_LENGTH}
          disabled={isAdding || atLimit}
          onChange={(e) => setNewTitle(e.target.value)}
          onKeyDown={handleAddKeyDown}
          placeholder={
            atLimit ? `Maximum ${MAX_SUBTASKS_PER_TASK} subtasks reached` : 'Add a subtask...'
          }
          aria-label="New subtask title"
          className="min-h-[44px] min-w-0 w-full flex-1 rounded-[var(--radius-sm)] border border-[var(--border-color)] bg-[var(--input-bg)] px-3 text-xs text-[var(--text-color)] disabled:opacity-60 sm:min-h-[36px]"
        />
        <Button
          type="button"
          variant="secondary"
          size="sm"
          disabled={isAdding || atLimit || newTitle.trim().length === 0}
          onClick={() => void handleAdd()}
          className="min-h-[44px] shrink-0 sm:min-h-[36px]"
        >
          {isAdding ? 'Adding...' : 'Add step'}
        </Button>
      </div>
    </div>
  );
}
