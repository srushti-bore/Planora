'use client';

import type { RefObject } from 'react';
import { Button } from '@/components/ui/Button';
import type { ProjectDto } from '@/validation/project.schema';
import type { TagDto } from '@/validation/tag.schema';
import type {
  TaskPriority,
  TaskSortBy,
  TaskSortOrder,
  TaskStatusFilter,
} from '@/validation/task.schema';

export interface TaskFilterState {
  status: TaskStatusFilter;
  priority: TaskPriority | '';
  projectId: string;
  tagId: string;
  search: string;
  dueAfterDate: string;
  dueBeforeDate: string;
  sortBy: TaskSortBy;
  sortOrder: TaskSortOrder;
}

interface TaskFiltersProps {
  filters: TaskFilterState;
  projects: ProjectDto[];
  tags: TagDto[];
  searchInputRef?: RefObject<HTMLInputElement | null>;
  onChange: (next: TaskFilterState) => void;
  onReset: () => void;
}

export const DEFAULT_FILTERS: TaskFilterState = {
  status: 'all',
  priority: '',
  projectId: '',
  tagId: '',
  search: '',
  dueAfterDate: '',
  dueBeforeDate: '',
  sortBy: 'createdAt',
  sortOrder: 'desc',
};

export function hasActiveFilters(filters: TaskFilterState): boolean {
  return (
    filters.status !== 'all' ||
    filters.priority !== '' ||
    filters.projectId !== '' ||
    filters.tagId !== '' ||
    filters.search.trim() !== '' ||
    filters.dueAfterDate !== '' ||
    filters.dueBeforeDate !== '' ||
    filters.sortBy !== 'createdAt' ||
    filters.sortOrder !== 'desc'
  );
}

export function TaskFilters({
  filters,
  projects,
  tags,
  searchInputRef,
  onChange,
  onReset,
}: TaskFiltersProps) {
  const sortValue = `${filters.sortBy}:${filters.sortOrder}`;

  return (
    <div className="space-y-3 rounded-[var(--radius-lg)] border border-[var(--border-color)] bg-[var(--card-bg)] p-4 shadow-[var(--shadow-card)]">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div role="group" aria-label="Filter by status" className="flex flex-wrap gap-1.5">
          {(['all', 'pending', 'completed'] as const).map((statusOption) => {
            const active = filters.status === statusOption;
            return (
              <button
                key={statusOption}
                type="button"
                onClick={() => onChange({ ...filters, status: statusOption })}
                aria-pressed={active}
                className={`min-h-[40px] cursor-pointer rounded-[var(--radius-pill)] px-3.5 py-1.5 text-xs font-medium capitalize transition-colors ${
                  active
                    ? 'bg-[var(--scene-accent)] text-white'
                    : 'border border-[var(--border-color)] bg-[var(--input-bg)] text-[var(--muted-color)] hover:text-[var(--text-color)]'
                }`}
              >
                {statusOption}
              </button>
            );
          })}
        </div>

        <div className="flex flex-1 flex-col gap-2 sm:flex-row sm:items-center lg:max-w-md">
          <label htmlFor="task-search-input" className="sr-only">
            Search tasks
          </label>
          <input
            ref={searchInputRef}
            id="task-search-input"
            type="search"
            value={filters.search}
            onChange={(e) => onChange({ ...filters, search: e.target.value })}
            placeholder="Search title or description..."
            className="min-h-[44px] w-full rounded-[var(--radius-md)] border border-[var(--border-color)] bg-[var(--input-bg)] px-3 text-sm text-[var(--text-color)] placeholder:text-[var(--muted-color)]"
          />
          {hasActiveFilters(filters) ? (
            <Button variant="ghost" size="sm" onClick={onReset} className="shrink-0">
              Clear
            </Button>
          ) : null}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <div>
          <label
            htmlFor="filter-project"
            className="mb-1 block text-xs font-medium text-[var(--muted-color)]"
          >
            Project
          </label>
          <select
            id="filter-project"
            value={filters.projectId}
            onChange={(e) => onChange({ ...filters, projectId: e.target.value })}
            className="min-h-[42px] w-full rounded-[var(--radius-md)] border border-[var(--border-color)] bg-[var(--input-bg)] px-3 text-sm text-[var(--text-color)]"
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
            htmlFor="filter-tag"
            className="mb-1 block text-xs font-medium text-[var(--muted-color)]"
          >
            Tag
          </label>
          <select
            id="filter-tag"
            value={filters.tagId}
            onChange={(e) => onChange({ ...filters, tagId: e.target.value })}
            className="min-h-[42px] w-full rounded-[var(--radius-md)] border border-[var(--border-color)] bg-[var(--input-bg)] px-3 text-sm text-[var(--text-color)]"
          >
            <option value="">All tags</option>
            {tags.map((tag) => (
              <option key={tag.id} value={tag.id}>
                {tag.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label
            htmlFor="filter-priority"
            className="mb-1 block text-xs font-medium text-[var(--muted-color)]"
          >
            Priority
          </label>
          <select
            id="filter-priority"
            value={filters.priority}
            onChange={(e) =>
              onChange({ ...filters, priority: e.target.value as TaskPriority | '' })
            }
            className="min-h-[42px] w-full rounded-[var(--radius-md)] border border-[var(--border-color)] bg-[var(--input-bg)] px-3 text-sm text-[var(--text-color)]"
          >
            <option value="">All priorities</option>
            <option value="HIGH">High</option>
            <option value="MEDIUM">Medium</option>
            <option value="LOW">Low</option>
          </select>
        </div>

        <div>
          <label
            htmlFor="filter-sort"
            className="mb-1 block text-xs font-medium text-[var(--muted-color)]"
          >
            Sort by
          </label>
          <select
            id="filter-sort"
            value={sortValue}
            onChange={(e) => {
              const [sortBy, sortOrder] = e.target.value.split(':') as [TaskSortBy, TaskSortOrder];
              onChange({ ...filters, sortBy, sortOrder });
            }}
            className="min-h-[42px] w-full rounded-[var(--radius-md)] border border-[var(--border-color)] bg-[var(--input-bg)] px-3 text-sm text-[var(--text-color)]"
          >
            <option value="createdAt:desc">Newest first</option>
            <option value="createdAt:asc">Oldest first</option>
            <option value="dueDate:asc">Due date (earliest)</option>
            <option value="dueDate:desc">Due date (latest)</option>
            <option value="priority:desc">Priority (high to low)</option>
            <option value="priority:asc">Priority (low to high)</option>
          </select>
        </div>

        <div>
          <label
            htmlFor="filter-due-after"
            className="mb-1 block text-xs font-medium text-[var(--muted-color)]"
          >
            Due after
          </label>
          <input
            id="filter-due-after"
            type="date"
            value={filters.dueAfterDate}
            onChange={(e) => onChange({ ...filters, dueAfterDate: e.target.value })}
            className="min-h-[42px] w-full rounded-[var(--radius-md)] border border-[var(--border-color)] bg-[var(--input-bg)] px-3 text-sm text-[var(--text-color)]"
          />
        </div>

        <div>
          <label
            htmlFor="filter-due-before"
            className="mb-1 block text-xs font-medium text-[var(--muted-color)]"
          >
            Due before
          </label>
          <input
            id="filter-due-before"
            type="date"
            value={filters.dueBeforeDate}
            onChange={(e) => onChange({ ...filters, dueBeforeDate: e.target.value })}
            className="min-h-[42px] w-full rounded-[var(--radius-md)] border border-[var(--border-color)] bg-[var(--input-bg)] px-3 text-sm text-[var(--text-color)]"
          />
        </div>
      </div>
    </div>
  );
}
