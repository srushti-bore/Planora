'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import useSWR, { useSWRConfig } from 'swr';
import { ChatPanel } from '@/components/chat/ChatPanel';
import { AtmosphericScene } from '@/components/ui/AtmosphericScene';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { UndoToast } from '@/components/ui/UndoToast';
import {
  buildCalendarGridBounds,
  getTimePeriod,
  getTimePeriodMetadata,
  getZonedDateKey,
  getZonedFilterBounds,
  stepCalendarAnchor,
  type CalendarViewMode,
  type TimePeriod,
} from '@/lib/dates';
import type { AuthUserDto } from '@/validation/auth.schema';
import type { ProjectDto } from '@/validation/project.schema';
import type { RecurrenceScope } from '@/validation/recurrence.schema';
import type { TagDto } from '@/validation/tag.schema';
import {
  MAX_BULK_BATCH,
  type CreateTaskFormInput,
  type TaskDto,
  type TodayTasksResponseDto,
  type TrashedTaskDto,
  type UpcomingTasksResponseDto,
  type UpdateTaskInput,
} from '@/validation/task.schema';
import { BulkActionBar } from './BulkActionBar';
import { CalendarView, DEFAULT_CALENDAR_FILTERS, type CalendarFilterState } from './CalendarView';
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
  buildCalendarTasksUrl,
  buildTasksUrl,
  buildUpcomingUrl,
  bulkCompleteTasksRequest,
  bulkRestoreTasksRequest,
  bulkTrashTasksRequest,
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
  skipTaskRequest,
  TAGS_URL,
  TaskClientError,
  TODAY_URL,
  TRASH_URL,
  updateTaskRequest,
} from './task-client';

type NavView = 'home' | 'upcoming' | 'calendar' | 'tasks' | 'completed' | 'trash' | 'settings';
type UndoState =
  | { kind: 'single'; task: TaskDto }
  | {
      kind: 'bulk';
      taskIds: string[];
      count: number;
      recurrenceScope: RecurrenceScope;
      stoppedRuleIds: string[];
      spawnedOccurrenceIds: string[];
    };

interface PlanoraWorkspaceProps {
  initialPeriod: TimePeriod;
  timeZone: string;
  previewPeriod?: TimePeriod;
  currentUser?: AuthUserDto;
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
  if (view === 'calendar') {
    return (
      <svg viewBox="0 0 20 20" className="h-4 w-4 shrink-0" fill="none" aria-hidden="true">
        <rect
          x="3.2"
          y="4.2"
          width="13.6"
          height="12.6"
          rx="2.2"
          stroke="currentColor"
          strokeWidth="1.6"
        />
        <path
          d="M6.5 2.8v2.6M13.5 2.8v2.6M3.2 8.2h13.6M7 11.4h.01M10 11.4h.01M13 11.4h.01M7 14h.01M10 14h.01"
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
  { id: 'calendar', label: 'Calendar' },
  { id: 'tasks', label: 'Tasks' },
  { id: 'completed', label: 'Completed' },
  { id: 'trash', label: 'Trash' },
  { id: 'settings', label: 'Settings' },
];

export function PlanoraWorkspace({
  initialPeriod,
  timeZone,
  previewPeriod,
  currentUser,
}: PlanoraWorkspaceProps) {
  const [livePeriod, setLivePeriod] = useState<TimePeriod>(initialPeriod);
  const activePeriod = previewPeriod ?? livePeriod;
  const periodMeta = getTimePeriodMetadata(activePeriod);

  const [activeView, setActiveView] = useState<NavView>('home');
  const [mobileTab, setMobileTab] = useState<'tasks' | 'chat'>('tasks');
  const [filters, setFilters] = useState<TaskFilterState>(DEFAULT_FILTERS);
  const [upcomingProjectId, setUpcomingProjectId] = useState('');
  const [upcomingTagId, setUpcomingTagId] = useState('');
  const [upcomingIncludeCompleted, setUpcomingIncludeCompleted] = useState(false);
  const [calendarMode, setCalendarMode] = useState<CalendarViewMode>('month');
  const [calendarAnchorDateKey, setCalendarAnchorDateKey] = useState<string>(() =>
    getZonedDateKey(new Date(), timeZone),
  );
  const [calendarFilters, setCalendarFilters] =
    useState<CalendarFilterState>(DEFAULT_CALENDAR_FILTERS);
  const hasChosenCalendarModeRef = useRef(false);
  const debouncedSearch = useDebouncedValue(filters.search, 250);

  const [formOpen, setFormOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<TaskDto | null>(null);
  const [defaultFormDueDate, setDefaultFormDueDate] = useState<string | null>(null);
  const [orgDialogOpen, setOrgDialogOpen] = useState(false);
  const [orgDialogTab, setOrgDialogTab] = useState<'projects' | 'tags'>('projects');
  const [deletingTask, setDeletingTask] = useState<TaskDto | null>(null);
  const [permanentDeletingTask, setPermanentDeletingTask] = useState<TrashedTaskDto | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [pendingTaskId, setPendingTaskId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [undoState, setUndoState] = useState<UndoState | null>(null);
  const [isUndoing, setIsUndoing] = useState(false);

  const [selectionMode, setSelectionMode] = useState(false);
  const [rawSelectedIds, setRawSelectedIds] = useState<string[]>([]);
  const [bulkSelectionNotice, setBulkSelectionNotice] = useState<string | null>(null);
  const [bulkError, setBulkError] = useState<string | null>(null);
  const [bulkActionBusy, setBulkActionBusy] = useState<'complete' | 'trash' | null>(null);
  const [bulkTrashConfirmOpen, setBulkTrashConfirmOpen] = useState(false);
  const [singleDeleteScope, setSingleDeleteScope] = useState<RecurrenceScope>('occurrence');
  const [bulkTrashScope, setBulkTrashScope] = useState<RecurrenceScope>('occurrence');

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

  const pruneSelectionIds = (validIds: ReadonlySet<string>) => {
    setRawSelectedIds((prev) => {
      const next = prev.filter((id) => validIds.has(id));
      return next.length === prev.length ? prev : next;
    });
  };

  const allTasksQuery = useSWR<TaskDto[], TaskClientError>(allTasksUrl, fetchTasks, {
    onSuccess: (data) => {
      if (activeView === 'completed') {
        pruneSelectionIds(new Set(data.filter((t) => t.completed).map((t) => t.id)));
      }
    },
  });
  const todayQuery = useSWR<TodayTasksResponseDto, TaskClientError>(
    activeView === 'home' ? TODAY_URL : null,
    fetchTodayTasks,
    {
      onSuccess: (data) => {
        if (activeView === 'home') {
          pruneSelectionIds(
            new Set([...data.overdue, ...data.today, ...data.undated].map((t) => t.id)),
          );
        }
      },
    },
  );
  const upcomingQuery = useSWR<UpcomingTasksResponseDto, TaskClientError>(
    activeView === 'upcoming' ? upcomingUrl : null,
    fetchUpcomingTasks,
    {
      onSuccess: (data) => {
        if (activeView === 'upcoming') {
          pruneSelectionIds(new Set(data.groups.flatMap((group) => group.tasks.map((t) => t.id))));
        }
      },
    },
  );
  const projectsQuery = useSWR<ProjectDto[], TaskClientError>(PROJECTS_ALL_URL, fetchProjects);
  const tagsQuery = useSWR<TagDto[], TaskClientError>(TAGS_URL, fetchTags);
  const filteredTasksQuery = useSWR<TaskDto[], TaskClientError>(
    activeView === 'tasks' ? filteredTasksUrl : null,
    fetchTasks,
    {
      onSuccess: (data) => {
        if (activeView === 'tasks') {
          pruneSelectionIds(new Set(data.map((t) => t.id)));
        }
      },
    },
  );
  const trashQuery = useSWR<TrashedTaskDto[], TaskClientError>(
    activeView === 'trash' ? TRASH_URL : null,
    fetchTrash,
  );

  const todayDateKey = todayQuery.data?.meta.todayDateKey ?? getZonedDateKey(new Date(), timeZone);
  const calendarBounds = useMemo(
    () => buildCalendarGridBounds(calendarAnchorDateKey, calendarMode, timeZone),
    [calendarAnchorDateKey, calendarMode, timeZone],
  );
  const calendarUrl = useMemo(
    () =>
      buildCalendarTasksUrl({
        dueAfter: calendarBounds.dueAfter,
        dueBefore: calendarBounds.dueBefore,
        projectId: calendarFilters.projectId || undefined,
        tagId: calendarFilters.tagId || undefined,
        status: calendarFilters.status,
        priority: calendarFilters.priority || undefined,
      }),
    [
      calendarBounds.dueAfter,
      calendarBounds.dueBefore,
      calendarFilters.priority,
      calendarFilters.projectId,
      calendarFilters.status,
      calendarFilters.tagId,
    ],
  );
  const calendarTasksQuery = useSWR<TaskDto[], TaskClientError>(
    activeView === 'calendar' ? calendarUrl : null,
    fetchTasks,
  );

  useEffect(() => {
    if (!undoState) {
      return;
    }
    const timer = window.setTimeout(() => {
      setUndoState(null);
    }, 10_000);
    return () => window.clearTimeout(timer);
  }, [undoState]);

  const allTasks = useMemo(() => allTasksQuery.data ?? [], [allTasksQuery.data]);
  const overdueTasks = useMemo(() => todayQuery.data?.overdue ?? [], [todayQuery.data?.overdue]);
  const todayTasks = useMemo(() => todayQuery.data?.today ?? [], [todayQuery.data?.today]);
  const undatedTasks = useMemo(() => todayQuery.data?.undated ?? [], [todayQuery.data?.undated]);
  const projects = projectsQuery.data ?? [];
  const activeProjects = projects.filter((project) => !project.archived);
  const tags = tagsQuery.data ?? [];
  const totalCount = allTasks.length;
  const completedTasks = useMemo(() => allTasks.filter((t) => t.completed), [allTasks]);
  const pendingTasks = useMemo(() => allTasks.filter((t) => !t.completed), [allTasks]);
  const unassignedCount = allTasks.filter((t) => t.projectId === null).length;

  const visibleTasks = useMemo(() => {
    if (activeView === 'home') {
      return [...overdueTasks, ...todayTasks, ...undatedTasks];
    }
    if (activeView === 'upcoming') {
      return (upcomingQuery.data?.groups ?? []).flatMap((group) => group.tasks);
    }
    if (activeView === 'tasks') {
      return filteredTasksQuery.data ?? [];
    }
    if (activeView === 'completed') {
      return completedTasks;
    }
    return [] as TaskDto[];
  }, [
    activeView,
    completedTasks,
    filteredTasksQuery.data,
    overdueTasks,
    todayTasks,
    undatedTasks,
    upcomingQuery.data?.groups,
  ]);

  const visibleTaskMap = useMemo(() => {
    const map = new Map<string, TaskDto>();
    for (const task of visibleTasks) {
      map.set(task.id, task);
    }
    return map;
  }, [visibleTasks]);

  const selectedIds = useMemo(
    () => rawSelectedIds.filter((id) => visibleTaskMap.has(id)),
    [rawSelectedIds, visibleTaskMap],
  );
  const selectedTaskIdsSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const selectedTasks = useMemo(
    () =>
      selectedIds
        .map((id) => visibleTaskMap.get(id))
        .filter((task): task is TaskDto => task !== undefined),
    [selectedIds, visibleTaskMap],
  );
  const pendingSelectedCount = useMemo(
    () => selectedTasks.filter((task) => !task.completed).length,
    [selectedTasks],
  );

  useEffect(() => {
    if (
      !selectionMode ||
      formOpen ||
      orgDialogOpen ||
      deletingTask !== null ||
      permanentDeletingTask !== null ||
      bulkTrashConfirmOpen
    ) {
      return;
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setSelectionMode(false);
        setRawSelectedIds([]);
        setBulkSelectionNotice(null);
        setBulkError(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    bulkTrashConfirmOpen,
    deletingTask,
    formOpen,
    orgDialogOpen,
    permanentDeletingTask,
    selectionMode,
  ]);

  const selectedProject =
    filters.projectId && filters.projectId !== 'unassigned'
      ? (projects.find((project) => project.id === filters.projectId) ?? null)
      : null;

  const defaultFormProjectId =
    activeView === 'tasks' && filters.projectId && filters.projectId !== 'unassigned'
      ? filters.projectId
      : undefined;

  const revalidateAll = useCallback(async () => {
    await mutate(
      (key) =>
        typeof key === 'string' &&
        ((key.startsWith('/api/tasks') && !key.endsWith('/subtasks')) ||
          key.startsWith('/api/trash') ||
          key.startsWith('/api/projects') ||
          key.startsWith('/api/tags')),
    );
  }, [mutate]);

  const clearSelectionState = () => {
    setSelectionMode(false);
    setRawSelectedIds([]);
    setBulkSelectionNotice(null);
    setBulkError(null);
    setBulkTrashConfirmOpen(false);
  };

  const navigateToView = (view: NavView) => {
    clearSelectionState();
    setMobileTab('tasks');
    if (
      view === 'calendar' &&
      !hasChosenCalendarModeRef.current &&
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(max-width: 767px)').matches
    ) {
      setCalendarMode('agenda');
    }
    setActiveView(view);
  };

  const openProjectFilter = (projectId: string) => {
    clearSelectionState();
    setMobileTab('tasks');
    setActiveView('tasks');
    setFilters((prev) => ({ ...prev, projectId }));
  };

  const openTagFilter = (tagId: string) => {
    clearSelectionState();
    setMobileTab('tasks');
    setActiveView('tasks');
    setFilters((prev) => ({ ...prev, tagId }));
  };

  const toggleSelectionMode = () => {
    if (selectionMode) {
      clearSelectionState();
    } else {
      setSelectionMode(true);
      setRawSelectedIds([]);
      setBulkSelectionNotice(null);
      setBulkError(null);
    }
  };

  const handleToggleSelectTask = (task: TaskDto) => {
    setBulkError(null);
    setRawSelectedIds((prev) => {
      const current = prev.filter((id) => visibleTaskMap.has(id));
      if (current.includes(task.id)) {
        setBulkSelectionNotice(null);
        return current.filter((id) => id !== task.id);
      }
      if (current.length >= MAX_BULK_BATCH) {
        setBulkSelectionNotice(`Maximum ${MAX_BULK_BATCH} tasks can be selected at once.`);
        return current;
      }
      setBulkSelectionNotice(null);
      return [...current, task.id];
    });
  };

  const handleSelectAllVisible = () => {
    setBulkError(null);
    const uniqueVisibleIds = Array.from(visibleTaskMap.keys());
    if (uniqueVisibleIds.length > MAX_BULK_BATCH) {
      setRawSelectedIds(uniqueVisibleIds.slice(0, MAX_BULK_BATCH));
      setBulkSelectionNotice(
        `Maximum ${MAX_BULK_BATCH} tasks can be selected at once (${MAX_BULK_BATCH} of ${uniqueVisibleIds.length} selected).`,
      );
      return;
    }
    setRawSelectedIds(uniqueVisibleIds);
    setBulkSelectionNotice(null);
  };

  const handleClearSelection = () => {
    setRawSelectedIds([]);
    setBulkSelectionNotice(null);
    setBulkError(null);
  };

  const handleBulkComplete = async () => {
    if (bulkActionBusy !== null || selectedIds.length === 0) {
      return;
    }
    setBulkError(null);
    setActionError(null);
    setBulkActionBusy('complete');
    try {
      await bulkCompleteTasksRequest(selectedIds);
      clearSelectionState();
      await revalidateAll();
    } catch (err) {
      if (err instanceof TaskClientError && err.status === 404) {
        await revalidateAll();
        setBulkError(
          'One or more selected tasks are no longer available. Your task list has been refreshed.',
        );
      } else {
        setBulkError(
          err instanceof TaskClientError
            ? err.message
            : 'Could not complete selected tasks. Please try again.',
        );
      }
    } finally {
      setBulkActionBusy(null);
    }
  };

  const handleConfirmBulkTrash = async () => {
    if (bulkActionBusy !== null || selectedIds.length === 0) {
      return;
    }
    setDeleteError(null);
    setBulkError(null);
    setActionError(null);
    setBulkActionBusy('trash');
    try {
      const result = await bulkTrashTasksRequest(
        selectedIds,
        selectedActiveRecurringCount > 0 ? bulkTrashScope : undefined,
      );
      clearSelectionState();
      setUndoState({
        kind: 'bulk',
        taskIds: result.trashedIds,
        count: result.count,
        recurrenceScope: result.recurrenceScope,
        stoppedRuleIds: result.stoppedRuleIds,
        spawnedOccurrenceIds: result.spawnedOccurrenceIds,
      });
      await revalidateAll();
    } catch (err) {
      if (err instanceof TaskClientError && err.status === 404) {
        setBulkTrashConfirmOpen(false);
        await revalidateAll();
        setBulkError(
          'One or more selected tasks are no longer available. Your task list has been refreshed.',
        );
      } else {
        setDeleteError(
          err instanceof TaskClientError
            ? err.message
            : 'Could not move selected tasks to Trash. Please try again.',
        );
      }
    } finally {
      setBulkActionBusy(null);
    }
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

  const handleSkipTask = async (task: TaskDto) => {
    setActionError(null);
    setPendingTaskId(task.id);
    try {
      await skipTaskRequest(task.id);
      await revalidateAll();
    } catch (err) {
      setActionError(
        err instanceof TaskClientError
          ? err.message
          : 'Could not skip this occurrence. Please try again.',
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
      const isActiveRecurring =
        !movedTask.completed &&
        movedTask.recurrence?.active === true &&
        movedTask.recurrence.occurrenceStatus === 'ACTIVE';
      await deleteTaskRequest(movedTask.id, isActiveRecurring ? singleDeleteScope : 'occurrence');
      setDeletingTask(null);
      setUndoState({ kind: 'single', task: movedTask });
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
      if (undoState?.kind === 'single' && undoState.task.id === taskId) {
        setUndoState(null);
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
    if (!undoState) {
      return;
    }
    setIsUndoing(true);
    setActionError(null);
    try {
      if (undoState.kind === 'single') {
        await restoreTaskRequest(undoState.task.id);
      } else {
        await bulkRestoreTasksRequest(undoState.taskIds, {
          reactivateRuleIds:
            undoState.recurrenceScope === 'series' ? undoState.stoppedRuleIds : undefined,
          revertSpawnedTaskIds:
            undoState.recurrenceScope === 'occurrence' ? undoState.spawnedOccurrenceIds : undefined,
        });
      }
      setUndoState(null);
      await revalidateAll();
    } catch (err) {
      if (err instanceof TaskClientError && err.status === 404) {
        setUndoState(null);
        await revalidateAll();
        setActionError(
          undoState.kind === 'bulk'
            ? 'Could not restore all tasks because one or more are no longer available in Trash.'
            : 'Task is no longer available in Trash.',
        );
      } else {
        setActionError(
          err instanceof TaskClientError
            ? err.message
            : 'Could not restore tasks. Please try again.',
        );
      }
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
    navigateToView('tasks');
    window.setTimeout(() => {
      searchInputRef.current?.focus();
    }, 50);
  };

  const openCreateDialog = () => {
    setEditingTask(null);
    setDefaultFormDueDate(null);
    setFormOpen(true);
  };

  const openCreateDialogWithDueDate = (dueDate?: string) => {
    setEditingTask(null);
    setDefaultFormDueDate(typeof dueDate === 'string' ? dueDate : null);
    setFormOpen(true);
  };

  const openEditDialog = (task: TaskDto) => {
    setEditingTask(task);
    setDefaultFormDueDate(null);
    setFormOpen(true);
  };

  const activeErrorMessage = (queryError: TaskClientError | undefined) =>
    queryError ? 'Could not load your tasks. Please check your connection and try again.' : null;

  const bulkActionBarElement = selectionMode ? (
    <BulkActionBar
      selectedCount={selectedIds.length}
      pendingSelectedCount={pendingSelectedCount}
      visibleCount={visibleTaskMap.size}
      maxSelectable={MAX_BULK_BATCH}
      busyAction={bulkActionBusy}
      noticeMessage={bulkSelectionNotice}
      errorMessage={bulkError}
      onSelectAll={handleSelectAllVisible}
      onClear={handleClearSelection}
      onComplete={() => void handleBulkComplete()}
      onTrash={() => {
        setDeleteError(null);
        setBulkTrashScope('occurrence');
        setBulkTrashConfirmOpen(true);
      }}
      onCancel={clearSelectionState}
    />
  ) : null;

  const selectedActiveRecurringCount = selectedTasks.filter(
    (task) =>
      !task.completed &&
      task.recurrence?.active === true &&
      task.recurrence.occurrenceStatus === 'ACTIVE',
  ).length;

  const deletingTaskHasActiveRecurrence =
    deletingTask !== null &&
    !deletingTask.completed &&
    deletingTask.recurrence?.active === true &&
    deletingTask.recurrence.occurrenceStatus === 'ACTIVE';

  const openSingleDeleteDialog = (task: TaskDto) => {
    setDeleteError(null);
    setSingleDeleteScope('occurrence');
    setDeletingTask(task);
  };

  const bulkTrashDescription = (() => {
    if (selectedTasks.length === 0) {
      return '';
    }
    const sampleTitles = selectedTasks
      .slice(0, 3)
      .map((t) => `"${t.title}"`)
      .join(', ');
    const remainder = selectedTasks.length - Math.min(selectedTasks.length, 3);
    const preview = remainder > 0 ? `${sampleTitles}, and ${remainder} more` : sampleTitles;
    return `Move ${selectedTasks.length} ${selectedTasks.length === 1 ? 'task' : 'tasks'} (${preview}) to Trash? Moved tasks stay in Trash for 30 days before permanent removal and keep their Projects, Tags, and Subtasks intact.`;
  })();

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
                  onClick={() => navigateToView(item.id)}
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

          <nav aria-label="Mobile navigation" className="mt-2 grid grid-cols-4 gap-1.5">
            {NAV_ITEMS.map((item) => {
              const active = activeView === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigateToView(item.id)}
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
                {currentUser ? (
                  <button
                    type="button"
                    onClick={async () => {
                      await fetch('/api/auth/logout', { method: 'POST' }).catch(() => null);
                      window.location.reload();
                    }}
                    className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-full border border-white/25 bg-black/25 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-black/40"
                    title={`Signed in as ${currentUser.email}`}
                  >
                    <span className="hidden sm:inline">{currentUser.name} ·</span>
                    <span>Sign out</span>
                  </button>
                ) : null}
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
          <div className="relative z-10 mx-auto -mt-6 max-w-[1380px] px-4 pb-12 sm:px-6 lg:-mt-8 lg:px-8">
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

            {/* Mobile & Tablet Tasks / AI Chat Tab Switcher */}
            <div
              role="tablist"
              aria-label="Workspace panel switcher"
              className="mb-4 grid grid-cols-2 gap-1.5 rounded-[var(--radius-md)] border border-[var(--border-color)] bg-[var(--card-bg)] p-1 shadow-[var(--shadow-card)] lg:hidden"
            >
              <button
                type="button"
                role="tab"
                aria-selected={mobileTab === 'tasks'}
                onClick={() => setMobileTab('tasks')}
                className={`min-h-[40px] cursor-pointer rounded-[var(--radius-sm)] px-3 py-1.5 text-sm font-medium transition-colors ${
                  mobileTab === 'tasks'
                    ? 'bg-[var(--sidebar-active-bg)] text-[var(--sidebar-active-fg)]'
                    : 'text-[var(--muted-color)] hover:text-[var(--text-color)]'
                }`}
              >
                Tasks
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mobileTab === 'chat'}
                onClick={() => setMobileTab('chat')}
                className={`min-h-[40px] cursor-pointer rounded-[var(--radius-sm)] px-3 py-1.5 text-sm font-medium transition-colors ${
                  mobileTab === 'chat'
                    ? 'bg-[var(--sidebar-active-bg)] text-[var(--sidebar-active-fg)]'
                    : 'text-[var(--muted-color)] hover:text-[var(--text-color)]'
                }`}
              >
                AI Chat
              </button>
            </div>

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start xl:grid-cols-[minmax(0,1fr)_390px]">
              <div
                data-testid="tasks-panel"
                className={mobileTab === 'tasks' ? 'min-w-0 block' : 'hidden min-w-0 lg:block'}
              >
                {activeView === 'home' ? (
                  <div className="flex flex-col gap-5">
                    <QuickAddCard
                      timeZone={timeZone}
                      projects={projects}
                      tags={tags}
                      inputRef={quickAddInputRef}
                      onQuickCreate={handleCreate}
                    />

                    {bulkActionBarElement}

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
                          selectionMode={selectionMode}
                          selectedTaskIds={selectedTaskIdsSet}
                          emptyVariant="today"
                          onRetry={() => void todayQuery.mutate()}
                          onToggleSelectTask={handleToggleSelectTask}
                          onToggleComplete={(task) => void handleToggleComplete(task)}
                          onSkip={(task) => void handleSkipTask(task)}
                          onEdit={openEditDialog}
                          onDelete={openSingleDeleteDialog}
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

                        <div className="flex flex-wrap items-center gap-2">
                          {visibleTasks.length > 0 ? (
                            <Button variant="ghost" size="sm" onClick={toggleSelectionMode}>
                              {selectionMode ? 'Done' : 'Select'}
                            </Button>
                          ) : null}
                          <Button variant="ghost" size="sm" onClick={() => navigateToView('tasks')}>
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
                        selectionMode={selectionMode}
                        selectedTaskIds={selectedTaskIdsSet}
                        emptyVariant="today"
                        onRetry={() => void todayQuery.mutate()}
                        onCreateRequest={() => quickAddInputRef.current?.focus()}
                        onToggleSelectTask={handleToggleSelectTask}
                        onToggleComplete={(task) => void handleToggleComplete(task)}
                        onSkip={(task) => void handleSkipTask(task)}
                        onEdit={openEditDialog}
                        onDelete={openSingleDeleteDialog}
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
                        selectionMode={selectionMode}
                        selectedTaskIds={selectedTaskIdsSet}
                        emptyVariant="undated"
                        onRetry={() => void todayQuery.mutate()}
                        onToggleSelectTask={handleToggleSelectTask}
                        onToggleComplete={(task) => void handleToggleComplete(task)}
                        onSkip={(task) => void handleSkipTask(task)}
                        onEdit={openEditDialog}
                        onDelete={openSingleDeleteDialog}
                        onSelectProject={openProjectFilter}
                        onSelectTag={openTagFilter}
                        onTasksChanged={revalidateAll}
                      />
                    </section>
                    <TaskStatsCard
                      total={totalCount}
                      pending={pendingTasks.length}
                      completed={completedTasks.length}
                      isLoading={allTasksQuery.isLoading}
                    />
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
                    selectionMode={selectionMode}
                    selectedTaskIds={selectedTaskIdsSet}
                    selectionBar={bulkActionBarElement}
                    onToggleSelectionMode={toggleSelectionMode}
                    onToggleSelectTask={handleToggleSelectTask}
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
                    onSkip={(task) => void handleSkipTask(task)}
                    onEdit={openEditDialog}
                    onDelete={openSingleDeleteDialog}
                    onSelectProject={openProjectFilter}
                    onSelectTag={openTagFilter}
                    onTasksChanged={revalidateAll}
                  />
                ) : null}

                {activeView === 'calendar' ? (
                  <CalendarView
                    bounds={calendarBounds}
                    todayDateKey={todayDateKey}
                    timeZone={timeZone}
                    tasks={calendarTasksQuery.data ?? []}
                    projects={projects}
                    tags={tags}
                    filters={calendarFilters}
                    isLoading={calendarTasksQuery.isLoading}
                    errorMessage={activeErrorMessage(calendarTasksQuery.error)}
                    pendingTaskId={pendingTaskId}
                    onModeChange={(nextMode) => {
                      hasChosenCalendarModeRef.current = true;
                      setCalendarMode(nextMode);
                    }}
                    onStepPeriod={(delta) =>
                      setCalendarAnchorDateKey((prev) =>
                        stepCalendarAnchor(prev, calendarMode, delta),
                      )
                    }
                    onJumpToday={() => setCalendarAnchorDateKey(todayDateKey)}
                    onFiltersChange={setCalendarFilters}
                    onResetFilters={() => setCalendarFilters(DEFAULT_CALENDAR_FILTERS)}
                    onRetry={() => void calendarTasksQuery.mutate()}
                    onCreateRequest={openCreateDialogWithDueDate}
                    onToggleComplete={(task) => void handleToggleComplete(task)}
                    onSkip={(task) => void handleSkipTask(task)}
                    onEdit={openEditDialog}
                    onDelete={openSingleDeleteDialog}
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
                        {(filteredTasksQuery.data?.length ?? 0) > 0 ? (
                          <Button variant="ghost" size="sm" onClick={toggleSelectionMode}>
                            {selectionMode ? 'Done' : 'Select'}
                          </Button>
                        ) : null}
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

                    {bulkActionBarElement}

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
                        selectionMode={selectionMode}
                        selectedTaskIds={selectedTaskIdsSet}
                        emptyVariant={hasActiveFilters(filters) ? 'tasks-filtered' : 'tasks-empty'}
                        onRetry={() => void filteredTasksQuery.mutate()}
                        onClearFilters={() => setFilters(DEFAULT_FILTERS)}
                        onCreateRequest={openCreateDialog}
                        onToggleSelectTask={handleToggleSelectTask}
                        onToggleComplete={(task) => void handleToggleComplete(task)}
                        onSkip={(task) => void handleSkipTask(task)}
                        onEdit={openEditDialog}
                        onDelete={openSingleDeleteDialog}
                        onSelectProject={openProjectFilter}
                        onSelectTag={openTagFilter}
                        onTasksChanged={revalidateAll}
                      />
                    </section>
                  </div>
                ) : null}

                {activeView === 'completed' ? (
                  <div className="space-y-4">
                    {bulkActionBarElement}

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
                        {completedTasks.length > 0 ? (
                          <Button variant="ghost" size="sm" onClick={toggleSelectionMode}>
                            {selectionMode ? 'Done' : 'Select'}
                          </Button>
                        ) : null}
                      </div>

                      <TaskList
                        tasks={completedTasks}
                        timeZone={timeZone}
                        isLoading={allTasksQuery.isLoading}
                        errorMessage={activeErrorMessage(allTasksQuery.error)}
                        pendingTaskId={pendingTaskId}
                        selectionMode={selectionMode}
                        selectedTaskIds={selectedTaskIdsSet}
                        emptyVariant="completed"
                        onRetry={() => void allTasksQuery.mutate()}
                        onToggleSelectTask={handleToggleSelectTask}
                        onToggleComplete={(task) => void handleToggleComplete(task)}
                        onSkip={(task) => void handleSkipTask(task)}
                        onEdit={openEditDialog}
                        onDelete={openSingleDeleteDialog}
                        onSelectProject={openProjectFilter}
                        onSelectTag={openTagFilter}
                        onTasksChanged={revalidateAll}
                      />
                    </section>
                  </div>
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

              <div
                data-testid="chat-panel-column"
                className={
                  mobileTab === 'chat'
                    ? 'min-w-0 block'
                    : 'hidden min-w-0 lg:sticky lg:top-6 lg:block'
                }
              >
                <ChatPanel onMutatingToolSuccess={revalidateAll} />
              </div>
            </div>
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
        defaultDueDate={defaultFormDueDate}
        onClose={() => {
          setFormOpen(false);
          setEditingTask(null);
          setDefaultFormDueDate(null);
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
      >
        {deletingTaskHasActiveRecurrence ? (
          <fieldset className="space-y-2 rounded-[var(--radius-md)] border border-[var(--border-color)] bg-[var(--card-alt-bg)]/40 p-3">
            <legend className="px-1 text-xs font-medium text-[var(--muted-color)]">
              Recurring task Trash option
            </legend>
            <label className="flex cursor-pointer items-start gap-2.5 text-xs text-[var(--text-color)]">
              <input
                type="radio"
                name="single-delete-scope"
                value="occurrence"
                checked={singleDeleteScope === 'occurrence'}
                onChange={() => setSingleDeleteScope('occurrence')}
                className="mt-0.5 h-4 w-4 accent-[var(--scene-accent)]"
              />
              <span>
                <strong className="font-medium">This occurrence</strong> — moves only this due item
                to Trash; series stays active and spawns the next occurrence.
              </span>
            </label>
            <label className="flex cursor-pointer items-start gap-2.5 text-xs text-[var(--text-color)]">
              <input
                type="radio"
                name="single-delete-scope"
                value="series"
                checked={singleDeleteScope === 'series'}
                onChange={() => setSingleDeleteScope('series')}
                className="mt-0.5 h-4 w-4 accent-[var(--scene-accent)]"
              />
              <span>
                <strong className="font-medium">Stop series</strong> — stops future recurrence and
                moves active occurrences to Trash.
              </span>
            </label>
          </fieldset>
        ) : null}
      </ConfirmDialog>

      <ConfirmDialog
        open={bulkTrashConfirmOpen}
        title={`Move ${selectedIds.length} ${selectedIds.length === 1 ? 'task' : 'tasks'} to Trash?`}
        description={bulkTrashDescription}
        confirmLabel="Move to Trash"
        busyLabel="Moving..."
        isBusy={bulkActionBusy === 'trash'}
        errorMessage={deleteError}
        onCancel={() => {
          setBulkTrashConfirmOpen(false);
          setDeleteError(null);
        }}
        onConfirm={() => void handleConfirmBulkTrash()}
      >
        {selectedActiveRecurringCount > 0 ? (
          <fieldset className="space-y-2 rounded-[var(--radius-md)] border border-[var(--border-color)] bg-[var(--card-alt-bg)]/40 p-3">
            <legend className="px-1 text-xs font-medium text-[var(--muted-color)]">
              {selectedActiveRecurringCount} active recurring{' '}
              {selectedActiveRecurringCount === 1 ? 'task' : 'tasks'} selected
            </legend>
            <label className="flex cursor-pointer items-start gap-2.5 text-xs text-[var(--text-color)]">
              <input
                type="radio"
                name="bulk-trash-scope"
                value="occurrence"
                checked={bulkTrashScope === 'occurrence'}
                onChange={() => setBulkTrashScope('occurrence')}
                className="mt-0.5 h-4 w-4 accent-[var(--scene-accent)]"
              />
              <span>
                <strong className="font-medium">Current occurrence only</strong> — keeps series
                active and spawns the next occurrence.
              </span>
            </label>
            <label className="flex cursor-pointer items-start gap-2.5 text-xs text-[var(--text-color)]">
              <input
                type="radio"
                name="bulk-trash-scope"
                value="series"
                checked={bulkTrashScope === 'series'}
                onChange={() => setBulkTrashScope('series')}
                className="mt-0.5 h-4 w-4 accent-[var(--scene-accent)]"
              />
              <span>
                <strong className="font-medium">Stop entire recurring series</strong> — stops
                recurrence and moves applicable series tasks to Trash.
              </span>
            </label>
          </fieldset>
        ) : null}
      </ConfirmDialog>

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

      {undoState ? (
        <UndoToast
          taskTitle={undoState.kind === 'single' ? undoState.task.title : undefined}
          count={undoState.kind === 'bulk' ? undoState.count : undefined}
          isBusy={isUndoing}
          onUndo={() => void handleUndoToast()}
          onDismiss={() => setUndoState(null)}
        />
      ) : null}
    </div>
  );
}
