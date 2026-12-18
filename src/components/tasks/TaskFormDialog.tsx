'use client';

import { useId, useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/Button';
import { ModalDialog } from '@/components/ui/ModalDialog';
import {
  fromDateTimeLocalInput,
  getZonedDateKey,
  getZonedFilterBounds,
  toDateTimeLocalInput,
} from '@/lib/dates';
import type { RecurrenceFrequency } from '@/lib/recurrence';
import { MAX_TAGS_PER_TASK } from '@/validation/organization.schema';
import type { ProjectDto } from '@/validation/project.schema';
import type {
  RecurrenceRuleInput,
  RecurrenceScope,
  TaskRecurrenceSummaryDto,
} from '@/validation/recurrence.schema';
import type { TagDto } from '@/validation/tag.schema';
import {
  createTaskSchema,
  updateTaskSchema,
  type CreateTaskFormInput,
  type TaskDto,
  type TaskPriority,
  type UpdateTaskInput,
} from '@/validation/task.schema';
import { getOrganizationColorStyle } from './organization-colors';
import { SubtaskChecklist } from './SubtaskChecklist';
import { TaskClientError } from './task-client';

type RecurrenceEndMode = 'NEVER' | 'DATE' | 'COUNT';
type RecurrenceFormFrequency = 'NONE' | RecurrenceFrequency;

const WEEKDAY_BUTTONS = [
  { day: 0, label: 'S', name: 'Sunday' },
  { day: 1, label: 'M', name: 'Monday' },
  { day: 2, label: 'T', name: 'Tuesday' },
  { day: 3, label: 'W', name: 'Wednesday' },
  { day: 4, label: 'T', name: 'Thursday' },
  { day: 5, label: 'F', name: 'Friday' },
  { day: 6, label: 'S', name: 'Saturday' },
] as const;

interface TaskFormDialogProps {
  open: boolean;
  task: TaskDto | null;
  timeZone: string;
  projects: ProjectDto[];
  tags: TagDto[];
  defaultProjectId?: string;
  defaultDueDate?: string | null;
  onClose: () => void;
  onCreate: (input: CreateTaskFormInput) => Promise<void>;
  onUpdate: (id: string, input: UpdateTaskInput) => Promise<void>;
  onTasksChanged?: () => Promise<void>;
}

interface TaskFormBodyProps {
  task: TaskDto | null;
  timeZone: string;
  projects: ProjectDto[];
  tags: TagDto[];
  defaultProjectId?: string;
  defaultDueDate?: string | null;
  onClose: () => void;
  onCreate: (input: CreateTaskFormInput) => Promise<void>;
  onUpdate: (id: string, input: UpdateTaskInput) => Promise<void>;
  onTasksChanged?: () => Promise<void>;
}

function haveSameStringMembers(a: string[], b: string[]): boolean {
  if (a.length !== b.length) {
    return false;
  }
  const setA = new Set(a);
  return b.every((item) => setA.has(item));
}

function haveSameNumberMembers(a: number[], b: number[]): boolean {
  if (a.length !== b.length) {
    return false;
  }
  const sortedA = [...a].sort((x, y) => x - y);
  const sortedB = [...b].sort((x, y) => x - y);
  return sortedA.every((val, idx) => val === sortedB[idx]);
}

function deriveDayAndWeekday(dueLocal: string): { weekday: number; dayOfMonth: number } {
  const match = /^(\d{4})-(\d{2})-(\d{2})T/.exec(dueLocal);
  if (!match) {
    return { weekday: 1, dayOfMonth: 1 };
  }
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  return {
    weekday: new Date(Date.UTC(y, m - 1, d)).getUTCDay(),
    dayOfMonth: d,
  };
}

function isRecurrenceChanged(
  existing: TaskRecurrenceSummaryDto | null,
  freq: RecurrenceFormFrequency,
  interval: number,
  daysOfWeek: number[],
  dayOfMonth: number,
  endMode: RecurrenceEndMode,
  endsDateKey: string,
  maxOccurrences: number,
  timeZone: string,
): boolean {
  if (!existing) {
    return freq !== 'NONE';
  }
  if (freq === 'NONE') {
    return true;
  }
  if (existing.frequency !== freq || existing.interval !== interval) {
    return true;
  }
  if (freq === 'WEEKLY' && !haveSameNumberMembers(existing.daysOfWeek ?? [], daysOfWeek)) {
    return true;
  }
  if (freq === 'MONTHLY' && (existing.dayOfMonth ?? 1) !== dayOfMonth) {
    return true;
  }
  const existingEndMode: RecurrenceEndMode = existing.endsAt
    ? 'DATE'
    : existing.maxOccurrences !== null
      ? 'COUNT'
      : 'NEVER';
  if (existingEndMode !== endMode) {
    return true;
  }
  if (endMode === 'DATE') {
    const existingKey = existing.endsAt ? getZonedDateKey(existing.endsAt, timeZone) : '';
    return existingKey !== endsDateKey;
  }
  if (endMode === 'COUNT') {
    return (existing.maxOccurrences ?? 0) !== maxOccurrences;
  }
  return false;
}

function TaskFormBody({
  task,
  timeZone,
  projects,
  tags,
  defaultProjectId,
  defaultDueDate,
  onClose,
  onCreate,
  onUpdate,
  onTasksChanged,
}: TaskFormBodyProps) {
  const isEditing = task !== null;

  const [title, setTitle] = useState(task?.title ?? '');
  const [description, setDescription] = useState(task?.description ?? '');
  const [priority, setPriority] = useState<TaskPriority>(task?.priority ?? 'MEDIUM');
  const [dueLocal, setDueLocal] = useState(
    task
      ? toDateTimeLocalInput(task.dueDate, timeZone)
      : defaultDueDate
        ? toDateTimeLocalInput(defaultDueDate, timeZone)
        : '',
  );
  const [projectId, setProjectId] = useState<string>(task?.projectId ?? defaultProjectId ?? '');
  const [selectedTagIds, setSelectedTagIds] = useState<string[]>(
    task ? task.tags.map((t) => t.id) : [],
  );
  const [syncedCompleted, setSyncedCompleted] = useState(task?.completed ?? false);
  const [completed, setCompleted] = useState(task?.completed ?? false);
  const initialRecurrence = task?.recurrence ?? null;
  const [repeatFrequency, setRepeatFrequency] = useState<RecurrenceFormFrequency>(
    initialRecurrence ? initialRecurrence.frequency : 'NONE',
  );
  const [repeatInterval, setRepeatInterval] = useState<number>(initialRecurrence?.interval ?? 1);
  const [repeatDaysOfWeek, setRepeatDaysOfWeek] = useState<number[]>(
    initialRecurrence?.daysOfWeek ?? [
      deriveDayAndWeekday(task ? toDateTimeLocalInput(task.dueDate, timeZone) : '').weekday,
    ],
  );
  const [repeatDayOfMonth, setRepeatDayOfMonth] = useState<number>(
    initialRecurrence?.dayOfMonth ??
      deriveDayAndWeekday(task ? toDateTimeLocalInput(task.dueDate, timeZone) : '').dayOfMonth,
  );
  const [repeatEndMode, setRepeatEndMode] = useState<RecurrenceEndMode>(
    initialRecurrence?.endsAt
      ? 'DATE'
      : initialRecurrence?.maxOccurrences !== null &&
          initialRecurrence?.maxOccurrences !== undefined
        ? 'COUNT'
        : 'NEVER',
  );
  const [repeatEndsDate, setRepeatEndsDate] = useState<string>(
    initialRecurrence?.endsAt ? getZonedDateKey(initialRecurrence.endsAt, timeZone) : '',
  );
  const [repeatMaxOccurrences, setRepeatMaxOccurrences] = useState<number>(
    initialRecurrence?.maxOccurrences ?? 10,
  );
  const [editScope, setEditScope] = useState<RecurrenceScope>('occurrence');
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const canChooseEditScope =
    isEditing &&
    task !== null &&
    task.recurrence !== null &&
    task.recurrence.active &&
    !syncedCompleted &&
    task.recurrence.occurrenceStatus === 'ACTIVE';

  const buildRecurrencePayload = (): {
    value: RecurrenceRuleInput | null | undefined;
    error?: string;
  } => {
    if (repeatFrequency === 'NONE') {
      return { value: initialRecurrence ? null : undefined };
    }
    if (!dueLocal) {
      return { value: undefined, error: 'Recurring tasks require a due date' };
    }
    if (!Number.isInteger(repeatInterval) || repeatInterval < 1) {
      return { value: undefined, error: 'Repeat interval must be at least 1' };
    }
    if (repeatFrequency === 'WEEKLY' && repeatDaysOfWeek.length === 0) {
      return { value: undefined, error: 'Select at least one weekday for weekly recurrence' };
    }
    let endsAt: string | null = null;
    let maxOccurrences: number | null = null;
    if (repeatEndMode === 'DATE') {
      if (!repeatEndsDate) {
        return { value: undefined, error: 'Select an end date for the recurring series' };
      }
      const bound = getZonedFilterBounds(undefined, repeatEndsDate, timeZone).dueBefore;
      if (!bound) {
        return { value: undefined, error: 'Please select a valid recurrence end date' };
      }
      endsAt = bound;
    } else if (repeatEndMode === 'COUNT') {
      if (!Number.isInteger(repeatMaxOccurrences) || repeatMaxOccurrences < 1) {
        return { value: undefined, error: 'Max occurrences must be at least 1' };
      }
      maxOccurrences = repeatMaxOccurrences;
    }

    return {
      value: {
        frequency: repeatFrequency,
        interval: repeatInterval,
        daysOfWeek: repeatFrequency === 'WEEKLY' ? repeatDaysOfWeek : null,
        dayOfMonth: repeatFrequency === 'MONTHLY' ? repeatDayOfMonth : null,
        endsAt,
        maxOccurrences,
      },
    };
  };

  const selectableProjects = projects.filter(
    (project) => !project.archived || project.id === task?.projectId,
  );

  const toggleTag = (tagId: string) => {
    setFieldError(null);
    setSelectedTagIds((prev) => {
      if (prev.includes(tagId)) {
        return prev.filter((id) => id !== tagId);
      }
      if (prev.length >= MAX_TAGS_PER_TASK) {
        setFieldError(`A task can have at most ${MAX_TAGS_PER_TASK} tags.`);
        return prev;
      }
      return [...prev, tagId];
    });
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setFieldError(null);
    setSubmitError(null);

    const dueIso = dueLocal ? fromDateTimeLocalInput(dueLocal, timeZone) : null;
    if (dueLocal && !dueIso) {
      setFieldError('Please enter a valid due date and time.');
      return;
    }

    setIsSubmitting(true);
    try {
      if (isEditing && task) {
        const patch: UpdateTaskInput = {};
        const trimmedTitle = title.trim();
        const trimmedDesc = description.trim();
        const normalizedDesc = trimmedDesc === '' ? null : trimmedDesc;

        if (trimmedTitle !== task.title) {
          patch.title = trimmedTitle;
        }
        if (normalizedDesc !== (task.description ?? null)) {
          patch.description = normalizedDesc;
        }
        if (priority !== task.priority) {
          patch.priority = priority;
        }
        if (dueIso !== (task.dueDate ?? null)) {
          patch.dueDate = dueIso;
        }
        if (completed !== syncedCompleted) {
          patch.completed = completed;
        }
        const normalizedProjectId = projectId ? projectId : null;
        if (normalizedProjectId !== (task.projectId ?? null)) {
          patch.projectId = normalizedProjectId;
        }
        const originalTagIds = task.tags.map((t) => t.id);
        if (!haveSameStringMembers(selectedTagIds, originalTagIds)) {
          patch.tagIds = selectedTagIds;
        }

        const recurrenceModified = isRecurrenceChanged(
          initialRecurrence,
          repeatFrequency,
          repeatInterval,
          repeatDaysOfWeek,
          repeatDayOfMonth,
          repeatEndMode,
          repeatEndsDate,
          repeatMaxOccurrences,
          timeZone,
        );

        if (recurrenceModified) {
          const built = buildRecurrencePayload();
          if (built.error) {
            setFieldError(built.error);
            return;
          }
          if (built.value !== undefined) {
            patch.recurrence = built.value;
          }
        }

        if (Object.keys(patch).length === 0) {
          onClose();
          return;
        }

        if (canChooseEditScope) {
          patch.editScope = editScope;
        }

        const parsed = updateTaskSchema.safeParse(patch);
        if (!parsed.success) {
          setFieldError(parsed.error.issues[0]?.message ?? 'Invalid task update');
          return;
        }

        await onUpdate(task.id, parsed.data);
      } else {
        const builtRecurrence = buildRecurrencePayload();
        if (builtRecurrence.error) {
          setFieldError(builtRecurrence.error);
          return;
        }
        const payload: CreateTaskFormInput = {
          title,
          description: description.trim() === '' ? null : description.trim(),
          priority,
          dueDate: dueIso,
          projectId: projectId ? projectId : null,
          tagIds: selectedTagIds.length > 0 ? selectedTagIds : undefined,
          recurrence: builtRecurrence.value ?? undefined,
        };
        const parsed = createTaskSchema.safeParse(payload);
        if (!parsed.success) {
          setFieldError(parsed.error.issues[0]?.message ?? 'Invalid task details');
          return;
        }
        await onCreate(parsed.data);
      }
      onClose();
    } catch (err) {
      if (err instanceof TaskClientError) {
        setSubmitError(err.message);
      } else {
        setSubmitError('Could not save the task. Please try again.');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4" noValidate>
      <div>
        <div className="mb-1 flex items-center justify-between">
          <label
            htmlFor="task-form-title"
            className="text-xs font-medium text-[var(--muted-color)]"
          >
            Title <span aria-hidden="true">*</span>
          </label>
          <span className="text-xs text-[var(--muted-color)]">{title.trim().length}/200</span>
        </div>
        <input
          id="task-form-title"
          type="text"
          required
          maxLength={200}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="e.g., Plan project structure"
          className="min-h-[44px] w-full rounded-[var(--radius-md)] border border-[var(--border-color)] bg-[var(--input-bg)] px-3 text-sm text-[var(--text-color)]"
        />
      </div>

      <div>
        <label
          htmlFor="task-form-description"
          className="mb-1 block text-xs font-medium text-[var(--muted-color)]"
        >
          Description
        </label>
        <textarea
          id="task-form-description"
          rows={3}
          maxLength={2000}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Optional notes..."
          className="w-full rounded-[var(--radius-md)] border border-[var(--border-color)] bg-[var(--input-bg)] px-3 py-2 text-sm text-[var(--text-color)]"
        />
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label
            htmlFor="task-form-priority"
            className="mb-1 block text-xs font-medium text-[var(--muted-color)]"
          >
            Priority
          </label>
          <select
            id="task-form-priority"
            value={priority}
            onChange={(e) => setPriority(e.target.value as TaskPriority)}
            className="min-h-[44px] w-full rounded-[var(--radius-md)] border border-[var(--border-color)] bg-[var(--input-bg)] px-3 text-sm text-[var(--text-color)]"
          >
            <option value="LOW">Low</option>
            <option value="MEDIUM">Medium</option>
            <option value="HIGH">High</option>
          </select>
        </div>

        <div>
          <div className="mb-1 flex items-center justify-between">
            <label
              htmlFor="task-form-due"
              className="text-xs font-medium text-[var(--muted-color)]"
            >
              Due date ({timeZone})
            </label>
            {dueLocal ? (
              <button
                type="button"
                onClick={() => setDueLocal('')}
                className="cursor-pointer text-xs font-medium text-[var(--scene-accent)] hover:underline"
              >
                Clear
              </button>
            ) : null}
          </div>
          <input
            id="task-form-due"
            type="datetime-local"
            value={dueLocal}
            onChange={(e) => {
              const nextValue = e.target.value;
              setDueLocal(nextValue);
              if (nextValue && !initialRecurrence) {
                const derived = deriveDayAndWeekday(nextValue);
                if (repeatFrequency === 'NONE' || repeatFrequency === 'WEEKLY') {
                  setRepeatDaysOfWeek((prev) => (prev.length === 1 ? [derived.weekday] : prev));
                }
                setRepeatDayOfMonth(derived.dayOfMonth);
              }
            }}
            className="min-h-[44px] w-full rounded-[var(--radius-md)] border border-[var(--border-color)] bg-[var(--input-bg)] px-3 text-sm text-[var(--text-color)]"
          />
        </div>
      </div>

      <div className="space-y-3 rounded-[var(--radius-md)] border border-[var(--border-color)] bg-[var(--card-alt-bg)]/35 p-3">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label
              htmlFor="task-form-repeat"
              className="mb-1 block text-xs font-medium text-[var(--muted-color)]"
            >
              Repeat
            </label>
            <select
              id="task-form-repeat"
              value={repeatFrequency}
              onChange={(e) => {
                const nextFreq = e.target.value as RecurrenceFormFrequency;
                setRepeatFrequency(nextFreq);
                if (nextFreq === 'WEEKLY' && repeatDaysOfWeek.length === 0 && dueLocal) {
                  setRepeatDaysOfWeek([deriveDayAndWeekday(dueLocal).weekday]);
                }
                if (nextFreq === 'MONTHLY' && dueLocal) {
                  setRepeatDayOfMonth(deriveDayAndWeekday(dueLocal).dayOfMonth);
                }
              }}
              className="min-h-[44px] w-full rounded-[var(--radius-md)] border border-[var(--border-color)] bg-[var(--input-bg)] px-3 text-sm text-[var(--text-color)]"
            >
              <option value="NONE">Does not repeat</option>
              <option value="DAILY">Daily</option>
              <option value="WEEKLY">Weekly</option>
              <option value="MONTHLY">Monthly</option>
              <option value="CUSTOM_DAYS">Custom every N days</option>
            </select>
          </div>

          {repeatFrequency !== 'NONE' ? (
            <div>
              <label
                htmlFor="task-form-interval"
                className="mb-1 block text-xs font-medium text-[var(--muted-color)]"
              >
                Every (
                {repeatFrequency === 'WEEKLY'
                  ? 'weeks'
                  : repeatFrequency === 'MONTHLY'
                    ? 'months'
                    : 'days'}
                )
              </label>
              <input
                id="task-form-interval"
                type="number"
                min={1}
                max={repeatFrequency === 'WEEKLY' ? 52 : repeatFrequency === 'MONTHLY' ? 24 : 365}
                value={repeatInterval}
                onChange={(e) =>
                  setRepeatInterval(Math.max(1, Number.parseInt(e.target.value || '1', 10)))
                }
                className="min-h-[44px] w-full rounded-[var(--radius-md)] border border-[var(--border-color)] bg-[var(--input-bg)] px-3 text-sm text-[var(--text-color)]"
              />
            </div>
          ) : null}
        </div>

        {repeatFrequency === 'WEEKLY' ? (
          <div>
            <span className="mb-1.5 block text-xs font-medium text-[var(--muted-color)]">
              Repeat on days
            </span>
            <div className="flex flex-wrap gap-1.5">
              {WEEKDAY_BUTTONS.map((btn) => {
                const activeDay = repeatDaysOfWeek.includes(btn.day);
                return (
                  <button
                    key={btn.day}
                    type="button"
                    aria-label={btn.name}
                    aria-pressed={activeDay}
                    onClick={() =>
                      setRepeatDaysOfWeek((prev) =>
                        prev.includes(btn.day)
                          ? prev.filter((d) => d !== btn.day)
                          : [...prev, btn.day].sort((a, b) => a - b),
                      )
                    }
                    className={`inline-flex min-h-[36px] min-w-[36px] cursor-pointer items-center justify-center rounded-full border text-xs font-semibold transition-colors ${
                      activeDay
                        ? 'border-[var(--scene-accent)] bg-[var(--scene-accent)] text-white'
                        : 'border-[var(--border-color)] bg-[var(--input-bg)] text-[var(--muted-color)] hover:text-[var(--text-color)]'
                    }`}
                  >
                    {btn.label}
                  </button>
                );
              })}
            </div>
          </div>
        ) : null}

        {repeatFrequency === 'MONTHLY' ? (
          <div>
            <label
              htmlFor="task-form-monthday"
              className="mb-1 block text-xs font-medium text-[var(--muted-color)]"
            >
              Day of month (1–31)
            </label>
            <input
              id="task-form-monthday"
              type="number"
              min={1}
              max={31}
              value={repeatDayOfMonth}
              onChange={(e) =>
                setRepeatDayOfMonth(
                  Math.min(31, Math.max(1, Number.parseInt(e.target.value || '1', 10))),
                )
              }
              className="min-h-[44px] w-full rounded-[var(--radius-md)] border border-[var(--border-color)] bg-[var(--input-bg)] px-3 text-sm text-[var(--text-color)] sm:w-40"
            />
          </div>
        ) : null}

        {repeatFrequency !== 'NONE' ? (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="task-form-end-mode"
                className="mb-1 block text-xs font-medium text-[var(--muted-color)]"
              >
                Ends
              </label>
              <select
                id="task-form-end-mode"
                value={repeatEndMode}
                onChange={(e) => setRepeatEndMode(e.target.value as RecurrenceEndMode)}
                className="min-h-[44px] w-full rounded-[var(--radius-md)] border border-[var(--border-color)] bg-[var(--input-bg)] px-3 text-sm text-[var(--text-color)]"
              >
                <option value="NEVER">Never</option>
                <option value="DATE">On date</option>
                <option value="COUNT">After occurrences</option>
              </select>
            </div>

            {repeatEndMode === 'DATE' ? (
              <div>
                <label
                  htmlFor="task-form-end-date"
                  className="mb-1 block text-xs font-medium text-[var(--muted-color)]"
                >
                  End date
                </label>
                <input
                  id="task-form-end-date"
                  type="date"
                  value={repeatEndsDate}
                  onChange={(e) => setRepeatEndsDate(e.target.value)}
                  className="min-h-[44px] w-full rounded-[var(--radius-md)] border border-[var(--border-color)] bg-[var(--input-bg)] px-3 text-sm text-[var(--text-color)]"
                />
              </div>
            ) : null}

            {repeatEndMode === 'COUNT' ? (
              <div>
                <label
                  htmlFor="task-form-max-occurrences"
                  className="mb-1 block text-xs font-medium text-[var(--muted-color)]"
                >
                  Max occurrences
                </label>
                <input
                  id="task-form-max-occurrences"
                  type="number"
                  min={1}
                  max={1000}
                  value={repeatMaxOccurrences}
                  onChange={(e) =>
                    setRepeatMaxOccurrences(
                      Math.min(1000, Math.max(1, Number.parseInt(e.target.value || '1', 10))),
                    )
                  }
                  className="min-h-[44px] w-full rounded-[var(--radius-md)] border border-[var(--border-color)] bg-[var(--input-bg)] px-3 text-sm text-[var(--text-color)]"
                />
              </div>
            ) : null}
          </div>
        ) : null}

        {canChooseEditScope ? (
          <fieldset className="space-y-2 border-t border-[var(--border-color)] pt-2.5">
            <legend className="text-xs font-medium text-[var(--muted-color)]">
              Apply edits to
            </legend>
            <div className="flex flex-col gap-2 sm:flex-row sm:gap-4">
              <label className="flex min-h-[36px] cursor-pointer items-center gap-2 text-xs text-[var(--text-color)]">
                <input
                  type="radio"
                  name="task-edit-scope"
                  value="occurrence"
                  checked={editScope === 'occurrence'}
                  onChange={() => setEditScope('occurrence')}
                  className="h-4 w-4 accent-[var(--scene-accent)]"
                />
                This occurrence only
              </label>
              <label className="flex min-h-[36px] cursor-pointer items-center gap-2 text-xs text-[var(--text-color)]">
                <input
                  type="radio"
                  name="task-edit-scope"
                  value="series"
                  checked={editScope === 'series'}
                  onChange={() => setEditScope('series')}
                  className="h-4 w-4 accent-[var(--scene-accent)]"
                />
                Future series
              </label>
            </div>
          </fieldset>
        ) : null}
      </div>

      <div>
        <label
          htmlFor="task-form-project"
          className="mb-1 block text-xs font-medium text-[var(--muted-color)]"
        >
          Project
        </label>
        <select
          id="task-form-project"
          value={projectId}
          onChange={(e) => setProjectId(e.target.value)}
          className="min-h-[44px] w-full rounded-[var(--radius-md)] border border-[var(--border-color)] bg-[var(--input-bg)] px-3 text-sm text-[var(--text-color)]"
        >
          <option value="">Inbox (No project)</option>
          {selectableProjects.map((project) => (
            <option key={project.id} value={project.id}>
              {project.archived ? `${project.name} (Archived)` : project.name}
            </option>
          ))}
        </select>
      </div>

      <div>
        <div className="mb-1.5 flex items-center justify-between">
          <span className="text-xs font-medium text-[var(--muted-color)]">Tags</span>
          <span className="text-xs text-[var(--muted-color)]">
            {selectedTagIds.length}/{MAX_TAGS_PER_TASK}
          </span>
        </div>
        {tags.length === 0 ? (
          <p className="text-xs text-[var(--muted-color)]">
            No tags created yet. Use Manage Projects &amp; Tags to create tags.
          </p>
        ) : (
          <div className="flex flex-wrap gap-1.5">
            {tags.map((tag) => {
              const selected = selectedTagIds.includes(tag.id);
              const style = getOrganizationColorStyle(tag.colorKey);
              return (
                <button
                  key={tag.id}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => toggleTag(tag.id)}
                  className={`inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-[var(--radius-pill)] border px-3 text-xs font-medium transition-colors ${
                    selected
                      ? 'border-[var(--focus-ring)] ring-1 ring-[var(--focus-ring)]'
                      : 'border-[var(--border-color)] opacity-80 hover:opacity-100'
                  }`}
                  style={
                    selected
                      ? { backgroundColor: style.bg, color: style.fg }
                      : { backgroundColor: 'var(--input-bg)', color: 'var(--muted-color)' }
                  }
                >
                  <span
                    aria-hidden="true"
                    className="h-2 w-2 rounded-full"
                    style={{ backgroundColor: style.dot }}
                  />
                  {tag.name}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {isEditing && task ? (
        <div className="space-y-3">
          <div className="rounded-[var(--radius-md)] border border-[var(--border-color)] bg-[var(--card-alt-bg)]/35 p-3">
            <SubtaskChecklist
              taskId={task.id}
              parentCompleted={syncedCompleted}
              onTasksChanged={onTasksChanged}
              onParentTaskUpdated={(updated) => {
                setSyncedCompleted(updated.completed);
                setCompleted(updated.completed);
              }}
            />
          </div>

          <label className="flex min-h-[44px] cursor-pointer items-center gap-2.5 text-sm text-[var(--text-color)]">
            <input
              type="checkbox"
              checked={completed}
              onChange={(e) => setCompleted(e.target.checked)}
              className="h-4 w-4 accent-[var(--scene-accent)]"
            />
            Completed
          </label>
        </div>
      ) : null}

      {fieldError || submitError ? (
        <p
          role="alert"
          className="rounded-[var(--radius-md)] border border-[var(--overdue-border)] bg-[var(--overdue-bg)] px-3 py-2 text-sm text-[var(--overdue-fg)]"
        >
          {fieldError ?? submitError}
        </p>
      ) : null}

      <div className="flex flex-wrap justify-end gap-3 pt-2">
        <Button variant="secondary" onClick={onClose} disabled={isSubmitting}>
          Cancel
        </Button>
        <Button type="submit" disabled={isSubmitting}>
          {isSubmitting ? 'Saving...' : isEditing ? 'Save changes' : 'Create task'}
        </Button>
      </div>
    </form>
  );
}

export function TaskFormDialog({
  open,
  task,
  timeZone,
  projects,
  tags,
  defaultProjectId,
  defaultDueDate,
  onClose,
  onCreate,
  onUpdate,
  onTasksChanged,
}: TaskFormDialogProps) {
  const titleId = useId();

  return (
    <ModalDialog
      open={open}
      title={task ? 'Edit Task' : 'New Task'}
      titleId={titleId}
      onClose={onClose}
    >
      {open ? (
        <TaskFormBody
          key={task?.id ?? `new-${defaultProjectId ?? ''}-${defaultDueDate ?? ''}`}
          task={task}
          timeZone={timeZone}
          projects={projects}
          tags={tags}
          defaultProjectId={defaultProjectId}
          defaultDueDate={defaultDueDate}
          onClose={onClose}
          onCreate={onCreate}
          onUpdate={onUpdate}
          onTasksChanged={onTasksChanged}
        />
      ) : null}
    </ModalDialog>
  );
}
