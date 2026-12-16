'use client';

import { formatTaskDueDateTime, isTaskOverdue } from '@/lib/dates';
import type { TaskDto, TaskPriority } from '@/validation/task.schema';

interface TaskItemProps {
  task: TaskDto;
  timeZone: string;
  isPendingAction?: boolean;
  onToggleComplete: (task: TaskDto) => void;
  onEdit: (task: TaskDto) => void;
  onDelete: (task: TaskDto) => void;
}

const PRIORITY_STYLES: Record<TaskPriority, { label: string; bg: string; fg: string }> = {
  HIGH: {
    label: 'High',
    bg: 'var(--priority-high-bg)',
    fg: 'var(--priority-high-fg)',
  },
  MEDIUM: {
    label: 'Medium',
    bg: 'var(--priority-medium-bg)',
    fg: 'var(--priority-medium-fg)',
  },
  LOW: {
    label: 'Low',
    bg: 'var(--priority-low-bg)',
    fg: 'var(--priority-low-fg)',
  },
};

export function TaskItem({
  task,
  timeZone,
  isPendingAction = false,
  onToggleComplete,
  onEdit,
  onDelete,
}: TaskItemProps) {
  const overdue = isTaskOverdue(task.dueDate, task.completed);
  const priorityStyle = PRIORITY_STYLES[task.priority];
  const dueLabel = task.dueDate ? formatTaskDueDateTime(task.dueDate, timeZone) : '—';

  return (
    <li
      className={`group flex flex-col gap-2 rounded-[var(--radius-md)] border px-3 py-2.5 transition-colors duration-150 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between xl:flex-nowrap ${
        overdue
          ? 'border-[var(--overdue-border)] bg-[var(--overdue-bg)]/35'
          : 'border-[var(--border-color)] bg-[var(--card-bg)] hover:bg-[var(--card-alt-bg)]/60'
      } ${isPendingAction ? 'opacity-60' : ''}`}
    >
      <div className="flex min-w-0 flex-1 items-start gap-2.5 sm:min-w-[180px] sm:basis-[180px] sm:items-center">
        <button
          type="button"
          onClick={() => onToggleComplete(task)}
          disabled={isPendingAction}
          aria-pressed={task.completed}
          aria-label={
            task.completed ? `Mark "${task.title}" as pending` : `Mark "${task.title}" as completed`
          }
          className="inline-flex min-h-[44px] min-w-[44px] shrink-0 cursor-pointer items-center justify-center rounded-[var(--radius-sm)] sm:min-h-[36px] sm:min-w-[36px]"
        >
          <span
            className={`flex h-5 w-5 items-center justify-center rounded-[6px] border transition-colors ${
              task.completed
                ? 'border-[var(--scene-accent)] bg-[var(--scene-accent)] text-white'
                : 'border-[var(--muted-color)]/60 bg-transparent text-transparent hover:border-[var(--scene-accent)]'
            }`}
          >
            <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="none" aria-hidden="true">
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

        <div className="min-w-0 flex-1 overflow-hidden">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`min-w-0 break-words text-sm font-medium ${
                task.completed
                  ? 'text-[var(--muted-color)] line-through'
                  : 'text-[var(--text-color)]'
              }`}
            >
              {task.title}
            </span>
            {overdue ? (
              <span
                className="inline-flex items-center rounded-[var(--radius-pill)] px-2 py-0.5 text-xs font-medium"
                style={{ backgroundColor: 'var(--overdue-bg)', color: 'var(--overdue-fg)' }}
              >
                Overdue
              </span>
            ) : null}
          </div>
          {task.description ? (
            <p className="mt-0.5 line-clamp-2 break-words text-xs text-[var(--muted-color)]">
              {task.description}
            </p>
          ) : null}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 pl-[44px] sm:ml-auto sm:shrink-0 sm:justify-end sm:pl-0">
        <div className="flex items-center gap-2.5">
          <span
            className="inline-flex items-center rounded-[var(--radius-pill)] px-2.5 py-0.5 text-xs font-medium"
            style={{ backgroundColor: priorityStyle.bg, color: priorityStyle.fg }}
          >
            {priorityStyle.label}
          </span>
          <span
            className={`min-w-[74px] text-right text-xs ${
              overdue ? 'font-medium text-[var(--overdue-fg)]' : 'text-[var(--muted-color)]'
            }`}
          >
            {dueLabel}
          </span>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => onEdit(task)}
            disabled={isPendingAction}
            aria-label={`Edit "${task.title}"`}
            className="inline-flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center rounded-[var(--radius-sm)] text-xs font-medium text-[var(--muted-color)] hover:bg-[var(--card-alt-bg)] hover:text-[var(--text-color)] sm:min-h-[34px] sm:min-w-[34px]"
          >
            Edit
          </button>
          <button
            type="button"
            onClick={() => onDelete(task)}
            disabled={isPendingAction}
            aria-label={`Delete "${task.title}"`}
            className="inline-flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center rounded-[var(--radius-sm)] text-xs font-medium text-[var(--danger-fg)] hover:bg-[var(--danger-hover-bg)] sm:min-h-[34px] sm:min-w-[44px]"
          >
            Delete
          </button>
        </div>
      </div>
    </li>
  );
}
