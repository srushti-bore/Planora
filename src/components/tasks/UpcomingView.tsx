'use client';

import type { ReactNode } from 'react';
import { Button } from '@/components/ui/Button';
import type { ProjectDto } from '@/validation/project.schema';
import type { TagDto } from '@/validation/tag.schema';
import type { TaskDto, UpcomingTasksResponseDto } from '@/validation/task.schema';
import { TaskList } from './TaskList';

interface UpcomingViewProps {
  data: UpcomingTasksResponseDto | undefined;
  timeZone: string;
  projects: ProjectDto[];
  tags: TagDto[];
  projectId: string;
  tagId: string;
  includeCompleted: boolean;
  isLoading: boolean;
  errorMessage: string | null;
  pendingTaskId: string | null;
  selectionMode?: boolean;
  selectedTaskIds?: ReadonlySet<string>;
  selectionBar?: ReactNode;
  onToggleSelectionMode?: () => void;
  onToggleSelectTask?: (task: TaskDto) => void;
  onProjectChange: (projectId: string) => void;
  onTagChange: (tagId: string) => void;
  onToggleIncludeCompleted: () => void;
  onResetFilters: () => void;
  onRetry: () => void;
  onCreateRequest: () => void;
  onToggleComplete: (task: TaskDto) => void;
  onSkip?: (task: TaskDto) => void;
  onEdit: (task: TaskDto) => void;
  onDelete: (task: TaskDto) => void;
  onSelectProject: (projectId: string) => void;
  onSelectTag: (tagId: string) => void;
  onTasksChanged: () => Promise<void>;
}

export function UpcomingView({
  data,
  timeZone,
  projects,
  tags,
  projectId,
  tagId,
  includeCompleted,
  isLoading,
  errorMessage,
  pendingTaskId,
  selectionMode = false,
  selectedTaskIds,
  selectionBar,
  onToggleSelectionMode,
  onToggleSelectTask,
  onProjectChange,
  onTagChange,
  onToggleIncludeCompleted,
  onResetFilters,
  onRetry,
  onCreateRequest,
  onToggleComplete,
  onSkip,
  onEdit,
  onDelete,
  onSelectProject,
  onSelectTag,
  onTasksChanged,
}: UpcomingViewProps) {
  const groups = data?.groups ?? [];
  const totalCount = groups.reduce((sum, group) => sum + group.tasks.length, 0);
  const hasFilters = projectId !== '' || tagId !== '';

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-lg)] border border-[var(--border-color)] bg-[var(--card-bg)] px-5 py-4 shadow-[var(--shadow-card)]">
        <div>
          <div className="flex items-baseline gap-2.5">
            <h2 className="text-xl font-semibold text-[var(--text-color)]">Upcoming</h2>
            <span className="text-xs font-medium text-[var(--muted-color)]">
              {totalCount} {totalCount === 1 ? 'task' : 'tasks'}
            </span>
          </div>
          <p className="mt-0.5 text-xs text-[var(--muted-color)]">
            {data
              ? `${data.meta.startDateKey} to ${data.meta.endDateKey} • Next ${data.meta.days} days (${timeZone})`
              : `Next 14 days (${timeZone})`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {totalCount > 0 && onToggleSelectionMode ? (
            <Button variant="ghost" size="sm" onClick={onToggleSelectionMode}>
              {selectionMode ? 'Done' : 'Select'}
            </Button>
          ) : null}
          <button
            type="button"
            aria-pressed={includeCompleted}
            onClick={onToggleIncludeCompleted}
            className={`inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 rounded-[var(--radius-md)] border px-3 text-xs font-medium transition-colors sm:min-h-[36px] ${
              includeCompleted
                ? 'border-[var(--scene-accent)] bg-[var(--scene-accent)] text-white'
                : 'border-[var(--border-color)] bg-[var(--input-bg)] text-[var(--text-color)] hover:bg-[var(--card-alt-bg)]'
            }`}
          >
            Show completed
          </button>
          <Button onClick={onCreateRequest}>+ New Task</Button>
        </div>
      </div>

      <div className="rounded-[var(--radius-lg)] border border-[var(--border-color)] bg-[var(--card-bg)] p-4 shadow-[var(--shadow-card)]">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] lg:items-end">
          <div>
            <label
              htmlFor="upcoming-filter-project"
              className="mb-1 block text-xs font-medium text-[var(--muted-color)]"
            >
              Project
            </label>
            <select
              id="upcoming-filter-project"
              value={projectId}
              onChange={(e) => onProjectChange(e.target.value)}
              className="min-h-[44px] w-full rounded-[var(--radius-md)] border border-[var(--border-color)] bg-[var(--input-bg)] px-3 text-sm text-[var(--text-color)] sm:min-h-[40px]"
            >
              <option value="">All projects</option>
              <option value="unassigned">Inbox (No project)</option>
              {projects.map((project) => (
                <option key={project.id} value={project.id}>
                  {project.archived ? `${project.name} (Archived)` : project.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="upcoming-filter-tag"
              className="mb-1 block text-xs font-medium text-[var(--muted-color)]"
            >
              Tag
            </label>
            <select
              id="upcoming-filter-tag"
              value={tagId}
              onChange={(e) => onTagChange(e.target.value)}
              className="min-h-[44px] w-full rounded-[var(--radius-md)] border border-[var(--border-color)] bg-[var(--input-bg)] px-3 text-sm text-[var(--text-color)] sm:min-h-[40px]"
            >
              <option value="">All tags</option>
              {tags.map((tag) => (
                <option key={tag.id} value={tag.id}>
                  {tag.name}
                </option>
              ))}
            </select>
          </div>

          {hasFilters ? (
            <Button
              variant="ghost"
              size="sm"
              onClick={onResetFilters}
              className="min-h-[44px] sm:min-h-[40px]"
            >
              Clear filters
            </Button>
          ) : null}
        </div>
      </div>

      {selectionBar}

      {isLoading || errorMessage || groups.length === 0 ? (
        <section
          aria-label="Upcoming tasks"
          className="rounded-[var(--radius-lg)] border border-[var(--border-color)] bg-[var(--card-bg)] p-5 shadow-[var(--shadow-card)] sm:p-6"
        >
          <TaskList
            tasks={[]}
            timeZone={timeZone}
            isLoading={isLoading}
            errorMessage={errorMessage}
            pendingTaskId={pendingTaskId}
            emptyVariant={hasFilters ? 'tasks-filtered' : 'upcoming'}
            onRetry={onRetry}
            onClearFilters={onResetFilters}
            onCreateRequest={onCreateRequest}
            onToggleComplete={onToggleComplete}
            onEdit={onEdit}
            onDelete={onDelete}
            onSelectProject={onSelectProject}
            onSelectTag={onSelectTag}
            onTasksChanged={onTasksChanged}
          />
        </section>
      ) : (
        <div className="space-y-4">
          {groups.map((group) => {
            const headingId = `upcoming-day-${group.dateKey}`;
            return (
              <section
                key={group.dateKey}
                aria-labelledby={headingId}
                className="rounded-[var(--radius-lg)] border border-[var(--border-color)] bg-[var(--card-bg)] p-5 shadow-[var(--shadow-card)] sm:p-6"
              >
                <div className="mb-3 flex items-baseline justify-between gap-2">
                  <h3 id={headingId} className="text-base font-semibold text-[var(--text-color)]">
                    {group.label}
                  </h3>
                  <span className="text-xs font-medium text-[var(--muted-color)]">
                    {group.tasks.length} {group.tasks.length === 1 ? 'task' : 'tasks'}
                  </span>
                </div>

                <TaskList
                  tasks={group.tasks}
                  timeZone={timeZone}
                  isLoading={false}
                  errorMessage={null}
                  pendingTaskId={pendingTaskId}
                  selectionMode={selectionMode}
                  selectedTaskIds={selectedTaskIds}
                  emptyVariant="upcoming"
                  onRetry={onRetry}
                  onToggleSelectTask={onToggleSelectTask}
                  onToggleComplete={onToggleComplete}
                  onSkip={onSkip}
                  onEdit={onEdit}
                  onDelete={onDelete}
                  onSelectProject={onSelectProject}
                  onSelectTag={onSelectTag}
                  onTasksChanged={onTasksChanged}
                />
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
