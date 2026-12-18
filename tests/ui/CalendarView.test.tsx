import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import {
  CalendarView,
  DEFAULT_CALENDAR_FILTERS,
  type CalendarFilterState,
} from '@/components/tasks/CalendarView';
import { buildCalendarGridBounds, type CalendarViewMode } from '@/lib/dates';
import type { ProjectDto } from '@/validation/project.schema';
import type { TagDto } from '@/validation/tag.schema';
import type { TaskDto } from '@/validation/task.schema';

function makeTask(id: string, title: string, extra: Partial<TaskDto> = {}): TaskDto {
  return {
    id,
    userId: 'local-user',
    title,
    description: null,
    completed: false,
    dueDate: '2026-12-18T03:30:00.000Z', // 09:00 IST on 2026-12-18
    priority: 'MEDIUM',
    projectId: null,
    project: null,
    tags: [],
    subtaskSummary: { total: 0, completed: 0 },
    recurrence: null,
    createdAt: '2026-12-17T06:00:00.000Z',
    updatedAt: '2026-12-17T06:00:00.000Z',
    ...extra,
  };
}

const sampleProjects: ProjectDto[] = [
  {
    id: 'p1',
    userId: 'local-user',
    name: 'Launch',
    colorKey: 'indigo',
    archived: false,
    taskCount: 1,
    createdAt: '2026-12-17T06:00:00.000Z',
    updatedAt: '2026-12-17T06:00:00.000Z',
  },
];

const sampleTags: TagDto[] = [
  {
    id: 't1',
    userId: 'local-user',
    name: 'ops',
    colorKey: 'sky',
    taskCount: 1,
    createdAt: '2026-12-17T06:00:00.000Z',
  },
];

function renderCalendar(
  options: {
    mode?: CalendarViewMode;
    anchorDateKey?: string;
    tasks?: TaskDto[];
    filters?: CalendarFilterState;
    isLoading?: boolean;
    errorMessage?: string | null;
  } = {},
) {
  const mode = options.mode ?? 'month';
  const anchorDateKey = options.anchorDateKey ?? '2026-12-18';
  const bounds = buildCalendarGridBounds(anchorDateKey, mode, 'Asia/Kolkata');

  const onModeChange = vi.fn();
  const onStepPeriod = vi.fn();
  const onJumpToday = vi.fn();
  const onFiltersChange = vi.fn();
  const onResetFilters = vi.fn();
  const onRetry = vi.fn();
  const onCreateRequest = vi.fn();
  const onToggleComplete = vi.fn();
  const onSkip = vi.fn();
  const onEdit = vi.fn();
  const onDelete = vi.fn();

  const utils = render(
    <CalendarView
      bounds={bounds}
      todayDateKey="2026-12-18"
      timeZone="Asia/Kolkata"
      tasks={options.tasks ?? []}
      projects={sampleProjects}
      tags={sampleTags}
      filters={options.filters ?? DEFAULT_CALENDAR_FILTERS}
      isLoading={options.isLoading ?? false}
      errorMessage={options.errorMessage ?? null}
      pendingTaskId={null}
      onModeChange={onModeChange}
      onStepPeriod={onStepPeriod}
      onJumpToday={onJumpToday}
      onFiltersChange={onFiltersChange}
      onResetFilters={onResetFilters}
      onRetry={onRetry}
      onCreateRequest={onCreateRequest}
      onToggleComplete={onToggleComplete}
      onSkip={onSkip}
      onEdit={onEdit}
      onDelete={onDelete}
      onSelectProject={vi.fn()}
      onSelectTag={vi.fn()}
      onTasksChanged={vi.fn().mockResolvedValue(undefined)}
    />,
  );

  return {
    ...utils,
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
  };
}

describe('CalendarView UI component (WP-1B-08, DEC-01, DEC-05)', () => {
  it('renders materialized scheduled tasks across Month, "+N more" day modal, Week, and Agenda without undated items', () => {
    const denseTasks: TaskDto[] = [
      makeTask('1', 'Task One', {
        priority: 'HIGH',
        projectId: 'p1',
        project: { id: 'p1', name: 'Launch', colorKey: 'indigo', archived: false },
        recurrence: {
          ruleId: 'r1',
          occurrenceIndex: 1,
          occurrenceStatus: 'ACTIVE',
          frequency: 'DAILY',
          interval: 1,
          daysOfWeek: null,
          dayOfMonth: null,
          timeOfDay: '09:00',
          timezone: 'Asia/Kolkata',
          endsAt: null,
          maxOccurrences: null,
          active: true,
        },
      }),
      makeTask('2', 'Task Two', { dueDate: '2026-12-18T05:30:00.000Z' }),
      makeTask('3', 'Task Three', { dueDate: '2026-12-18T07:30:00.000Z' }),
      makeTask('4', 'Overflow Task Four', { dueDate: '2026-12-18T09:30:00.000Z' }),
      makeTask('5', 'Should Not Appear Undated', { dueDate: null }),
    ];

    const { rerender, onModeChange, onStepPeriod, onJumpToday, onCreateRequest, onEdit } =
      renderCalendar({ mode: 'month', tasks: denseTasks });

    expect(screen.getByText('December 2026')).toBeInTheDocument();
    expect(screen.getByText('4 scheduled tasks')).toBeInTheDocument();
    expect(screen.queryByText('Should Not Appear Undated')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Recurring')).toBeInTheDocument();

    // "+1 more" opens Day modal showing all 4 scheduled tasks on 2026-12-18
    fireEvent.click(screen.getByRole('button', { name: '+1 more' }));
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText('Fri, Dec 18')).toBeInTheDocument();
    expect(within(dialog).getByText('Overflow Task Four')).toBeInTheDocument();

    // Clicking "+ New Task" inside the Day modal prefills that date's 09:00 IST ISO timestamp
    fireEvent.click(within(dialog).getByRole('button', { name: '+ New Task' }));
    expect(onCreateRequest).toHaveBeenCalledWith('2026-12-18T03:30:00.000Z');

    // Keyboard arrow navigation across grid cells
    const dec18Btn = screen.getByRole('button', { name: /^Fri, Dec 18,/ });
    dec18Btn.focus();
    fireEvent.keyDown(dec18Btn, { key: 'ArrowRight' });
    expect(screen.getByRole('button', { name: /^Sat, Dec 19,/ })).toHaveFocus();

    // Period & mode buttons fire handlers cleanly
    fireEvent.click(screen.getByRole('button', { name: 'Previous month' }));
    expect(onStepPeriod).toHaveBeenCalledWith(-1);
    fireEvent.click(screen.getByRole('button', { name: 'Today' }));
    expect(onJumpToday).toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Week' }));
    expect(onModeChange).toHaveBeenCalledWith('week');

    // Rerender in Week mode and verify full card interactions
    const weekBounds = buildCalendarGridBounds('2026-12-18', 'week', 'Asia/Kolkata');
    rerender(
      <CalendarView
        bounds={weekBounds}
        todayDateKey="2026-12-18"
        timeZone="Asia/Kolkata"
        tasks={denseTasks}
        projects={sampleProjects}
        tags={sampleTags}
        filters={DEFAULT_CALENDAR_FILTERS}
        isLoading={false}
        errorMessage={null}
        pendingTaskId={null}
        onModeChange={onModeChange}
        onStepPeriod={onStepPeriod}
        onJumpToday={onJumpToday}
        onFiltersChange={vi.fn()}
        onResetFilters={vi.fn()}
        onRetry={vi.fn()}
        onCreateRequest={onCreateRequest}
        onToggleComplete={vi.fn()}
        onSkip={vi.fn()}
        onEdit={onEdit}
        onDelete={vi.fn()}
        onSelectProject={vi.fn()}
        onSelectTag={vi.fn()}
        onTasksChanged={vi.fn().mockResolvedValue(undefined)}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /Overflow Task Four/ }));
    expect(onEdit).toHaveBeenCalledWith(expect.objectContaining({ id: '4' }));
    expect(screen.getByText('Task One').className).toContain('text-[var(--overdue-fg)]');

    // Rerender in Mobile Agenda mode
    const agendaBounds = buildCalendarGridBounds('2026-12-18', 'agenda', 'Asia/Kolkata');
    rerender(
      <CalendarView
        bounds={agendaBounds}
        todayDateKey="2026-12-18"
        timeZone="Asia/Kolkata"
        tasks={denseTasks}
        projects={sampleProjects}
        tags={sampleTags}
        filters={DEFAULT_CALENDAR_FILTERS}
        isLoading={false}
        errorMessage={null}
        pendingTaskId={null}
        onModeChange={onModeChange}
        onStepPeriod={onStepPeriod}
        onJumpToday={onJumpToday}
        onFiltersChange={vi.fn()}
        onResetFilters={vi.fn()}
        onRetry={vi.fn()}
        onCreateRequest={onCreateRequest}
        onToggleComplete={vi.fn()}
        onSkip={vi.fn()}
        onEdit={onEdit}
        onDelete={vi.fn()}
        onSelectProject={vi.fn()}
        onSelectTag={vi.fn()}
        onTasksChanged={vi.fn().mockResolvedValue(undefined)}
      />,
    );
    expect(screen.getByRole('heading', { name: 'Fri, Dec 18' })).toBeInTheDocument();
  });

  it('renders loading, error retry, filtered empty state, and filter controls', () => {
    const { rerender, onRetry, onResetFilters, onFiltersChange } = renderCalendar({
      isLoading: true,
    });
    expect(screen.getByRole('status')).toHaveTextContent('Loading calendar tasks...');

    const bounds = buildCalendarGridBounds('2026-12-18', 'agenda', 'Asia/Kolkata');
    rerender(
      <CalendarView
        bounds={bounds}
        todayDateKey="2026-12-18"
        timeZone="Asia/Kolkata"
        tasks={[]}
        projects={sampleProjects}
        tags={sampleTags}
        filters={DEFAULT_CALENDAR_FILTERS}
        isLoading={false}
        errorMessage="Failed to load"
        pendingTaskId={null}
        onModeChange={vi.fn()}
        onStepPeriod={vi.fn()}
        onJumpToday={vi.fn()}
        onFiltersChange={onFiltersChange}
        onResetFilters={onResetFilters}
        onRetry={onRetry}
        onCreateRequest={vi.fn()}
        onToggleComplete={vi.fn()}
        onEdit={vi.fn()}
        onDelete={vi.fn()}
        onSelectProject={vi.fn()}
        onSelectTag={vi.fn()}
        onTasksChanged={vi.fn().mockResolvedValue(undefined)}
      />,
    );

    expect(screen.getByRole('alert')).toHaveTextContent('Failed to load');
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(onRetry).toHaveBeenCalled();

    // Filtered empty state shows Clear filters
    rerender(
      <CalendarView
        bounds={bounds}
        todayDateKey="2026-12-18"
        timeZone="Asia/Kolkata"
        tasks={[]}
        projects={sampleProjects}
        tags={sampleTags}
        filters={{ ...DEFAULT_CALENDAR_FILTERS, projectId: 'p1' }}
        isLoading={false}
        errorMessage={null}
        pendingTaskId={null}
        onModeChange={vi.fn()}
        onStepPeriod={vi.fn()}
        onJumpToday={vi.fn()}
        onFiltersChange={onFiltersChange}
        onResetFilters={onResetFilters}
        onRetry={onRetry}
        onCreateRequest={vi.fn()}
        onToggleComplete={vi.fn()}
        onEdit={vi.fn()}
        onDelete={vi.fn()}
        onSelectProject={vi.fn()}
        onSelectTag={vi.fn()}
        onTasksChanged={vi.fn().mockResolvedValue(undefined)}
      />,
    );

    expect(
      screen.getByText('No scheduled tasks match these calendar filters.'),
    ).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Status'), { target: { value: 'pending' } });
    expect(onFiltersChange).toHaveBeenCalled();
    fireEvent.click(screen.getAllByRole('button', { name: 'Clear filters' })[0]!);
    expect(onResetFilters).toHaveBeenCalled();
  });
});
