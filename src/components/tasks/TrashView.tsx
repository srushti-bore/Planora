'use client';

import { Button } from '@/components/ui/Button';
import { formatTaskDueDateTime } from '@/lib/dates';
import { formatRecurrenceSummary } from '@/lib/recurrence';
import type { TaskPriority, TrashedTaskDto } from '@/validation/task.schema';
import { getOrganizationColorStyle } from './organization-colors';

interface TrashViewProps {
  tasks: TrashedTaskDto[];
  timeZone: string;
  isLoading: boolean;
  errorMessage: string | null;
  pendingTaskId: string | null;
  onRetry: () => void;
  onRestore: (task: TrashedTaskDto) => void;
  onPermanentDelete: (task: TrashedTaskDto) => void;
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

export function TrashView({
  tasks,
  timeZone,
  isLoading,
  errorMessage,
  pendingTaskId,
  onRetry,
  onRestore,
  onPermanentDelete,
}: TrashViewProps) {
  return (
    <section
      aria-labelledby="trash-heading"
      className="rounded-[var(--radius-lg)] border border-[var(--border-color)] bg-[var(--card-bg)] p-5 shadow-[var(--shadow-card)] sm:p-6"
    >
      <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="flex items-baseline gap-2.5">
            <h2 id="trash-heading" className="text-lg font-semibold text-[var(--text-color)]">
              Trash
            </h2>
            <span className="text-xs font-medium text-[var(--muted-color)]">
              {tasks.length} {tasks.length === 1 ? 'item' : 'items'}
            </span>
          </div>
          <p className="mt-1 text-xs text-[var(--muted-color)]">
            Tasks in Trash are kept for 30 days before automatic permanent removal.
          </p>
        </div>
      </div>

      {isLoading ? (
        <div aria-busy="true" role="status" className="space-y-2.5">
          <span className="sr-only">Loading trashed tasks...</span>
          {[0, 1, 2].map((idx) => (
            <div
              key={idx}
              className="flex h-16 animate-pulse items-center justify-between rounded-[var(--radius-md)] border border-[var(--border-color)] bg-[var(--card-alt-bg)] px-4"
            >
              <div className="h-3.5 w-44 rounded bg-[var(--border-color)]" />
              <div className="h-6 w-24 rounded bg-[var(--border-color)]" />
            </div>
          ))}
        </div>
      ) : errorMessage ? (
        <div
          role="alert"
          className="flex flex-col items-start justify-between gap-3 rounded-[var(--radius-md)] border border-[var(--overdue-border)] bg-[var(--overdue-bg)] p-4 text-sm text-[var(--overdue-fg)] sm:flex-row sm:items-center"
        >
          <p>{errorMessage}</p>
          <Button variant="secondary" size="sm" onClick={onRetry}>
            Retry
          </Button>
        </div>
      ) : tasks.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-[var(--radius-md)] border border-dashed border-[var(--border-color)] px-6 py-10 text-center">
          <p className="text-sm font-medium text-[var(--text-color)]">Trash is empty</p>
          <p className="mt-1 max-w-sm text-xs text-[var(--muted-color)]">
            Moved tasks stay here for 30 days so you can restore them anytime.
          </p>
        </div>
      ) : (
        <ul className="space-y-2.5">
          {tasks.map((task) => {
            const isPending = pendingTaskId === task.id;
            const priorityStyle = PRIORITY_STYLES[task.priority];
            const deletedLabel = formatTaskDueDateTime(task.deletedAt, timeZone);
            const expiringSoon = task.daysRemaining <= 3;

            return (
              <li
                key={task.id}
                className={`flex flex-col gap-3 rounded-[var(--radius-md)] border border-[var(--border-color)] bg-[var(--card-bg)] px-3.5 py-3 transition-colors sm:flex-row sm:items-center sm:justify-between ${
                  isPending ? 'opacity-60' : ''
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="min-w-0 break-words text-sm font-medium text-[var(--text-color)]">
                      {task.title}
                    </span>
                    <span
                      className="inline-flex items-center rounded-[var(--radius-pill)] px-2.5 py-0.5 text-xs font-medium"
                      style={{ backgroundColor: priorityStyle.bg, color: priorityStyle.fg }}
                    >
                      {priorityStyle.label}
                    </span>
                    <span
                      className="inline-flex items-center rounded-[var(--radius-pill)] px-2.5 py-0.5 text-xs font-medium"
                      style={
                        expiringSoon
                          ? { backgroundColor: 'var(--overdue-bg)', color: 'var(--overdue-fg)' }
                          : { backgroundColor: 'var(--card-alt-bg)', color: 'var(--muted-color)' }
                      }
                    >
                      {task.daysRemaining} {task.daysRemaining === 1 ? 'day' : 'days'} left
                    </span>
                  </div>
                  {task.description ? (
                    <p className="mt-1 line-clamp-2 break-words text-xs text-[var(--muted-color)]">
                      {task.description}
                    </p>
                  ) : null}
                  {task.project ||
                  task.tags.length > 0 ||
                  task.subtaskSummary.total > 0 ||
                  task.recurrence ? (
                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                      {task.project ? (
                        <span className="inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] border border-[var(--border-color)] bg-[var(--card-alt-bg)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-color)]">
                          <span
                            aria-hidden="true"
                            className="h-2 w-2 rounded-full"
                            style={{
                              backgroundColor: getOrganizationColorStyle(task.project.colorKey).dot,
                            }}
                          />
                          {task.project.name}
                        </span>
                      ) : null}
                      {task.tags.map((tag) => {
                        const tagStyle = getOrganizationColorStyle(tag.colorKey);
                        return (
                          <span
                            key={tag.id}
                            className="inline-flex items-center gap-1 rounded-[var(--radius-pill)] px-2 py-0.5 text-[11px] font-medium"
                            style={{ backgroundColor: tagStyle.bg, color: tagStyle.fg }}
                          >
                            <span
                              aria-hidden="true"
                              className="h-1.5 w-1.5 rounded-full"
                              style={{ backgroundColor: tagStyle.dot }}
                            />
                            {tag.name}
                          </span>
                        );
                      })}
                      {task.subtaskSummary.total > 0 ? (
                        <span className="inline-flex items-center rounded-[var(--radius-sm)] border border-[var(--border-color)] bg-[var(--card-alt-bg)] px-2 py-0.5 text-[11px] font-medium text-[var(--muted-color)]">
                          {task.subtaskSummary.completed}/{task.subtaskSummary.total} subtasks
                        </span>
                      ) : null}
                      {task.recurrence ? (
                        <span className="inline-flex items-center gap-1 rounded-[var(--radius-sm)] border border-[var(--border-color)] bg-[var(--card-alt-bg)] px-2 py-0.5 text-[11px] font-medium text-[var(--muted-color)]">
                          <span aria-hidden="true">↻</span>
                          <span>
                            {formatRecurrenceSummary(task.recurrence)} •{' '}
                            {task.recurrence.active ? 'Restores standalone' : 'Series paused'}
                          </span>
                        </span>
                      ) : null}
                    </div>
                  ) : null}
                  <p className="mt-1 text-xs text-[var(--muted-color)]">
                    Moved to Trash: {deletedLabel}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 sm:shrink-0">
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={isPending}
                    onClick={() => onRestore(task)}
                    aria-label={`Restore "${task.title}"`}
                    className="min-h-[44px] sm:min-h-[36px]"
                  >
                    Restore
                  </Button>
                  <button
                    type="button"
                    disabled={isPending}
                    onClick={() => onPermanentDelete(task)}
                    aria-label={`Delete "${task.title}" forever`}
                    className="inline-flex min-h-[44px] cursor-pointer items-center justify-center rounded-[var(--radius-md)] px-3 text-xs font-medium text-[var(--danger-fg)] hover:bg-[var(--danger-hover-bg)] disabled:opacity-50 sm:min-h-[36px]"
                  >
                    Delete forever
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
