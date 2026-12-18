'use client';

import { useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { Button } from '@/components/ui/Button';
import { ModalDialog } from '@/components/ui/ModalDialog';
import {
  CALENDAR_WEEKDAY_LABELS,
  formatCalendarDayHeader,
  formatCalendarHeading,
  formatTaskDueTime,
  getCalendarDefaultDueDate,
  getZonedDateKey,
  isTaskOverdue,
  type CalendarGridBounds,
  type CalendarViewMode,
} from '@/lib/dates';
import type { ProjectDto } from '@/validation/project.schema';
import type { TagDto } from '@/validation/tag.schema';
import type { TaskDto, TaskPriority, TaskStatusFilter } from '@/validation/task.schema';
import { getOrganizationColorStyle } from './organization-colors';
import { TaskItem } from './TaskItem';

export interface CalendarFilterState {
  status: TaskStatusFilter;
  priority: TaskPriority | '';
  projectId: string;
  tagId: string;
}

export const DEFAULT_CALENDAR_FILTERS: CalendarFilterState = {
  status: 'all',
  priority: '',
  projectId: '',
  tagId: '',
};

interface CalendarViewProps {
  bounds: CalendarGridBounds;
  todayDateKey: string;
  timeZone: string;
  tasks: TaskDto[];
  projects: ProjectDto[];
  tags: TagDto[];
  filters: CalendarFilterState;
  isLoading: boolean;
  errorMessage: string | null;
  pendingTaskId: string | null;
  onModeChange: (mode: CalendarViewMode) => void;
  onStepPeriod: (delta: -1 | 1) => void;
  onJumpToday: () => void;
  onFiltersChange: (next: CalendarFilterState) => void;
  onResetFilters: () => void;
  onRetry: () => void;
  onCreateRequest: (defaultDueDate?: string) => void;
  onToggleComplete: (task: TaskDto) => void;
  onSkip?: (task: TaskDto) => void;
  onEdit: (task: TaskDto) => void;
  onDelete: (task: TaskDto) => void;
  onSelectProject: (projectId: string) => void;
  onSelectTag: (tagId: string) => void;
  onTasksChanged: () => Promise<void>;
}

const PRIORITY_RANK: Record<TaskPriority, number> = {
  HIGH: 3,
  MEDIUM: 2,
  LOW: 1,
};

function compareCalendarDayTasks(a: TaskDto, b: TaskDto): number {
  if (a.completed !== b.completed) {
    return a.completed ? 1 : -1;
  }
  const timeA = a.dueDate ? Date.parse(a.dueDate) : 0;
  const timeB = b.dueDate ? Date.parse(b.dueDate) : 0;
  if (timeA !== timeB) {
    return timeA - timeB;
  }
  const prioDiff = PRIORITY_RANK[b.priority] - PRIORITY_RANK[a.priority];
  if (prioDiff !== 0) {
    return prioDiff;
  }
  return a.title.localeCompare(b.title);
}

function getPriorityDotColor(priority: TaskPriority): string {
  if (priority === 'HIGH') {
    return 'var(--priority-high-fg)';
  }
  if (priority === 'MEDIUM') {
    return 'var(--priority-medium-fg)';
  }
  return 'var(--priority-low-fg)';
}

function hasActiveCalendarFilters(filters: CalendarFilterState): boolean {
  return (
    filters.status !== 'all' ||
    filters.priority !== '' ||
    filters.projectId !== '' ||
    filters.tagId !== ''
  );
}

function RepeatGlyph() {
  return (
    <svg
      viewBox="0 0 16 16"
      className="h-3 w-3 shrink-0 text-[var(--scene-accent)]"
      fill="none"
      aria-label="Recurring"
    >
      <path
        d="M3.5 6.5A4.5 4.5 0 0 1 11.2 4l1.3 1.3M12.5 9.5A4.5 4.5 0 0 1 4.8 12L3.5 10.7"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M12.5 3.3v2h-2M3.5 12.7v-2h2"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function CalendarMonthPill({
  task,
  timeZone,
  overdue,
  onEdit,
}: {
  task: TaskDto;
  timeZone: string;
  overdue: boolean;
  onEdit: (task: TaskDto) => void;
}) {
  const projStyle = task.project ? getOrganizationColorStyle(task.project.colorKey) : null;
  const timeLabel = task.dueDate ? formatTaskDueTime(task.dueDate, timeZone) : '';

  return (
    <button
      type="button"
      onClick={() => onEdit(task)}
      className={`group flex w-full min-w-0 cursor-pointer items-center gap-1.5 overflow-hidden rounded-[var(--radius-sm)] border px-2 py-1 text-left text-[11px] leading-tight transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--focus-ring)] ${
        overdue
          ? 'border-[var(--overdue-border)] bg-[var(--overdue-bg)] text-[var(--overdue-fg)]'
          : 'border-[var(--border-color)] bg-[var(--card-alt-bg)] text-[var(--text-color)] hover:border-[var(--scene-accent)]'
      } ${task.completed ? 'opacity-65' : ''}`}
      title={`${timeLabel ? `${timeLabel} — ` : ''}${task.title}`}
    >
      <span
        aria-hidden="true"
        className="h-2 w-2 shrink-0 rounded-full"
        style={{ backgroundColor: projStyle ? projStyle.dot : getPriorityDotColor(task.priority) }}
      />
      {timeLabel ? (
        <span
          className={`hidden shrink-0 font-medium lg:inline ${
            overdue ? 'text-[var(--overdue-fg)] opacity-85' : 'text-[var(--muted-color)]'
          }`}
        >
          {timeLabel}
        </span>
      ) : null}
      <span
        className={`min-w-0 flex-1 truncate font-medium ${task.completed ? 'line-through' : ''}`}
      >
        {task.title}
      </span>
      {task.recurrence ? <RepeatGlyph /> : null}
    </button>
  );
}

export function CalendarView({
  bounds,
  todayDateKey,
  timeZone,
  tasks,
  projects,
  tags,
  filters,
  isLoading,
  errorMessage,
  pendingTaskId,
  onModeChange,
  onStepPeriod,
  onJumpToday,
  onFiltersChange,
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
}: CalendarViewProps) {
  const [selectedDayKey, setSelectedDayKey] = useState<string | null>(null);
  const dayButtonRefs = useRef<Map<string, HTMLButtonElement>>(new Map());

  const monthPrefix = `${bounds.monthYear}-${String(bounds.month).padStart(2, '0')}`;
  const heading = formatCalendarHeading(bounds, timeZone);
  const activeFilters = hasActiveCalendarFilters(filters);

  // Enforce materialized scheduled-only eligibility (`dueDate !== null`) per DEC-01 & DEC-05.
  const scheduledTasks = useMemo(() => tasks.filter((task) => task.dueDate !== null), [tasks]);

  const tasksByDateKey = useMemo(() => {
    const grouped = new Map<string, TaskDto[]>();
    for (const task of scheduledTasks) {
      if (!task.dueDate) {
        continue;
      }
      const key = getZonedDateKey(task.dueDate, timeZone);
      const bucket = grouped.get(key);
      if (bucket) {
        bucket.push(task);
      } else {
        grouped.set(key, [task]);
      }
    }
    for (const [, bucket] of grouped) {
      bucket.sort(compareCalendarDayTasks);
    }
    return grouped;
  }, [scheduledTasks, timeZone]);

  const agendaDayKeys = useMemo(
    () =>
      bounds.dayKeys.filter(
        (key) => key.startsWith(monthPrefix) && (tasksByDateKey.get(key)?.length ?? 0) > 0,
      ),
    [bounds.dayKeys, monthPrefix, tasksByDateKey],
  );

  const agendaTaskCount = useMemo(
    () => agendaDayKeys.reduce((sum, key) => sum + (tasksByDateKey.get(key)?.length ?? 0), 0),
    [agendaDayKeys, tasksByDateKey],
  );

  const displayedCount = bounds.mode === 'agenda' ? agendaTaskCount : scheduledTasks.length;

  const selectedDayTasks = selectedDayKey ? (tasksByDateKey.get(selectedDayKey) ?? []) : [];

  const handleMonthKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const offsets: Record<string, number> = {
      ArrowLeft: -1,
      ArrowRight: 1,
      ArrowUp: -7,
      ArrowDown: 7,
    };
    const delta = offsets[event.key];
    if (delta === undefined) {
      return;
    }
    const targetKey = bounds.dayKeys[index + delta];
    if (!targetKey) {
      return;
    }
    const targetButton = dayButtonRefs.current.get(targetKey);
    if (targetButton) {
      event.preventDefault();
      targetButton.focus();
    }
  };

  return (
    <div className="space-y-5">
      {/* Header & Controls Card */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-lg)] border border-[var(--border-color)] bg-[var(--card-bg)] px-5 py-4 shadow-[var(--shadow-card)]">
        <div>
          <div className="flex flex-wrap items-baseline gap-2.5">
            <h2 className="text-xl font-semibold text-[var(--text-color)]">Calendar</h2>
            <span className="text-xs font-medium text-[var(--muted-color)]">
              {displayedCount} {displayedCount === 1 ? 'scheduled task' : 'scheduled tasks'}
            </span>
          </div>
          <p aria-live="polite" className="mt-0.5 text-sm font-medium text-[var(--text-color)]">
            {heading}
            <span className="ml-2 text-xs font-normal text-[var(--muted-color)]">({timeZone})</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1 rounded-[var(--radius-md)] border border-[var(--border-color)] bg-[var(--input-bg)] p-1">
            <button
              type="button"
              onClick={() => onStepPeriod(-1)}
              aria-label={bounds.mode === 'week' ? 'Previous week' : 'Previous month'}
              className="inline-flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center rounded-[var(--radius-sm)] px-2 text-sm font-medium text-[var(--text-color)] transition-colors hover:bg-[var(--card-alt-bg)] sm:min-h-[34px] sm:min-w-[34px]"
            >
              ‹
            </button>
            <button
              type="button"
              onClick={onJumpToday}
              className="inline-flex min-h-[44px] cursor-pointer items-center justify-center rounded-[var(--radius-sm)] px-3 text-xs font-medium text-[var(--text-color)] transition-colors hover:bg-[var(--card-alt-bg)] sm:min-h-[34px]"
            >
              Today
            </button>
            <button
              type="button"
              onClick={() => onStepPeriod(1)}
              aria-label={bounds.mode === 'week' ? 'Next week' : 'Next month'}
              className="inline-flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center rounded-[var(--radius-sm)] px-2 text-sm font-medium text-[var(--text-color)] transition-colors hover:bg-[var(--card-alt-bg)] sm:min-h-[34px] sm:min-w-[34px]"
            >
              ›
            </button>
          </div>

          <div
            role="group"
            aria-label="Calendar view mode"
            className="inline-flex items-center gap-1 rounded-[var(--radius-md)] border border-[var(--border-color)] bg-[var(--input-bg)] p-1"
          >
            {(
              [
                { id: 'month', label: 'Month' },
                { id: 'week', label: 'Week' },
                { id: 'agenda', label: 'Agenda' },
              ] as const
            ).map((option) => {
              const selected = bounds.mode === option.id;
              return (
                <button
                  key={option.id}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => onModeChange(option.id)}
                  className={`inline-flex min-h-[44px] cursor-pointer items-center justify-center rounded-[var(--radius-sm)] px-3 text-xs font-medium transition-colors sm:min-h-[34px] ${
                    selected
                      ? 'bg-[var(--scene-accent)] text-white'
                      : 'text-[var(--text-color)] hover:bg-[var(--card-alt-bg)]'
                  }`}
                >
                  {option.label}
                </button>
              );
            })}
          </div>

          <Button
            onClick={() => onCreateRequest(getCalendarDefaultDueDate(todayDateKey, timeZone))}
          >
            + New Task
          </Button>
        </div>
      </div>

      {/* Filters Card */}
      <div className="rounded-[var(--radius-lg)] border border-[var(--border-color)] bg-[var(--card-bg)] p-4 shadow-[var(--shadow-card)]">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,0.8fr)_minmax(0,0.8fr)_auto] lg:items-end">
          <div>
            <label
              htmlFor="calendar-filter-project"
              className="mb-1 block text-xs font-medium text-[var(--muted-color)]"
            >
              Project
            </label>
            <select
              id="calendar-filter-project"
              value={filters.projectId}
              onChange={(event) => onFiltersChange({ ...filters, projectId: event.target.value })}
              className="min-h-[44px] w-full rounded-[var(--radius-sm)] border border-[var(--border-color)] bg-[var(--input-bg)] px-3 text-sm text-[var(--text-color)] sm:min-h-[36px]"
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
              htmlFor="calendar-filter-tag"
              className="mb-1 block text-xs font-medium text-[var(--muted-color)]"
            >
              Tag
            </label>
            <select
              id="calendar-filter-tag"
              value={filters.tagId}
              onChange={(event) => onFiltersChange({ ...filters, tagId: event.target.value })}
              className="min-h-[44px] w-full rounded-[var(--radius-sm)] border border-[var(--border-color)] bg-[var(--input-bg)] px-3 text-sm text-[var(--text-color)] sm:min-h-[36px]"
            >
              <option value="">All tags</option>
              {tags.map((tag) => (
                <option key={tag.id} value={tag.id}>
                  #{tag.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="calendar-filter-status"
              className="mb-1 block text-xs font-medium text-[var(--muted-color)]"
            >
              Status
            </label>
            <select
              id="calendar-filter-status"
              value={filters.status}
              onChange={(event) =>
                onFiltersChange({ ...filters, status: event.target.value as TaskStatusFilter })
              }
              className="min-h-[44px] w-full rounded-[var(--radius-sm)] border border-[var(--border-color)] bg-[var(--input-bg)] px-3 text-sm text-[var(--text-color)] sm:min-h-[36px]"
            >
              <option value="all">All statuses</option>
              <option value="pending">Pending</option>
              <option value="completed">Completed</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="calendar-filter-priority"
              className="mb-1 block text-xs font-medium text-[var(--muted-color)]"
            >
              Priority
            </label>
            <select
              id="calendar-filter-priority"
              value={filters.priority}
              onChange={(event) =>
                onFiltersChange({ ...filters, priority: event.target.value as TaskPriority | '' })
              }
              className="min-h-[44px] w-full rounded-[var(--radius-sm)] border border-[var(--border-color)] bg-[var(--input-bg)] px-3 text-sm text-[var(--text-color)] sm:min-h-[36px]"
            >
              <option value="">All priorities</option>
              <option value="HIGH">High</option>
              <option value="MEDIUM">Medium</option>
              <option value="LOW">Low</option>
            </select>
          </div>

          {activeFilters ? (
            <Button variant="ghost" size="sm" onClick={onResetFilters}>
              Clear filters
            </Button>
          ) : null}
        </div>
      </div>

      {/* Loading / Error */}
      {isLoading ? (
        <div
          role="status"
          aria-live="polite"
          className="rounded-[var(--radius-lg)] border border-[var(--border-color)] bg-[var(--card-bg)] p-8 text-center text-sm text-[var(--muted-color)] shadow-[var(--shadow-card)]"
        >
          Loading calendar tasks...
        </div>
      ) : null}

      {!isLoading && errorMessage ? (
        <div
          role="alert"
          className="rounded-[var(--radius-lg)] border border-[var(--overdue-border)] bg-[var(--overdue-bg)] p-5 text-sm text-[var(--overdue-fg)]"
        >
          <p className="font-medium">{errorMessage}</p>
          <div className="mt-3">
            <Button variant="secondary" size="sm" onClick={onRetry}>
              Retry
            </Button>
          </div>
        </div>
      ) : null}

      {/* Month View */}
      {!isLoading && !errorMessage && bounds.mode === 'month' ? (
        <div className="overflow-hidden rounded-[var(--radius-lg)] border border-[var(--border-color)] bg-[var(--card-bg)] shadow-[var(--shadow-card)]">
          <div className="grid grid-cols-7 border-b border-[var(--border-color)] bg-[var(--card-alt-bg)]">
            {CALENDAR_WEEKDAY_LABELS.map((label) => (
              <div
                key={label}
                className="px-1.5 py-2 text-center text-[11px] font-semibold uppercase tracking-wide text-[var(--muted-color)]"
              >
                {label}
              </div>
            ))}
          </div>

          <div role="grid" aria-label={`${heading} calendar grid`} className="grid grid-cols-7">
            {bounds.dayKeys.map((dateKey, index) => {
              const dayTasks = tasksByDateKey.get(dateKey) ?? [];
              const inMonth = dateKey.startsWith(monthPrefix);
              const isToday = dateKey === todayDateKey;
              const dayNumber = Number.parseInt(dateKey.slice(8, 10), 10);
              const visiblePills = dayTasks.slice(0, 3);
              const overflowCount = Math.max(0, dayTasks.length - 3);

              return (
                <div
                  key={dateKey}
                  role="gridcell"
                  className={`min-w-0 border-b border-r border-[var(--border-color)] p-1.5 md:min-h-[118px] md:p-2 ${
                    inMonth ? 'bg-[var(--card-bg)]' : 'bg-[var(--card-alt-bg)] opacity-65'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <button
                      ref={(el) => {
                        if (el) {
                          dayButtonRefs.current.set(dateKey, el);
                        } else {
                          dayButtonRefs.current.delete(dateKey);
                        }
                      }}
                      type="button"
                      onKeyDown={(event) => handleMonthKeyDown(event, index)}
                      onClick={() => setSelectedDayKey(dateKey)}
                      aria-current={isToday ? 'date' : undefined}
                      aria-label={`${formatCalendarDayHeader(dateKey, timeZone)}, ${dayTasks.length} ${dayTasks.length === 1 ? 'task' : 'tasks'}`}
                      className={`inline-flex min-h-[44px] w-full cursor-pointer flex-col items-center justify-center rounded-[var(--radius-sm)] text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--focus-ring)] md:min-h-[28px] md:w-7 md:flex-row ${
                        isToday
                          ? 'bg-[var(--scene-accent)] text-white'
                          : 'text-[var(--text-color)] hover:bg-[var(--card-alt-bg)]'
                      }`}
                    >
                      <span>{dayNumber}</span>
                      {dayTasks.length > 0 ? (
                        <span className="mt-0.5 flex items-center gap-0.5 md:hidden">
                          {dayTasks.slice(0, 3).map((t) => (
                            <span
                              key={t.id}
                              aria-hidden="true"
                              className="h-1.5 w-1.5 rounded-full"
                              style={{
                                backgroundColor: isToday
                                  ? '#ffffff'
                                  : getPriorityDotColor(t.priority),
                              }}
                            />
                          ))}
                        </span>
                      ) : null}
                    </button>

                    <button
                      type="button"
                      onClick={() => onCreateRequest(getCalendarDefaultDueDate(dateKey, timeZone))}
                      aria-label={`Add task on ${formatCalendarDayHeader(dateKey, timeZone)}`}
                      className="hidden h-6 w-6 cursor-pointer items-center justify-center rounded-[var(--radius-sm)] text-xs font-medium text-[var(--muted-color)] transition-colors hover:bg-[var(--card-alt-bg)] hover:text-[var(--text-color)] md:inline-flex"
                    >
                      +
                    </button>
                  </div>

                  {/* Desktop / Tablet Pills (<= 3 + "+N more") */}
                  <div className="mt-1.5 hidden space-y-1 md:block">
                    {visiblePills.map((task) => {
                      const overdue = isTaskOverdue(task.dueDate, task.completed);
                      return (
                        <CalendarMonthPill
                          key={task.id}
                          task={task}
                          timeZone={timeZone}
                          overdue={overdue}
                          onEdit={onEdit}
                        />
                      );
                    })}
                    {overflowCount > 0 ? (
                      <button
                        type="button"
                        onClick={() => setSelectedDayKey(dateKey)}
                        className="w-full cursor-pointer rounded-[var(--radius-sm)] px-1.5 py-0.5 text-left text-[11px] font-medium text-[var(--scene-accent)] transition-colors hover:bg-[var(--card-alt-bg)]"
                      >
                        +{overflowCount} more
                      </button>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : null}

      {/* Week View */}
      {!isLoading && !errorMessage && bounds.mode === 'week' ? (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-7">
          {bounds.dayKeys.map((dateKey) => {
            const dayTasks = tasksByDateKey.get(dateKey) ?? [];
            const isToday = dateKey === todayDateKey;

            return (
              <section
                key={dateKey}
                aria-label={formatCalendarDayHeader(dateKey, timeZone)}
                className={`min-w-0 rounded-[var(--radius-lg)] border bg-[var(--card-bg)] p-3 shadow-[var(--shadow-card)] ${
                  isToday ? 'border-[var(--scene-accent)]' : 'border-[var(--border-color)]'
                }`}
              >
                <div className="mb-2.5 flex items-center justify-between gap-2 border-b border-[var(--border-color)] pb-2">
                  <div className="min-w-0">
                    <p
                      aria-current={isToday ? 'date' : undefined}
                      className={`truncate text-xs font-semibold ${
                        isToday ? 'text-[var(--scene-accent)]' : 'text-[var(--text-color)]'
                      }`}
                    >
                      {formatCalendarDayHeader(dateKey, timeZone)}
                    </p>
                    <p className="text-[11px] text-[var(--muted-color)]">
                      {dayTasks.length} {dayTasks.length === 1 ? 'task' : 'tasks'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onCreateRequest(getCalendarDefaultDueDate(dateKey, timeZone))}
                    aria-label={`Add task on ${formatCalendarDayHeader(dateKey, timeZone)}`}
                    className="inline-flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center rounded-[var(--radius-sm)] text-sm font-semibold text-[var(--muted-color)] transition-colors hover:bg-[var(--card-alt-bg)] hover:text-[var(--text-color)] md:min-h-[28px] md:min-w-[28px]"
                  >
                    +
                  </button>
                </div>

                {dayTasks.length === 0 ? (
                  <p className="py-4 text-center text-xs text-[var(--muted-color)]">No tasks</p>
                ) : (
                  <ul className="space-y-2">
                    {dayTasks.map((task) => {
                      const overdue = isTaskOverdue(task.dueDate, task.completed);
                      const timeLabel = task.dueDate
                        ? formatTaskDueTime(task.dueDate, timeZone)
                        : '';
                      const isPendingAction = pendingTaskId === task.id;
                      const projStyle = task.project
                        ? getOrganizationColorStyle(task.project.colorKey)
                        : null;

                      return (
                        <li
                          key={task.id}
                          className={`rounded-[var(--radius-md)] border p-2 text-xs ${
                            overdue
                              ? 'border-[var(--overdue-border)] bg-[var(--overdue-bg)]'
                              : 'border-[var(--border-color)] bg-[var(--card-alt-bg)]'
                          } ${task.completed ? 'opacity-65' : ''}`}
                        >
                          <div className="flex items-start gap-2">
                            <input
                              type="checkbox"
                              checked={task.completed}
                              disabled={isPendingAction}
                              onChange={() => onToggleComplete(task)}
                              aria-label={
                                task.completed
                                  ? `Mark "${task.title}" incomplete`
                                  : `Complete "${task.title}"`
                              }
                              className="mt-0.5 h-4 w-4 shrink-0 cursor-pointer accent-[var(--scene-accent)]"
                            />
                            <button
                              type="button"
                              onClick={() => onEdit(task)}
                              className="min-w-0 flex-1 cursor-pointer text-left focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--focus-ring)]"
                            >
                              <span
                                className={`block break-words font-medium ${
                                  overdue ? 'text-[var(--overdue-fg)]' : 'text-[var(--text-color)]'
                                } ${task.completed ? 'line-through' : ''}`}
                              >
                                {task.title}
                              </span>
                              <span
                                className={`mt-1 flex flex-wrap items-center gap-1.5 text-[11px] ${
                                  overdue
                                    ? 'text-[var(--overdue-fg)] opacity-90'
                                    : 'text-[var(--muted-color)]'
                                }`}
                              >
                                {timeLabel ? <span>{timeLabel}</span> : null}
                                {overdue ? (
                                  <span className="font-semibold text-[var(--overdue-fg)]">
                                    Overdue
                                  </span>
                                ) : null}
                                {task.recurrence ? <RepeatGlyph /> : null}
                                {task.project && projStyle ? (
                                  <span className="inline-flex items-center gap-1">
                                    <span
                                      aria-hidden="true"
                                      className="h-1.5 w-1.5 rounded-full"
                                      style={{ backgroundColor: projStyle.dot }}
                                    />
                                    <span className="truncate">{task.project.name}</span>
                                  </span>
                                ) : null}
                              </span>
                            </button>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>
            );
          })}
        </div>
      ) : null}

      {/* Mobile / Chronological Agenda View */}
      {!isLoading && !errorMessage && bounds.mode === 'agenda' ? (
        agendaDayKeys.length === 0 ? (
          <div className="rounded-[var(--radius-lg)] border border-[var(--border-color)] bg-[var(--card-bg)] p-8 text-center shadow-[var(--shadow-card)]">
            <p className="text-sm font-medium text-[var(--text-color)]">
              {activeFilters
                ? 'No scheduled tasks match these calendar filters.'
                : `No scheduled tasks for ${heading}.`}
            </p>
            <p className="mt-1 text-xs text-[var(--muted-color)]">
              Only tasks with a due date appear on the calendar.
            </p>
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              {activeFilters ? (
                <Button variant="secondary" size="sm" onClick={onResetFilters}>
                  Clear filters
                </Button>
              ) : null}
              <Button
                size="sm"
                onClick={() => onCreateRequest(getCalendarDefaultDueDate(todayDateKey, timeZone))}
              >
                + New Task
              </Button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            {agendaDayKeys.map((dateKey) => {
              const dayTasks = tasksByDateKey.get(dateKey) ?? [];
              const isToday = dateKey === todayDateKey;
              return (
                <section
                  key={dateKey}
                  aria-label={formatCalendarDayHeader(dateKey, timeZone)}
                  className={`rounded-[var(--radius-lg)] border bg-[var(--card-bg)] p-4 shadow-[var(--shadow-card)] ${
                    isToday ? 'border-[var(--scene-accent)]' : 'border-[var(--border-color)]'
                  }`}
                >
                  <div className="mb-3 flex items-center justify-between gap-2 border-b border-[var(--border-color)] pb-2">
                    <div className="flex items-center gap-2">
                      <h3
                        aria-current={isToday ? 'date' : undefined}
                        className="text-sm font-semibold text-[var(--text-color)]"
                      >
                        {formatCalendarDayHeader(dateKey, timeZone)}
                      </h3>
                      {isToday ? (
                        <span className="rounded-full bg-[var(--scene-accent)] px-2 py-0.5 text-[10px] font-semibold text-white">
                          Today
                        </span>
                      ) : null}
                    </div>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => onCreateRequest(getCalendarDefaultDueDate(dateKey, timeZone))}
                    >
                      + Add
                    </Button>
                  </div>

                  <ul className="space-y-2.5">
                    {dayTasks.map((task) => (
                      <TaskItem
                        key={task.id}
                        task={task}
                        timeZone={timeZone}
                        isPendingAction={pendingTaskId === task.id}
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
                </section>
              );
            })}
          </div>
        )
      ) : null}

      {/* Minimal Month/Week empty-state banner when zero tasks match across the entire grid */}
      {!isLoading && !errorMessage && bounds.mode !== 'agenda' && scheduledTasks.length === 0 ? (
        <div className="rounded-[var(--radius-lg)] border border-[var(--border-color)] bg-[var(--card-bg)] px-5 py-4 text-center shadow-[var(--shadow-card)]">
          <p className="text-sm font-medium text-[var(--text-color)]">
            {activeFilters
              ? 'No scheduled tasks match these calendar filters.'
              : `No scheduled tasks for ${heading}.`}
          </p>
          <p className="mt-0.5 text-xs text-[var(--muted-color)]">
            Undated tasks stay in Home → Undated Tasks and All Tasks.
          </p>
          <div className="mt-3 flex flex-wrap justify-center gap-2">
            {activeFilters ? (
              <Button variant="secondary" size="sm" onClick={onResetFilters}>
                Clear filters
              </Button>
            ) : null}
            <Button
              size="sm"
              onClick={() => onCreateRequest(getCalendarDefaultDueDate(todayDateKey, timeZone))}
            >
              + New Task
            </Button>
          </div>
        </div>
      ) : null}

      {/* Day Detail Modal (Mobile Day Tap & Desktop "+N more" Overflow) */}
      <ModalDialog
        open={selectedDayKey !== null}
        title={selectedDayKey ? formatCalendarDayHeader(selectedDayKey, timeZone) : 'Day tasks'}
        titleId="calendar-day-modal-title"
        onClose={() => setSelectedDayKey(null)}
      >
        {selectedDayKey ? (
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs text-[var(--muted-color)]">
                {selectedDayTasks.length}{' '}
                {selectedDayTasks.length === 1 ? 'scheduled task' : 'scheduled tasks'}
              </p>
              <Button
                size="sm"
                onClick={() => {
                  const due = getCalendarDefaultDueDate(selectedDayKey, timeZone);
                  setSelectedDayKey(null);
                  onCreateRequest(due);
                }}
              >
                + New Task
              </Button>
            </div>

            {selectedDayTasks.length === 0 ? (
              <p className="rounded-[var(--radius-md)] border border-[var(--border-color)] bg-[var(--card-alt-bg)] p-6 text-center text-sm text-[var(--muted-color)]">
                No tasks scheduled on this date.
              </p>
            ) : (
              <ul className="space-y-2.5">
                {selectedDayTasks.map((task) => (
                  <TaskItem
                    key={task.id}
                    task={task}
                    timeZone={timeZone}
                    isPendingAction={pendingTaskId === task.id}
                    onToggleComplete={onToggleComplete}
                    onSkip={onSkip}
                    onEdit={(target) => {
                      setSelectedDayKey(null);
                      onEdit(target);
                    }}
                    onDelete={(target) => {
                      setSelectedDayKey(null);
                      onDelete(target);
                    }}
                    onSelectProject={(projId) => {
                      setSelectedDayKey(null);
                      onSelectProject(projId);
                    }}
                    onSelectTag={(tId) => {
                      setSelectedDayKey(null);
                      onSelectTag(tId);
                    }}
                    onTasksChanged={onTasksChanged}
                  />
                ))}
              </ul>
            )}
          </div>
        ) : null}
      </ModalDialog>
    </div>
  );
}
