'use client';

import { useId, useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/Button';
import { ModalDialog } from '@/components/ui/ModalDialog';
import { fromDateTimeLocalInput, toDateTimeLocalInput } from '@/lib/dates';
import { MAX_TAGS_PER_TASK } from '@/validation/organization.schema';
import type { ProjectDto } from '@/validation/project.schema';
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

interface TaskFormDialogProps {
  open: boolean;
  task: TaskDto | null;
  timeZone: string;
  projects: ProjectDto[];
  tags: TagDto[];
  defaultProjectId?: string;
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

function TaskFormBody({
  task,
  timeZone,
  projects,
  tags,
  defaultProjectId,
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
    task ? toDateTimeLocalInput(task.dueDate, timeZone) : '',
  );
  const [projectId, setProjectId] = useState<string>(task?.projectId ?? defaultProjectId ?? '');
  const [selectedTagIds, setSelectedTagIds] = useState<string[]>(
    task ? task.tags.map((t) => t.id) : [],
  );
  const [syncedCompleted, setSyncedCompleted] = useState(task?.completed ?? false);
  const [completed, setCompleted] = useState(task?.completed ?? false);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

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

        if (Object.keys(patch).length === 0) {
          onClose();
          return;
        }

        const parsed = updateTaskSchema.safeParse(patch);
        if (!parsed.success) {
          setFieldError(parsed.error.issues[0]?.message ?? 'Invalid task update');
          return;
        }

        await onUpdate(task.id, parsed.data);
      } else {
        const payload: CreateTaskFormInput = {
          title,
          description: description.trim() === '' ? null : description.trim(),
          priority,
          dueDate: dueIso,
          projectId: projectId ? projectId : null,
          tagIds: selectedTagIds.length > 0 ? selectedTagIds : undefined,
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
            onChange={(e) => setDueLocal(e.target.value)}
            className="min-h-[44px] w-full rounded-[var(--radius-md)] border border-[var(--border-color)] bg-[var(--input-bg)] px-3 text-sm text-[var(--text-color)]"
          />
        </div>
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
          key={task?.id ?? `new-${defaultProjectId ?? ''}`}
          task={task}
          timeZone={timeZone}
          projects={projects}
          tags={tags}
          defaultProjectId={defaultProjectId}
          onClose={onClose}
          onCreate={onCreate}
          onUpdate={onUpdate}
          onTasksChanged={onTasksChanged}
        />
      ) : null}
    </ModalDialog>
  );
}
