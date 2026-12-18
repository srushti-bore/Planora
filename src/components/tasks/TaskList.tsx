'use client';

import { Button } from '@/components/ui/Button';
import type { TaskDto } from '@/validation/task.schema';
import { TaskItem } from './TaskItem';

export type EmptyVariant =
  'home' | 'today' | 'undated' | 'upcoming' | 'tasks-empty' | 'tasks-filtered' | 'completed';

interface TaskListProps {
  tasks: TaskDto[];
  timeZone: string;
  isLoading: boolean;
  errorMessage: string | null;
  pendingTaskId: string | null;
  selectionMode?: boolean;
  selectedTaskIds?: ReadonlySet<string>;
  emptyVariant: EmptyVariant;
  onRetry: () => void;
  onClearFilters?: () => void;
  onCreateRequest?: () => void;
  onToggleSelectTask?: (task: TaskDto) => void;
  onToggleComplete: (task: TaskDto) => void;
  onSkip?: (task: TaskDto) => void;
  onEdit: (task: TaskDto) => void;
  onDelete: (task: TaskDto) => void;
  onSelectProject?: (projectId: string) => void;
  onSelectTag?: (tagId: string) => void;
  onTasksChanged?: () => Promise<void>;
}

export function TaskList({
  tasks,
  timeZone,
  isLoading,
  errorMessage,
  pendingTaskId,
  selectionMode = false,
  selectedTaskIds,
  emptyVariant,
  onRetry,
  onClearFilters,
  onCreateRequest,
  onToggleSelectTask,
  onToggleComplete,
  onSkip,
  onEdit,
  onDelete,
  onSelectProject,
  onSelectTag,
  onTasksChanged,
}: TaskListProps) {
  if (isLoading) {
    return (
      <div aria-busy="true" role="status" className="space-y-2.5">
        <span className="sr-only">Loading tasks...</span>
        {[0, 1, 2].map((idx) => (
          <div
            key={idx}
            className="flex h-14 animate-pulse items-center justify-between rounded-[var(--radius-md)] border border-[var(--border-color)] bg-[var(--card-alt-bg)] px-4"
          >
            <div className="h-3.5 w-44 rounded bg-[var(--border-color)]" />
            <div className="h-5 w-16 rounded-full bg-[var(--border-color)]" />
          </div>
        ))}
      </div>
    );
  }

  if (errorMessage) {
    return (
      <div
        role="alert"
        className="flex flex-col items-start justify-between gap-3 rounded-[var(--radius-md)] border border-[var(--overdue-border)] bg-[var(--overdue-bg)] p-4 text-sm text-[var(--overdue-fg)] sm:flex-row sm:items-center"
      >
        <p>{errorMessage}</p>
        <Button variant="secondary" size="sm" onClick={onRetry}>
          Retry
        </Button>
      </div>
    );
  }

  if (tasks.length === 0) {
    const emptyCopy =
      emptyVariant === 'tasks-filtered'
        ? {
            title: 'No matching tasks',
            body: 'No tasks match your current search or filter settings.',
            cta: onClearFilters ? (
              <Button variant="secondary" size="sm" onClick={onClearFilters}>
                Clear filters
              </Button>
            ) : null,
          }
        : emptyVariant === 'completed'
          ? {
              title: 'No completed tasks yet',
              body: 'Completed tasks will appear here once you check them off.',
              cta: null,
            }
          : emptyVariant === 'today'
            ? {
                title: 'Nothing due today',
                body: "Tasks with today's due date appear here. Add one or schedule an undated task.",
                cta: onCreateRequest ? (
                  <Button variant="secondary" size="sm" onClick={onCreateRequest}>
                    + Add a task
                  </Button>
                ) : null,
              }
            : emptyVariant === 'undated'
              ? {
                  title: 'No undated tasks',
                  body: 'Tasks created without a due date appear here until you schedule them.',
                  cta: null,
                }
              : emptyVariant === 'upcoming'
                ? {
                    title: 'Nothing scheduled for the next 14 days',
                    body: 'Tasks due from tomorrow through the next 14 days will appear here.',
                    cta: onCreateRequest ? (
                      <Button variant="secondary" size="sm" onClick={onCreateRequest}>
                        + New Task
                      </Button>
                    ) : null,
                  }
                : {
                    title: 'No tasks yet',
                    body: 'Add your first task using Quick Add or the New Task button.',
                    cta: onCreateRequest ? (
                      <Button variant="secondary" size="sm" onClick={onCreateRequest}>
                        + Add a task
                      </Button>
                    ) : null,
                  };

    return (
      <div className="flex flex-col items-center justify-center rounded-[var(--radius-md)] border border-dashed border-[var(--border-color)] px-6 py-10 text-center">
        <p className="text-sm font-medium text-[var(--text-color)]">{emptyCopy.title}</p>
        <p className="mt-1 max-w-sm text-xs text-[var(--muted-color)]">{emptyCopy.body}</p>
        {emptyCopy.cta ? <div className="mt-4">{emptyCopy.cta}</div> : null}
      </div>
    );
  }

  return (
    <ul className="space-y-2.5">
      {tasks.map((task) => (
        <TaskItem
          key={task.id}
          task={task}
          timeZone={timeZone}
          isPendingAction={pendingTaskId === task.id}
          selectionMode={selectionMode}
          isSelected={selectedTaskIds?.has(task.id) ?? false}
          onToggleSelect={onToggleSelectTask}
          onToggleComplete={onToggleComplete}
          onSkip={onSkip}
          onEdit={onEdit}
          onDelete={onDelete}
          onSelectProject={onSelectProject}
          onSelectTag={onSelectTag}
          onTasksChanged={onTasksChanged}
        />
      ))}
    </ul>
  );
}
