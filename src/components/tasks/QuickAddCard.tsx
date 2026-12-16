'use client';

import { useState, type FormEvent, type RefObject } from 'react';
import { fromDateTimeLocalInput } from '@/lib/dates';
import { MAX_TAGS_PER_TASK } from '@/validation/organization.schema';
import type { ProjectDto } from '@/validation/project.schema';
import type { TagDto } from '@/validation/tag.schema';
import {
  createTaskSchema,
  type CreateTaskFormInput,
  type TaskPriority,
} from '@/validation/task.schema';
import { getOrganizationColorStyle } from './organization-colors';
import { TaskClientError } from './task-client';

interface QuickAddCardProps {
  timeZone: string;
  projects: ProjectDto[];
  tags: TagDto[];
  defaultProjectId?: string;
  inputRef?: RefObject<HTMLInputElement | null>;
  onQuickCreate: (input: CreateTaskFormInput) => Promise<void>;
}

export function QuickAddCard({
  timeZone,
  projects,
  tags,
  defaultProjectId,
  inputRef,
  onQuickCreate,
}: QuickAddCardProps) {
  const [title, setTitle] = useState('');
  const [showOptions, setShowOptions] = useState(false);
  const [priority, setPriority] = useState<TaskPriority>('MEDIUM');
  const [dueLocal, setDueLocal] = useState('');
  const [description, setDescription] = useState('');
  const [projectId, setProjectId] = useState<string>(defaultProjectId ?? '');
  const [selectedTagIds, setSelectedTagIds] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const activeProjects = projects.filter((project) => !project.archived);

  const toggleTag = (tagId: string) => {
    setError(null);
    setSelectedTagIds((prev) => {
      if (prev.includes(tagId)) {
        return prev.filter((id) => id !== tagId);
      }
      if (prev.length >= MAX_TAGS_PER_TASK) {
        setError(`A task can have at most ${MAX_TAGS_PER_TASK} tags.`);
        return prev;
      }
      return [...prev, tagId];
    });
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);

    const dueIso = dueLocal ? fromDateTimeLocalInput(dueLocal, timeZone) : null;
    if (dueLocal && !dueIso) {
      setError('Please enter a valid due date and time.');
      return;
    }

    const parsed = createTaskSchema.safeParse({
      title,
      priority,
      dueDate: dueIso,
      description: description.trim() === '' ? null : description.trim(),
      projectId: projectId ? projectId : null,
      tagIds: selectedTagIds.length > 0 ? selectedTagIds : undefined,
    });

    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Please enter a task title.');
      return;
    }

    setIsSaving(true);
    try {
      await onQuickCreate(parsed.data);
      setTitle('');
      setDescription('');
      setPriority('MEDIUM');
      setDueLocal('');
      setProjectId(defaultProjectId ?? '');
      setSelectedTagIds([]);
      setShowOptions(false);
    } catch (err) {
      setError(
        err instanceof TaskClientError ? err.message : 'Unable to add task. Please try again.',
      );
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <section
      aria-labelledby="quick-add-heading"
      className="rounded-[var(--radius-lg)] border border-[var(--border-color)] bg-[var(--card-bg)] p-5 shadow-[var(--shadow-card)]"
    >
      <div className="mb-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span
            aria-hidden="true"
            className="inline-flex h-6 w-6 items-center justify-center rounded-full text-sm font-semibold"
            style={{
              backgroundColor: 'var(--priority-medium-bg)',
              color: 'var(--priority-medium-fg)',
            }}
          >
            +
          </span>
          <h2 id="quick-add-heading" className="text-base font-semibold text-[var(--text-color)]">
            Quick Add
          </h2>
        </div>

        <button
          type="button"
          onClick={() => setShowOptions((prev) => !prev)}
          aria-expanded={showOptions}
          className="min-h-[36px] cursor-pointer rounded-[var(--radius-sm)] px-2 text-xs font-medium text-[var(--muted-color)] hover:text-[var(--text-color)]"
        >
          {showOptions ? 'Less' : 'More options'}
        </button>
      </div>

      <form onSubmit={handleSubmit} className="space-y-3" noValidate>
        <div className="flex min-w-0 items-center gap-2">
          <label htmlFor="quick-add-title" className="sr-only">
            Add a task
          </label>
          <input
            ref={inputRef}
            id="quick-add-title"
            type="text"
            maxLength={200}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Add a task..."
            className="min-h-[44px] w-full min-w-0 flex-1 rounded-[var(--radius-md)] border border-[var(--border-color)] bg-[var(--input-bg)] px-3.5 text-sm text-[var(--text-color)] placeholder:text-[var(--muted-color)]"
          />
          <button
            type="submit"
            disabled={isSaving}
            aria-label="Add task"
            className="inline-flex min-h-[44px] min-w-[44px] shrink-0 cursor-pointer items-center justify-center rounded-[var(--radius-md)] border border-[var(--border-color)] bg-[var(--card-alt-bg)] text-[var(--text-color)] transition-colors hover:bg-[var(--scene-accent)] hover:text-white disabled:opacity-50"
          >
            <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" aria-hidden="true">
              <path
                d="M4 10h12m0 0-4-4m4 4-4 4"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </button>
        </div>

        {showOptions ? (
          <div className="space-y-3 border-t border-[var(--border-color)] pt-3">
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="quick-add-priority"
                  className="mb-1 block text-xs font-medium text-[var(--muted-color)]"
                >
                  Priority
                </label>
                <select
                  id="quick-add-priority"
                  value={priority}
                  onChange={(e) => setPriority(e.target.value as TaskPriority)}
                  className="min-h-[42px] w-full rounded-[var(--radius-md)] border border-[var(--border-color)] bg-[var(--input-bg)] px-2.5 text-sm text-[var(--text-color)]"
                >
                  <option value="LOW">Low</option>
                  <option value="MEDIUM">Medium</option>
                  <option value="HIGH">High</option>
                </select>
              </div>
              <div>
                <label
                  htmlFor="quick-add-due"
                  className="mb-1 block text-xs font-medium text-[var(--muted-color)]"
                >
                  Due ({timeZone})
                </label>
                <input
                  id="quick-add-due"
                  type="datetime-local"
                  value={dueLocal}
                  onChange={(e) => setDueLocal(e.target.value)}
                  className="min-h-[42px] w-full rounded-[var(--radius-md)] border border-[var(--border-color)] bg-[var(--input-bg)] px-2.5 text-sm text-[var(--text-color)]"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="quick-add-description"
                className="mb-1 block text-xs font-medium text-[var(--muted-color)]"
              >
                Notes
              </label>
              <input
                id="quick-add-description"
                type="text"
                maxLength={2000}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Optional description..."
                className="min-h-[42px] w-full rounded-[var(--radius-md)] border border-[var(--border-color)] bg-[var(--input-bg)] px-3 text-sm text-[var(--text-color)]"
              />
            </div>

            <div>
              <label
                htmlFor="quick-add-project"
                className="mb-1 block text-xs font-medium text-[var(--muted-color)]"
              >
                Project
              </label>
              <select
                id="quick-add-project"
                value={projectId}
                onChange={(e) => setProjectId(e.target.value)}
                className="min-h-[42px] w-full rounded-[var(--radius-md)] border border-[var(--border-color)] bg-[var(--input-bg)] px-2.5 text-sm text-[var(--text-color)]"
              >
                <option value="">Inbox (No project)</option>
                {activeProjects.map((project) => (
                  <option key={project.id} value={project.id}>
                    {project.name}
                  </option>
                ))}
              </select>
            </div>

            {tags.length > 0 ? (
              <div>
                <div className="mb-1 flex items-center justify-between">
                  <span className="text-xs font-medium text-[var(--muted-color)]">Tags</span>
                  <span className="text-[11px] text-[var(--muted-color)]">
                    {selectedTagIds.length}/{MAX_TAGS_PER_TASK}
                  </span>
                </div>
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
                        className={`inline-flex min-h-[32px] cursor-pointer items-center gap-1.5 rounded-[var(--radius-pill)] border px-2.5 text-xs font-medium transition-colors ${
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
              </div>
            ) : null}
          </div>
        ) : null}

        {error ? (
          <p role="alert" className="text-xs font-medium text-[var(--overdue-fg)]">
            {error}
          </p>
        ) : null}
      </form>
    </section>
  );
}
