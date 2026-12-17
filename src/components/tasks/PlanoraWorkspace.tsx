'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import useSWR, { useSWRConfig } from 'swr';
import { AtmosphericScene } from '@/components/ui/AtmosphericScene';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { UndoToast } from '@/components/ui/UndoToast';
import {
  getTimePeriod,
  getTimePeriodMetadata,
  getZonedFilterBounds,
  type TimePeriod,
} from '@/lib/dates';
import type { ProjectDto } from '@/validation/project.schema';
import type { TagDto } from '@/validation/tag.schema';
import type {
  CreateTaskFormInput,
  TaskDto,
  TodayTasksResponseDto,
  TrashedTaskDto,
  UpcomingTasksResponseDto,
  UpdateTaskInput,
} from '@/validation/task.schema';
import { ManageOrganizationDialog } from './ManageOrganizationDialog';
import { getOrganizationColorStyle } from './organization-colors';
import { QuickAddCard } from './QuickAddCard';
import { SettingsView } from './SettingsView';
import {
  DEFAULT_FILTERS,
  hasActiveFilters,
  TaskFilters,
  type TaskFilterState,
} from './TaskFilters';
import { TaskFormDialog } from './TaskFormDialog';
import { TaskList } from './TaskList';
import { TaskStatsCard } from './TaskStatsCard';
import { TrashView } from './TrashView';
import { UpcomingView } from './UpcomingView';
import {
  buildTasksUrl,
  buildUpcomingUrl,
  completeTaskRequest,
  createTaskRequest,
  deleteTaskRequest,
  fetchProjects,
  fetchTags,
  fetchTasks,
  fetchTodayTasks,
  fetchTrash,
  fetchUpcomingTasks,
  permanentDeleteTaskRequest,
  PROJECTS_ALL_URL,
  restoreTaskRequest,
  TAGS_URL,
  TaskClientError,
  TODAY_URL,
  TRASH_URL,
  updateTaskRequest,
} from './task-client';

type NavView = 'home' | 'upcoming' | 'tasks' | 'completed' | 'trash' | 'settings';

interface PlanoraWorkspaceProps {
  initialPeriod: TimePeriod;
  timeZone: string;
  previewPeriod?: TimePeriod;
}

function useDebouncedValue<T>(value: T, delayMs: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value), delayMs);
    return () => window.clearTimeout(timer);
  }, [value, delayMs]);
  return debounced;
}

function NavIcon({ view }: { view: NavView }) {
  if (view === 'home') {
    return (
      <svg viewBox="0 0 20 20" className="h-4 w-4 shrink-0" fill="none" aria-hidden="true">
        <path
          d="M3.5 9.5 10 4l6.5 5.5v6a1 1 0 0 1-1 1h-3.5v-4.5h-4v4.5H4.5a1 1 0 0 1-1-1v-6Z"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
      </svg>
    );
  }
  if (view === 'upcoming') {
    return (
      <svg viewBox="0 0 20 20" className="h-4 w-4 shrink-0" fill="none" aria-hidden="true">
        <rect
          x="3.5"
          y="4.5"
          width="13"
          height="12"
          rx="2.2"
          stroke="currentColor"
          strokeWidth="1.6"
        />
        <path
          d="M6.8 3v3M13.2 3v3M3.5 8.5h13"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
        />
      </svg>
    );
  }
  if (view === 'tasks') {
    return (
      <svg viewBox="0 0 20 20" className="h-4 w-4 shrink-0" fill="none" aria-hidden="true">
        <rect
          x="3.5"
          y="3.5"
          width="13"
          height="13"
          rx="2.5"
          stroke="currentColor"
          strokeWidth="1.6"
        />
        <path d="M7 8h6M7 12h4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      </svg>
    );
  }
  if (view === 'completed') {
    return (
      <svg viewBox="0 0 20 20" className="h-4 w-4 shrink-0" fill="none" aria-hidden="true">
        <circle cx="10" cy="10" r="6.5" stroke="currentColor" strokeWidth="1.6" />
        <path
          d="m7.2 10.2 2 2 3.8-4.2"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }
  if (view === 'trash') {
    return (
      <svg viewBox="0 0 20 20" className="h-4 w-4 shrink-0" fill="none" aria-hidden="true">
        <path
          d="M4.5 6h11M8 6V4.5a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1V6m-6.5 0 .6 9.2a1.2 1.2 0 0 0 1.2 1.1h4.4a1.2 1.2 0 0 0 1.2-1.1L14.5 6"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 20 20" className="h-4 w-4 shrink-0" fill="none" aria-hidden="true">
      <circle cx="10" cy="10" r="2.5" stroke="currentColor" strokeWidth="1.6" />
      <path
        d="M10 3.2v1.6M10 15.2v1.6M3.2 10h1.6M15.2 10h1.6M5.2 5.2l1.1 1.1M13.7 13.7l1.1 1.1M14.8 5.2l-1.1 1.1M6.3 13.7l-1.1 1.1"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
    </svg>
  );
}

const NAV_ITEMS: Array<{ id: NavView; label: string }> = [
  { id: 'home', label: 'Home' },
  { id: 'upcoming', label: 'Upcoming' },
  { id: 'tasks', label: 'Tasks' },
  { id: 'completed', label: 'Completed' },
  { id: 'trash', label: 'Trash' },
  { id: 'settings', label: 'Settings' },
];

export function PlanoraWorkspace({
  initialPeriod,
  timeZone,
  previewPeriod,
}: PlanoraWorkspaceProps) {
  const [livePeriod, setLivePeriod] = useState<TimePeriod>(initialPeriod);
  const activePeriod = previewPeriod ?? livePeriod;
  const periodMeta = getTimePeriodMetadata(activePeriod);

  const [activeView, setActiveView] = useState<NavView>('home');
  const [filters, setFilters] = useState<TaskFilterState>(DEFAULT_FILTERS);
  const [upcomingProjectId, setUpcomingProjectId] = useState('');
  const [upcomingTagId, setUpcomingTagId] = useState('');
  const [upcomingIncludeCompleted, setUpcomingIncludeCompleted] = useState(false);
  const debouncedSearch = useDebouncedValue(filters.search, 250);

  const [formOpen, setFormOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<TaskDto | null>(null);
  const [orgDialogOpen, setOrgDialogOpen] = useState(false);
  const [orgDialogTab, setOrgDialogTab] = useState<'projects' | 'tags'>('projects');
  const [deletingTask, setDeletingTask] = useState<TaskDto | null>(null);
  const [permanentDeletingTask, setPermanentDeletingTask] = useState<TrashedTaskDto | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [pendingTaskId, setPendingTaskId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [undoTask, setUndoTask] = useState<TaskDto | null>(null);
  const [isUndoing, setIsUndoing] = useState(false);

  const quickAddInputRef = useRef<HTMLInputElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const { mutate } = useSWRConfig();

  useEffect(() => {
    if (previewPeriod) {
      return;
    }
    const syncPeriod = () => {
      setLivePeriod(getTimePeriod(new Date(), timeZone));
    };
    syncPeriod();
    const interval = window.setInterval(syncPeriod, 60_000);
    document.addEventListener('visibilitychange', syncPeriod);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', syncPeriod);
    };
  }, [previewPeriod, timeZone]);

  const allTasksUrl = buildTasksUrl({ sortBy: 'createdAt', sortOrder: 'desc' });
  const filteredTasksUrl = useMemo(() => {
    const dateBounds = getZonedFilterBounds(
      filters.dueAfterDate || undefined,
      filters.dueBeforeDate || undefined,
      timeZone,
    );
    return buildTasksUrl({
      status: filters.status,
      priority: filters.priority || undefined,
      projectId:
        filters.projectId === 'unassigned'
          ? 'unassigned'
          : filters.projectId
            ? filters.projectId
            : undefined,
      tagId: filters.tagId || undefined,
      search: debouncedSearch || undefined,
      dueAfter: dateBounds.dueAfter,
      dueBefore: dateBounds.dueBefore,
      sortBy: filters.sortBy,
      sortOrder: filters.sortOrder,
    });
  }, [
    debouncedSearch,
    filters.dueAfterDate,
    filters.dueBeforeDate,
    filters.priority,
    filters.projectId,
    filters.sortBy,
    filters.sortOrder,
    filters.status,
    filters.tagId,
    timeZone,
  ]);

  const upcomingUrl = useMemo(
    () =>
      buildUpcomingUrl({
        includeCompleted: upcomingIncludeCompleted,
        projectId: upcomingProjectId || undefined,
        tagId: upcomingTagId || undefined,
      }),
    [upcomingIncludeCompleted, upcomingProjectId, upcomingTagId],
  );

  const allTasksQuery = useSWR<TaskDto[], TaskClientError>(allTasksUrl, fetchTasks);
  const todayQuery = useSWR<TodayTasksResponseDto, TaskClientError>(
    activeView === 'home' ? TODAY_URL : null,
    fetchTodayTasks,
  );
  const upcomingQuery = useSWR<UpcomingTasksResponseDto, TaskClientError>(
    activeView === 'upcoming' ? upcomingUrl : null,
    fetchUpcomingTasks,
  );
  const projectsQuery = useSWR<ProjectDto[], TaskClientError>(PROJECTS_ALL_URL, fetchProjects);
  const tagsQuery = useSWR<TagDto[], TaskClientError>(TAGS_URL, fetchTags);
  const filteredTasksQuery = useSWR<TaskDto[], TaskClientError>(
    activeView === 'tasks' ? filteredTasksUrl : null,
    fetchTasks,
  );
  const trashQuery = useSWR<TrashedTaskDto[], TaskClientError>(
    activeView === 'trash' ? TRASH_URL : null,
    fetchTrash,
  );

  useEffect(() => {
    if (!undoTask) {
      return;
    }
    const timer = window.setTimeout(() => {
      setUndoTask(null);
    }, 10_000);
    return () => window.clearTimeout(timer);
  }, [undoTask]);

  const allTasks = allTasksQuery.data ?? [];
  const overdueTasks = todayQuery.data?.overdue ?? [];
  const todayTasks = todayQuery.data?.today ?? [];
  const undatedTasks = todayQuery.data?.undated ?? [];
  const projects = projectsQuery.data ?? [];
  const activeProjects = projects.filter((project) => !project.archived);
  const tags = tagsQuery.data ?? [];
  const totalCount = allTasks.length;
  const completedTasks = allTasks.filter((t) => t.completed);
  const pendingTasks = allTasks.filter((t) => !t.completed);
  const unassignedCount = allTasks.filter((t) => t.projectId === null).length;

  const selectedProject =
    filters.projectId && filters.projectId !== 'unassigned'
      ? (projects.find((project) => project.id === filters.projectId) ?? null)
      : null;

  const defaultFormProjectId =
    activeView === 'tasks' && filters.projectId && filters.projectId !== 'unassigned'
      ? filters.projectId
      : undefined;

  const revalidateAll = async () => {
    await mutate(
      (key) =>
        typeof key === 'string' &&
        ((key.startsWith('/api/tasks') && !key.endsWith('/subtasks')) ||
          key.startsWith('/api/trash') ||
          key.startsWith('/api/projects') ||
          key.startsWith('/api/tags')),
    );
  };

  const openProjectFilter = (projectId: string) => {
    setActiveView('tasks');
    setFilters((prev) => ({ ...prev, projectId }));
  };

  const openTagFilter = (tagId: string) => {
    setActiveView('tasks');
    setFilters((prev) => ({ ...prev, tagId }));
  };

  const openOrganizationDialog = (tab: 'projects' | 'tags' = 'projects') => {
    setOrgDialogTab(tab);
    setOrgDialogOpen(true);
  };

  const handleCreate = async (input: CreateTaskFormInput) => {
    setActionError(null);
    await createTaskRequest(input);
    await revalidateAll();
  };

  const handleUpdate = async (id: string, input: UpdateTaskInput) => {
    setActionError(null);
    await updateTaskRequest(id, input);
    await revalidateAll();
  };

  const handleToggleComplete = async (task: TaskDto) => {
    setActionError(null);
    setPendingTaskId(task.id);
    try {
      if (task.completed) {
        await updateTaskRequest(task.id, { completed: false });
      } else {
        await completeTaskRequest(task.id);
      }
      await revalidateAll();
    } catch (err) {
      setActionError(
        err instanceof TaskClientError
          ? err.message
          : 'Could not update task status. Please try again.',
      );
    } finally {
      setPendingTaskId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deletingTask) {
      return;
    }
    setDeleteError(null);
    setIsDeleting(true);
    try {
      const movedTask = deletingTask;
      await deleteTaskRequest(movedTask.id);
      setDeletingTask(null);
      setUndoTask(movedTask);
      await revalidateAll();
    } catch (err) {
      setDeleteError(
        err instanceof TaskClientError
          ? err.message
          : 'Could not move the task to Trash. Please try again.',
      );
    } finally {
      setIsDeleting(false);
    }
  };

  const handleRestoreTask = async (taskId: string) => {
    setActionError(null);
    setPendingTaskId(taskId);
    try {
      await restoreTaskRequest(taskId);
      if (undoTask?.id === taskId) {
        setUndoTask(null);
      }
      await revalidateAll();
    } catch (err) {
      setActionError(
        err instanceof TaskClientError
          ? err.message
          : 'Could not restore the task. Please try again.',
      );
    } finally {
      setPendingTaskId(null);
    }
  };

  const handleUndoToast = async () => {
    if (!undoTask) {
      return;
    }
    setIsUndoing(true);
    try {
      await handleRestoreTask(undoTask.id);
    } finally {
      setIsUndoing(false);
    }
  };

  const handleConfirmPermanentDelete = async () => {
    if (!permanentDeletingTask) {
      return;
    }
    setDeleteError(null);
    setIsDeleting(true);
    try {
      await permanentDeleteTaskRequest(permanentDeletingTask.id);
      setPermanentDeletingTask(null);
      await revalidateAll();
    } catch (err) {
      setDeleteError(
        err instanceof TaskClientError
          ? err.message
          : 'Could not permanently delete the task. Please try again.',
      );
    } finally {
      setIsDeleting(false);
    }
  };

  const handleOpenSearch = () => {
    setActiveView('tasks');
    window.setTimeout(() => {
      searchInputRef.current?.focus();
    }, 50);
  };

  const openCreateDialog = () => {
    setEditingTask(null);
    setFormOpen(true);
  };

  const openEditDialog = (task: TaskDto) => {
    setEditingTask(task);
    setFormOpen(true);
  };

  const activeErrorMessage = (queryError: TaskClientError | undefined) =>
    queryError ? 'Could not load your tasks. Please check your connection and try again.' : null;

  return (
    <div
      data-period={activePeriod}
      className="min-h-screen bg-[var(--page-bg)] text-[var(--text-color)] transition-colors duration-300"
    >
      <div className="mx-auto flex min-h-screen max-w-[1440px] flex-col md:flex-row">
        {/* Desktop & Tablet Sidebar */}
        <aside
          aria-label="Primary navigation"
          className="hidden border-r border-[var(--border-color)] bg-[var(--sidebar-bg)] text-[var(--sidebar-text)] transition-colors duration-300 md:flex md:w-[88px] md:shrink-0 md:flex-col md:items-center md:py-6 lg:w-[228px] lg:items-stretch lg:px-4"
        >
          <div className="mb-8 flex items-center justify-center gap-2.5 px-2 lg:justify-start">
            <span
              aria-hidden="true"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full"
              style={{
                background:
                  'linear-gradient(135deg, var(--celestial) 0%, var(--scene-accent) 100%)',
              }}
            >
              <span className="h-3 w-3 rounded-full bg-white/80" />
            </span>
            <span className="hidden text-lg font-semibold tracking-tight lg:inline">Planora</span>
          </div>

          <nav className="flex w-full flex-col gap-1.5 px-2 lg:px-0">
            {NAV_ITEMS.map((item) => {
              const active = activeView === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveView(item.id)}
                  aria-current={active ? 'page' : undefined}
                  className={`flex min-h-[44px] cursor-pointer flex-col items-center justify-center gap-1 rounded-[var(--radius-md)] px-2 py-2 text-xs font-medium transition-colors lg:flex-row lg:justify-start lg:gap-3 lg:px-3.5 lg:text-sm ${
                    active
                      ? 'bg-[var(--sidebar-active-bg)] text-[var(--sidebar-active-fg)]'
                      : 'text-[var(--sidebar-muted)] hover:bg-[var(--sidebar-active-bg)]/50 hover:text-[var(--sidebar-text)]'
                  }`}
                >
                  <NavIcon view={item.id} />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>

          <div className="mt-6 hidden border-t border-[var(--border-color)] pt-5 lg:block">
            <div className="mb-2 flex items-center justify-between px-1">
              <span className="text-xs font-semibold uppercase tracking-wider text-[var(--sidebar-muted)]">
                Projects
              </span>
              <button
                type="button"
                onClick={() => openOrganizationDialog('projects')}
                className="cursor-pointer rounded-[var(--radius-sm)] px-1.5 py-0.5 text-xs font-medium text-[var(--scene-accent)] hover:bg-[var(--sidebar-active-bg)]/60"
              >
                Manage
              </button>
            </div>

            <div className="flex flex-col gap-1">
              <button
                type="button"
                onClick={() => openProjectFilter('unassigned')}
                className={`flex min-h-[38px] cursor-pointer items-center justify-between gap-2 rounded-[var(--radius-md)] px-3 py-1.5 text-xs font-medium transition-colors ${
                  activeView === 'tasks' && filters.projectId === 'unassigned'
                    ? 'bg-[var(--sidebar-active-bg)] text-[var(--sidebar-active-fg)]'
                    : 'text-[var(--sidebar-muted)] hover:bg-[var(--sidebar-active-bg)]/50 hover:text-[var(--sidebar-text)]'
                }`}
              >
                <span className="truncate">Inbox (No project)</span>
                <span className="text-[11px] opacity-80">{unassignedCount}</span>
              </button>

              {activeProjects.map((project) => {
                const style = getOrganizationColorStyle(project.colorKey);
                const selected = activeView === 'tasks' && filters.projectId === project.id;
                return (
                  <button
                    key={project.id}
                    type="button"
                    onClick={() => openProjectFilter(project.id)}
                    className={`flex min-h-[38px] cursor-pointer items-center justify-between gap-2 rounded-[var(--radius-md)] px-3 py-1.5 text-xs font-medium transition-colors ${
                      selected
                        ? 'bg-[var(--sidebar-active-bg)] text-[var(--sidebar-active-fg)]'
                        : 'text-[var(--sidebar-muted)] hover:bg-[var(--sidebar-active-bg)]/50 hover:text-[var(--sidebar-text)]'
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <span
                        aria-hidden="true"
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: style.dot }}
                      />
                      <span className="truncate">{project.name}</span>
                    </span>
                    <span className="shrink-0 text-[11px] opacity-80">{project.taskCount}</span>
                  </button>
                );
              })}

              <button
                type="button"
                onClick={() => openOrganizationDialog('tags')}
                className="mt-2 flex min-h-[36px] cursor-pointer items-center justify-between rounded-[var(--radius-md)] px-3 py-1 text-xs font-medium text-[var(--sidebar-muted)] hover:bg-[var(--sidebar-active-bg)]/50 hover:text-[var(--sidebar-text)]"
              >
                <span>Tags</span>
                <span className="text-[11px] opacity-80">{tags.length}</span>
              </button>
            </div>
          </div>
        </aside>

        {/* Mobile Top Bar & Compact Nav */}
        <header className="border-b border-[var(--border-color)] bg-[var(--sidebar-bg)] px-4 py-2.5 text-[var(--sidebar-text)] md:hidden">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span
                aria-hidden="true"
                className="flex h-7 w-7 items-center justify-center rounded-full"
                style={{
                  background:
                    'linear-gradient(135deg, var(--celestial) 0%, var(--scene-accent) 100%)',
                }}
              >
                <span className="h-2.5 w-2.5 rounded-full bg-white/80" />
              </span>
              <span className="text-base font-semibold tracking-tight">Planora</span>
            </div>

            <button
              type="button"
              onClick={handleOpenSearch}
              aria-label="Search tasks"
              className="inline-flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center rounded-[var(--radius-md)] border border-[var(--border-color)] bg-[var(--card-bg)] text-[var(--text-color)]"
            >
              <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" aria-hidden="true">
                <circle cx="9" cy="9" r="5.5" stroke="currentColor" strokeWidth="1.7" />
                <path
                  d="m13.2 13.2 3.3 3.3"
                  stroke="currentColor"
                  strokeWidth="1.7"
                  strokeLinecap="round"
                />
              </svg>
            </button>
          </div>

          <nav aria-label="Mobile navigation" className="mt-2 grid grid-cols-3 gap-1.5">
            {NAV_ITEMS.map((item) => {
              const active = activeView === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveView(item.id)}
                  aria-current={active ? 'page' : undefined}
                  className={`flex min-h-[44px] min-w-0 cursor-pointer flex-col items-center justify-center gap-0.5 rounded-[var(--radius-sm)] px-1 py-1 text-[11px] font-medium leading-tight transition-colors ${
                    active
                      ? 'bg-[var(--sidebar-active-bg)] text-[var(--sidebar-active-fg)]'
                      : 'text-[var(--sidebar-muted)]'
                  }`}
                >
                  <NavIcon view={item.id} />
                  <span className="max-w-full truncate">{item.label}</span>
                </button>
              );
            })}
          </nav>
        </header>

        {/* Main Content Canvas */}
        <main className="relative min-w-0 flex-1 overflow-x-clip">
          {/* Atmospheric Hero Region */}
          <div className="relative min-h-[200px] overflow-hidden md:min-h-[245px] lg:min-h-[285px]">
            <AtmosphericScene period={activePeriod} />

            <div className="relative z-10 mx-auto flex h-full max-w-[1280px] flex-col justify-between px-4 pb-10 pt-5 sm:px-6 lg:px-10 lg:pb-12 lg:pt-6">
              <div className="hidden justify-end md:flex">
                <button
                  type="button"
                  onClick={handleOpenSearch}
                  aria-label="Search tasks"
                  className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-[var(--radius-pill)] border border-[var(--border-color)] bg-[var(--card-bg)] px-3.5 text-xs font-medium text-[var(--text-color)] shadow-[var(--shadow-card)] hover:bg-[var(--card-alt-bg)]"
                >
                  <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" aria-hidden="true">
                    <circle cx="9" cy="9" r="5.5" stroke="currentColor" strokeWidth="1.7" />
                    <path
                      d="m13.2 13.2 3.3 3.3"
                      stroke="currentColor"
                      strokeWidth="1.7"
                      strokeLinecap="round"
                    />
                  </svg>
                  <span>Search tasks</span>
                </button>
              </div>

              <div className="max-w-[66%] pt-2 sm:max-w-[58%] md:pt-4">
                <p
                  className="text-xs font-medium tracking-wide sm:text-sm"
                  style={{ color: 'var(--scene-muted)' }}
                >
                  {periodMeta.rangeLabel} | {periodMeta.label}
                </p>
                <h1
                  className="mt-1 flex items-center gap-2 text-xl font-bold tracking-tight sm:text-3xl lg:text-4xl"
                  style={{ color: 'var(--scene-text)' }}
                >
                  <span>{periodMeta.greeting}</span>
                  <span aria-hidden="true">{periodMeta.emoji}</span>
                </h1>
                <p className="mt-1.5 text-xs sm:text-base" style={{ color: 'var(--scene-muted)' }}>
                  {periodMeta.supportingText}
                </p>
              </div>
            </div>
          </div>

          {/* Lower Workspace Region */}
          <div className="relative z-10 mx-auto -mt-6 max-w-[1280px] px-4 pb-12 sm:px-6 lg:-mt-8 lg:px-10">
            {actionError ? (
              <div
                role="alert"
                className="mb-4 flex items-center justify-between gap-3 rounded-[var(--radius-md)] border border-[var(--overdue-border)] bg-[var(--overdue-bg)] px-4 py-3 text-sm text-[var(--overdue-fg)]"
              >
                <span>{actionError}</span>
                <button
                  type="button"
                  onClick={() => setActionError(null)}
                  className="cursor-pointer text-xs font-semibold underline"
                >
                  Dismiss
                </button>
              </div>
            ) : null}

            {activeView === 'home' ? (
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1.6fr)_minmax(280px,1fr)]">
                <div className="order-1 lg:order-2 flex flex-col gap-5">
                  <QuickAddCard
                    timeZone={timeZone}
                    projects={projects}
                    tags={tags}
                    inputRef={quickAddInputRef}
                    onQuickCreate={handleCreate}
                  />
                  <div className="hidden lg:block">
                    <TaskStatsCard
                      total={totalCount}
                      pending={pendingTasks.length}
                      completed={completedTasks.length}
                      isLoading={allTasksQuery.isLoading}
                    />
                  </div>
                </div>

                <div className="order-2 lg:order-1 space-y-5">
                  {overdueTasks.length > 0 ? (
                    <section
                      aria-labelledby="overdue-tasks-heading"
                      className="rounded-[var(--radius-lg)] border border-[var(--overdue-border)] bg-[var(--card-bg)] p-5 shadow-[var(--shadow-card)] sm:p-6"
                    >
                      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5">
                          <h2
                            id="overdue-tasks-heading"
                            className="text-lg font-semibold text-[var(--text-color)]"
                          >
                            Overdue
                          </h2>
                          <span
                            className="inline-flex items-center rounded-[var(--radius-pill)] px-2.5 py-0.5 text-xs font-medium"
                            style={{
                              backgroundColor: 'var(--overdue-bg)',
                              color: 'var(--overdue-fg)',
                            }}
                          >
                            {overdueTasks.length}
                          </span>
                        </div>
                      </div>

                      <TaskList
                        tasks={overdueTasks}
                        timeZone={timeZone}
                        isLoading={false}
                        errorMessage={null}
                        pendingTaskId={pendingTaskId}
                        emptyVariant="today"
                        onRetry={() => void todayQuery.mutate()}
                        onToggleComplete={(task) => void handleToggleComplete(task)}
                        onEdit={openEditDialog}
                        onDelete={(task) => {
                          setDeleteError(null);
                          setDeletingTask(task);
                        }}
                        onSelectProject={openProjectFilter}
                        onSelectTag={openTagFilter}
                        onTasksChanged={revalidateAll}
                      />
                    </section>
                  ) : null}

                  <section
                    aria-labelledby="todays-tasks-heading"
                    className="rounded-[var(--radius-lg)] border border-[var(--border-color)] bg-[var(--card-bg)] p-5 shadow-[var(--shadow-card)] sm:p-6"
                  >
                    <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-baseline gap-2.5">
                        <h2
                          id="todays-tasks-heading"
                          className="text-lg font-semibold text-[var(--text-color)]"
                        >
                          Today&apos;s Tasks
                        </h2>
                        <span className="text-xs font-medium text-[var(--muted-color)]">
                          {todayTasks.length} {todayTasks.length === 1 ? 'task' : 'tasks'}
                        </span>
                      </div>

                      <div className="flex items-center gap-2">
                        <Button variant="ghost" size="sm" onClick={() => setActiveView('tasks')}>
                          View all
                        </Button>
                        <Button variant="secondary" size="sm" onClick={openCreateDialog}>
                          + New Task
                        </Button>
                      </div>
                    </div>

                    <TaskList
                      tasks={todayTasks}
                      timeZone={timeZone}
                      isLoading={todayQuery.isLoading}
                      errorMessage={activeErrorMessage(todayQuery.error)}
                      pendingTaskId={pendingTaskId}
                      emptyVariant="today"
                      onRetry={() => void todayQuery.mutate()}
                      onCreateRequest={() => quickAddInputRef.current?.focus()}
                      onToggleComplete={(task) => void handleToggleComplete(task)}
                      onEdit={openEditDialog}
                      onDelete={(task) => {
                        setDeleteError(null);
                        setDeletingTask(task);
                      }}
                      onSelectProject={openProjectFilter}
                      onSelectTag={openTagFilter}
                      onTasksChanged={revalidateAll}
                    />
                  </section>

                  <section
                    aria-labelledby="undated-tasks-heading"
                    className="rounded-[var(--radius-lg)] border border-[var(--border-color)] bg-[var(--card-bg)] p-5 shadow-[var(--shadow-card)] sm:p-6"
                  >
                    <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-baseline gap-2.5">
                        <h2
                          id="undated-tasks-heading"
                          className="text-lg font-semibold text-[var(--text-color)]"
                        >
                          Undated Tasks
                        </h2>
                        <span className="text-xs font-medium text-[var(--muted-color)]">
                          {undatedTasks.length} {undatedTasks.length === 1 ? 'task' : 'tasks'}
                        </span>
                      </div>
                    </div>

                    <TaskList
                      tasks={undatedTasks}
                      timeZone={timeZone}
                      isLoading={todayQuery.isLoading}
                      errorMessage={activeErrorMessage(todayQuery.error)}
                      pendingTaskId={pendingTaskId}
                      emptyVariant="undated"
                      onRetry={() => void todayQuery.mutate()}
                      onToggleComplete={(task) => void handleToggleComplete(task)}
                      onEdit={openEditDialog}
                      onDelete={(task) => {
                        setDeleteError(null);
                        setDeletingTask(task);
                      }}
                      onSelectProject={openProjectFilter}
                      onSelectTag={openTagFilter}
                      onTasksChanged={revalidateAll}
                    />
                  </section>
                </div>

                <div className="order-3 lg:hidden">
                  <TaskStatsCard
                    total={totalCount}
                    pending={pendingTasks.length}
                    completed={completedTasks.length}
                    isLoading={allTasksQuery.isLoading}
                  />
                </div>
              </div>
            ) : null}

            {activeView === 'upcoming' ? (
              <UpcomingView
                data={upcomingQuery.data}
                timeZone={timeZone}
                projects={projects}
                tags={tags}
                projectId={upcomingProjectId}
                tagId={upcomingTagId}
                includeCompleted={upcomingIncludeCompleted}
                isLoading={upcomingQuery.isLoading}
                errorMessage={activeErrorMessage(upcomingQuery.error)}
                pendingTaskId={pendingTaskId}
                onProjectChange={setUpcomingProjectId}
                onTagChange={setUpcomingTagId}
                onToggleIncludeCompleted={() => setUpcomingIncludeCompleted((prev) => !prev)}
                onResetFilters={() => {
                  setUpcomingProjectId('');
                  setUpcomingTagId('');
                }}
                onRetry={() => void upcomingQuery.mutate()}
                onCreateRequest={openCreateDialog}
                onToggleComplete={(task) => void handleToggleComplete(task)}
                onEdit={openEditDialog}
                onDelete={(task) => {
                  setDeleteError(null);
                  setDeletingTask(task);
                }}
                onSelectProject={openProjectFilter}
                onSelectTag={openTagFilter}
                onTasksChanged={revalidateAll}
              />
            ) : null}

            {activeView === 'tasks' ? (
              <div className="space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-lg)] border border-[var(--border-color)] bg-[var(--card-bg)] px-5 py-4 shadow-[var(--shadow-card)]">
                  <div>
                    <h2 className="text-xl font-semibold text-[var(--text-color)]">
                      {selectedProject
                        ? selectedProject.name
                        : filters.projectId === 'unassigned'
                          ? 'Inbox'
                          : 'All Tasks'}
                    </h2>
                    <p className="text-xs text-[var(--muted-color)]">
                      Filter, search, sort, and organize your tasks by project and tag.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => openOrganizationDialog('projects')}
                    >
                      Projects &amp; Tags
                    </Button>
                    <Button onClick={openCreateDialog}>+ New Task</Button>
                  </div>
                </div>

                <TaskFilters
                  filters={filters}
                  projects={projects}
                  tags={tags}
                  searchInputRef={searchInputRef}
                  onChange={setFilters}
                  onReset={() => setFilters(DEFAULT_FILTERS)}
                />

                <section
                  aria-label="Filtered tasks"
                  className="rounded-[var(--radius-lg)] border border-[var(--border-color)] bg-[var(--card-bg)] p-5 shadow-[var(--shadow-card)]"
                >
                  <TaskList
                    tasks={filteredTasksQuery.data ?? []}
                    timeZone={timeZone}
                    isLoading={filteredTasksQuery.isLoading}
                    errorMessage={activeErrorMessage(filteredTasksQuery.error)}
                    pendingTaskId={pendingTaskId}
                    emptyVariant={hasActiveFilters(filters) ? 'tasks-filtered' : 'tasks-empty'}
                    onRetry={() => void filteredTasksQuery.mutate()}
                    onClearFilters={() => setFilters(DEFAULT_FILTERS)}
                    onCreateRequest={openCreateDialog}
                    onToggleComplete={(task) => void handleToggleComplete(task)}
                    onEdit={openEditDialog}
                    onDelete={(task) => {
                      setDeleteError(null);
                      setDeletingTask(task);
                    }}
                    onSelectProject={openProjectFilter}
                    onSelectTag={openTagFilter}
                    onTasksChanged={revalidateAll}
                  />
                </section>
              </div>
            ) : null}

            {activeView === 'completed' ? (
              <section
                aria-labelledby="completed-heading"
                className="rounded-[var(--radius-lg)] border border-[var(--border-color)] bg-[var(--card-bg)] p-5 shadow-[var(--shadow-card)] sm:p-6"
              >
                <div className="mb-4 flex items-center justify-between gap-2">
                  <div>
                    <h2
                      id="completed-heading"
                      className="text-lg font-semibold text-[var(--text-color)]"
                    >
                      Completed Tasks
                    </h2>
                    <p className="text-xs text-[var(--muted-color)]">
                      {completedTasks.length} completed
                    </p>
                  </div>
                </div>

                <TaskList
                  tasks={completedTasks}
                  timeZone={timeZone}
                  isLoading={allTasksQuery.isLoading}
                  errorMessage={activeErrorMessage(allTasksQuery.error)}
                  pendingTaskId={pendingTaskId}
                  emptyVariant="completed"
                  onRetry={() => void allTasksQuery.mutate()}
                  onToggleComplete={(task) => void handleToggleComplete(task)}
                  onEdit={openEditDialog}
                  onDelete={(task) => {
                    setDeleteError(null);
                    setDeletingTask(task);
                  }}
                  onSelectProject={openProjectFilter}
                  onSelectTag={openTagFilter}
                  onTasksChanged={revalidateAll}
                />
              </section>
            ) : null}

            {activeView === 'trash' ? (
              <TrashView
                tasks={trashQuery.data ?? []}
                timeZone={timeZone}
                isLoading={trashQuery.isLoading}
                errorMessage={
                  trashQuery.error
                    ? 'Could not load Trash. Please check your connection and try again.'
                    : null
                }
                pendingTaskId={pendingTaskId}
                onRetry={() => void trashQuery.mutate()}
                onRestore={(task) => void handleRestoreTask(task.id)}
                onPermanentDelete={(task) => {
                  setDeleteError(null);
                  setPermanentDeletingTask(task);
                }}
              />
            ) : null}

            {activeView === 'settings' ? (
              <SettingsView timeZone={timeZone} activePeriod={activePeriod} />
            ) : null}
          </div>
        </main>
      </div>

      <TaskFormDialog
        open={formOpen}
        task={editingTask}
        timeZone={timeZone}
        projects={projects}
        tags={tags}
        defaultProjectId={defaultFormProjectId}
        onClose={() => {
          setFormOpen(false);
          setEditingTask(null);
        }}
        onCreate={handleCreate}
        onUpdate={handleUpdate}
        onTasksChanged={revalidateAll}
      />

      <ManageOrganizationDialog
        open={orgDialogOpen}
        initialTab={orgDialogTab}
        projects={projects}
        tags={tags}
        isLoadingProjects={projectsQuery.isLoading}
        isLoadingTags={tagsQuery.isLoading}
        projectsError={projectsQuery.error ? 'Could not load projects. Please try again.' : null}
        tagsError={tagsQuery.error ? 'Could not load tags. Please try again.' : null}
        onRetryProjects={() => void projectsQuery.mutate()}
        onRetryTags={() => void tagsQuery.mutate()}
        onClose={() => setOrgDialogOpen(false)}
        onChanged={revalidateAll}
      />

      <ConfirmDialog
        open={deletingTask !== null}
        title="Move task to Trash?"
        description={
          deletingTask
            ? `Move "${deletingTask.title}" to Trash? You can restore it within 30 days.`
            : ''
        }
        confirmLabel="Move to Trash"
        busyLabel="Moving..."
        isBusy={isDeleting}
        errorMessage={deleteError}
        onCancel={() => {
          setDeletingTask(null);
          setDeleteError(null);
        }}
        onConfirm={() => void handleConfirmDelete()}
      />

      <ConfirmDialog
        open={permanentDeletingTask !== null}
        title="Delete permanently?"
        description={
          permanentDeletingTask
            ? `Are you sure you want to permanently delete "${permanentDeletingTask.title}"? This action cannot be undone.`
            : ''
        }
        confirmLabel="Delete forever"
        busyLabel="Deleting..."
        isBusy={isDeleting}
        errorMessage={deleteError}
        onCancel={() => {
          setPermanentDeletingTask(null);
          setDeleteError(null);
        }}
        onConfirm={() => void handleConfirmPermanentDelete()}
      />

      {undoTask ? (
        <UndoToast
          taskTitle={undoTask.title}
          isBusy={isUndoing}
          onUndo={() => void handleUndoToast()}
          onDismiss={() => setUndoTask(null)}
        />
      ) : null}
    </div>
  );
}
