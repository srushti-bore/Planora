'use client';

import { useId, useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/Button';
import { ModalDialog } from '@/components/ui/ModalDialog';
import { fromDateTimeLocalInput, toDateTimeLocalInput } from '@/lib/dates';
import {
  createTaskSchema,
  updateTaskSchema,
  type CreateTaskFormInput,
  type TaskDto,
  type TaskPriority,
  type UpdateTaskInput,
} from '@/validation/task.schema';
import { TaskClientError } from './task-client';

interface TaskFormDialogProps {
  open: boolean;
  task: TaskDto | null;
  timeZone: string;
  onClose: () => void;
  onCreate: (input: CreateTaskFormInput) => Promise<void>;
  onUpdate: (id: string, input: UpdateTaskInput) => Promise<void>;
}

interface TaskFormBodyProps {
  task: TaskDto | null;
  timeZone: string;
  onClose: () => void;
  onCreate: (input: CreateTaskFormInput) => Promise<void>;
  onUpdate: (id: string, input: UpdateTaskInput) => Promise<void>;
}

function TaskFormBody({ task, timeZone, onClose, onCreate, onUpdate }: TaskFormBodyProps) {
  const isEditing = task !== null;

  const [title, setTitle] = useState(task?.title ?? '');
  const [description, setDescription] = useState(task?.description ?? '');
  const [priority, setPriority] = useState<TaskPriority>(task?.priority ?? 'MEDIUM');
  const [dueLocal, setDueLocal] = useState(
    task ? toDateTimeLocalInput(task.dueDate, timeZone) : '',
  );
  const [completed, setCompleted] = useState(task?.completed ?? false);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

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
        if (completed !== task.completed) {
          patch.completed = completed;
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

      {isEditing ? (
        <label className="flex min-h-[44px] cursor-pointer items-center gap-2.5 text-sm text-[var(--text-color)]">
          <input
            type="checkbox"
            checked={completed}
            onChange={(e) => setCompleted(e.target.checked)}
            className="h-4 w-4 accent-[var(--scene-accent)]"
          />
          Completed
        </label>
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
  onClose,
  onCreate,
  onUpdate,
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
          key={task?.id ?? 'new'}
          task={task}
          timeZone={timeZone}
          onClose={onClose}
          onCreate={onCreate}
          onUpdate={onUpdate}
        />
      ) : null}
    </ModalDialog>
  );
}
