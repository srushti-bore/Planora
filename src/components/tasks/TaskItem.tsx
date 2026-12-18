'use client';

import { useId, useState } from 'react';
import { formatTaskDueDateTime, isTaskOverdue } from '@/lib/dates';
import { formatRecurrenceSummary } from '@/lib/recurrence';
import type { TaskDto, TaskPriority } from '@/validation/task.schema';
import { getOrganizationColorStyle } from './organization-colors';
import { SubtaskChecklist } from './SubtaskChecklist';

interface TaskItemProps {
  task: TaskDto;
  timeZone: string;
  isPendingAction?: boolean;
  selectionMode?: boolean;
  isSelected?: boolean;
  onToggleSelect?: (task: TaskDto) => void;
  onToggleComplete: (task: TaskDto) => void;
  onSkip?: (task: TaskDto) => void;
  onEdit: (task: TaskDto) => void;
  onDelete: (task: TaskDto) => void;
  onSelectProject?: (projectId: string) => void;
  onSelectTag?: (tagId: string) => void;
  onTasksChanged?: () => Promise<void>;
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
  selectionMode = false,
  isSelected = false,
  onToggleSelect,
  onToggleComplete,
  onSkip,
  onEdit,
  onDelete,
  onSelectProject,
  onSelectTag,
  onTasksChanged,
}: TaskItemProps) {
  const [expanded, setExpanded] = useState(false);
  const checklistId = useId();
  const overdue = isTaskOverdue(task.dueDate, task.completed);
  const priorityStyle = PRIORITY_STYLES[task.priority];
  const dueLabel = task.dueDate ? formatTaskDueDateTime(task.dueDate, timeZone) : '—';
  const projectStyle = task.project ? getOrganizationColorStyle(task.project.colorKey) : null;
  const { total: subtaskTotal, completed: subtaskCompleted } = task.subtaskSummary;
  const allSubtasksDone = subtaskTotal > 0 && subtaskCompleted === subtaskTotal;
  const recurrenceLabel = task.recurrence ? formatRecurrenceSummary(task.recurrence) : null;
  const canSkip =
    Boolean(onSkip) &&
    !task.completed &&
    task.recurrence?.active === true &&
    task.recurrence.occurrenceStatus === 'ACTIVE';

  return (
    <li
      className={`group flex flex-col gap-2 rounded-[var(--radius-md)] border px-3 py-2.5 transition-colors duration-150 ${
        isSelected
          ? 'border-[var(--scene-accent)] bg-[var(--card-alt-bg)]/70'
          : overdue
            ? 'border-[var(--overdue-border)] bg-[var(--overdue-bg)]/35'
            : 'border-[var(--border-color)] bg-[var(--card-bg)] hover:bg-[var(--card-alt-bg)]/60'
      } ${isPendingAction ? 'opacity-60' : ''}`}
    >
      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between xl:flex-nowrap">
        <div className="flex min-w-0 flex-1 items-start gap-2 sm:min-w-[180px] sm:basis-[180px] sm:items-center">
          {selectionMode ? (
            <button
              type="button"
              role="checkbox"
              aria-checked={isSelected}
              onClick={() => onToggleSelect?.(task)}
              disabled={isPendingAction}
              aria-label={isSelected ? `Deselect "${task.title}"` : `Select "${task.title}"`}
              className="inline-flex min-h-[44px] min-w-[44px] shrink-0 cursor-pointer items-center justify-center rounded-[var(--radius-sm)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--scene-accent)] sm:min-h-[36px] sm:min-w-[36px]"
            >
              <span
                className={`flex h-5 w-5 items-center justify-center rounded-[6px] border-2 transition-colors ${
                  isSelected
                    ? 'border-[var(--scene-accent)] bg-[var(--scene-accent)] text-white'
                    : 'border-[var(--scene-accent)]/70 bg-transparent text-transparent hover:border-[var(--scene-accent)]'
                }`}
              >
                <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="none" aria-hidden="true">
                  <path
                    d="M3.5 8.5 6.5 11.5 12.5 4.5"
                    stroke="currentColor"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </span>
            </button>
          ) : null}

          <button
            type="button"
            onClick={() => onToggleComplete(task)}
            disabled={isPendingAction}
            aria-pressed={task.completed}
            aria-label={
              task.completed
                ? `Mark "${task.title}" as pending`
                : `Mark "${task.title}" as completed`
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
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
              {task.project && projectStyle ? (
                onSelectProject ? (
                  <button
                    type="button"
                    onClick={() => onSelectProject(task.project!.id)}
                    className="inline-flex max-w-full cursor-pointer items-center gap-1.5 rounded-[var(--radius-sm)] border border-[var(--border-color)] bg-[var(--card-alt-bg)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-color)] hover:opacity-85"
                  >
                    <span
                      aria-hidden="true"
                      className="h-2 w-2 shrink-0 rounded-full"
                      style={{ backgroundColor: projectStyle.dot }}
                    />
                    <span className="truncate">{task.project.name}</span>
                  </button>
                ) : (
                  <span className="inline-flex max-w-full items-center gap-1.5 rounded-[var(--radius-sm)] border border-[var(--border-color)] bg-[var(--card-alt-bg)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-color)]">
                    <span
                      aria-hidden="true"
                      className="h-2 w-2 shrink-0 rounded-full"
                      style={{ backgroundColor: projectStyle.dot }}
                    />
                    <span className="truncate">{task.project.name}</span>
                  </span>
                )
              ) : null}
              {task.tags.map((tag) => {
                const tagStyle = getOrganizationColorStyle(tag.colorKey);
                return onSelectTag ? (
                  <button
                    key={tag.id}
                    type="button"
                    onClick={() => onSelectTag(tag.id)}
                    className="inline-flex max-w-full cursor-pointer items-center gap-1 rounded-[var(--radius-pill)] px-2 py-0.5 text-[11px] font-medium hover:opacity-85"
                    style={{ backgroundColor: tagStyle.bg, color: tagStyle.fg }}
                  >
                    <span
                      aria-hidden="true"
                      className="h-1.5 w-1.5 shrink-0 rounded-full"
                      style={{ backgroundColor: tagStyle.dot }}
                    />
                    <span className="truncate">{tag.name}</span>
                  </button>
                ) : (
                  <span
                    key={tag.id}
                    className="inline-flex max-w-full items-center gap-1 rounded-[var(--radius-pill)] px-2 py-0.5 text-[11px] font-medium"
                    style={{ backgroundColor: tagStyle.bg, color: tagStyle.fg }}
                  >
                    <span
                      aria-hidden="true"
                      className="h-1.5 w-1.5 shrink-0 rounded-full"
                      style={{ backgroundColor: tagStyle.dot }}
                    />
                    <span className="truncate">{tag.name}</span>
                  </span>
                );
              })}

              {task.recurrence && recurrenceLabel ? (
                <span
                  className="inline-flex items-center gap-1 rounded-[var(--radius-sm)] border border-[var(--border-color)] bg-[var(--card-alt-bg)]/80 px-2 py-0.5 text-[11px] font-medium text-[var(--muted-color)]"
                  title={
                    task.recurrence.active
                      ? `Repeats ${recurrenceLabel}`
                      : `Recurrence paused (${recurrenceLabel})`
                  }
                >
                  <span aria-hidden="true">↻</span>
                  <span>
                    {task.recurrence.active ? recurrenceLabel : `${recurrenceLabel} (Paused)`}
                  </span>
                </span>
              ) : null}

              {task.recurrence?.occurrenceStatus === 'SKIPPED' ? (
                <span className="inline-flex items-center rounded-[var(--radius-pill)] border border-[var(--border-color)] bg-[var(--card-alt-bg)] px-2 py-0.5 text-[11px] font-medium text-[var(--muted-color)]">
                  Skipped
                </span>
              ) : null}

              <button
                type="button"
                aria-expanded={expanded}
                aria-controls={checklistId}
                onClick={() => setExpanded((prev) => !prev)}
                className={`inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-[var(--radius-sm)] border px-2 py-0.5 text-[11px] font-medium transition-colors sm:min-h-[24px] ${
                  allSubtasksDone
                    ? 'border-[var(--scene-accent)] bg-[var(--card-alt-bg)] text-[var(--text-color)]'
                    : 'border-[var(--border-color)] bg-[var(--card-alt-bg)]/70 text-[var(--muted-color)] hover:text-[var(--text-color)]'
                }`}
              >
                <svg
                  viewBox="0 0 16 16"
                  className="h-3 w-3 shrink-0"
                  fill="none"
                  aria-hidden="true"
                >
                  <path
                    d="M3 4.5h10M3 8h10M3 11.5h6"
                    stroke="currentColor"
                    strokeWidth="1.5"
                    strokeLinecap="round"
                  />
                </svg>
                <span>
                  {subtaskTotal > 0 ? `${subtaskCompleted}/${subtaskTotal} subtasks` : 'Subtasks'}
                </span>
                <svg
                  viewBox="0 0 16 16"
                  className={`h-3 w-3 shrink-0 transition-transform ${expanded ? 'rotate-180' : ''}`}
                  fill="none"
                  aria-hidden="true"
                >
                  <path
                    d="m4 6 4 4 4-4"
                    stroke="currentColor"
                    strokeWidth="1.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </button>
            </div>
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
            {canSkip && onSkip ? (
              <button
                type="button"
                onClick={() => onSkip(task)}
                disabled={isPendingAction}
                aria-label={`Skip "${task.title}"`}
                className="inline-flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center rounded-[var(--radius-sm)] px-1.5 text-xs font-medium text-[var(--muted-color)] hover:bg-[var(--card-alt-bg)] hover:text-[var(--text-color)] sm:min-h-[34px] sm:min-w-[34px]"
              >
                Skip
              </button>
            ) : null}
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
      </div>

      {expanded ? (
        <div
          id={checklistId}
          className="mt-1 border-t border-[var(--border-color)] pt-3 pl-0 sm:pl-11"
        >
          <SubtaskChecklist
            taskId={task.id}
            parentCompleted={task.completed}
            onTasksChanged={onTasksChanged}
          />
        </div>
      ) : null}
    </li>
  );
}
