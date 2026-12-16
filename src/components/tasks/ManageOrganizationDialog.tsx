'use client';

import { useId, useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/Button';
import { ModalDialog } from '@/components/ui/ModalDialog';
import {
  MAX_PROJECT_NAME_LENGTH,
  MAX_TAG_NAME_LENGTH,
  type OrganizationColorKey,
} from '@/validation/organization.schema';
import { createProjectSchema, type ProjectDto } from '@/validation/project.schema';
import { createTagSchema, type TagDto } from '@/validation/tag.schema';
import { getOrganizationColorStyle, ORGANIZATION_COLOR_OPTIONS } from './organization-colors';
import {
  createProjectRequest,
  createTagRequest,
  deleteProjectRequest,
  deleteTagRequest,
  TaskClientError,
  updateProjectRequest,
  updateTagRequest,
} from './task-client';

type OrganizationTab = 'projects' | 'tags';

interface ManageOrganizationDialogProps {
  open: boolean;
  initialTab?: OrganizationTab;
  projects: ProjectDto[];
  tags: TagDto[];
  isLoadingProjects: boolean;
  isLoadingTags: boolean;
  projectsError: string | null;
  tagsError: string | null;
  onRetryProjects: () => void;
  onRetryTags: () => void;
  onClose: () => void;
  onChanged: () => Promise<void>;
}

function ColorSwatchPicker({
  selected,
  onSelect,
  label,
}: {
  selected: OrganizationColorKey;
  onSelect: (key: OrganizationColorKey) => void;
  label: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap items-center gap-1.5">
      {ORGANIZATION_COLOR_OPTIONS.map((option) => {
        const isSelected = selected === option.key;
        return (
          <button
            key={option.key}
            type="button"
            role="radio"
            aria-checked={isSelected}
            aria-label={option.label}
            onClick={() => onSelect(option.key)}
            className={`inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-full border transition-transform ${
              isSelected
                ? 'scale-105 border-[var(--text-color)] ring-2 ring-[var(--focus-ring)]'
                : 'border-[var(--border-color)] opacity-80 hover:opacity-100'
            }`}
            style={{ backgroundColor: option.bg }}
          >
            <span
              aria-hidden="true"
              className="h-3 w-3 rounded-full"
              style={{ backgroundColor: option.dot }}
            />
          </button>
        );
      })}
    </div>
  );
}

function ManageOrganizationBody({
  initialTab = 'projects',
  projects,
  tags,
  isLoadingProjects,
  isLoadingTags,
  projectsError,
  tagsError,
  onRetryProjects,
  onRetryTags,
  onClose,
  onChanged,
}: Omit<ManageOrganizationDialogProps, 'open'>) {
  const [tab, setTab] = useState<OrganizationTab>(initialTab);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Project create & edit state
  const [newProjectName, setNewProjectName] = useState('');
  const [newProjectColor, setNewProjectColor] = useState<OrganizationColorKey>('slate');
  const [isCreatingProject, setIsCreatingProject] = useState(false);

  const [editingProjectId, setEditingProjectId] = useState<string | null>(null);
  const [editProjectName, setEditProjectName] = useState('');
  const [editProjectColor, setEditProjectColor] = useState<OrganizationColorKey>('slate');

  const [deletingProject, setDeletingProject] = useState<ProjectDto | null>(null);
  const [deleteProjectMode, setDeleteProjectMode] = useState<'unassign' | 'reassign'>('unassign');
  const [reassignTargetId, setReassignTargetId] = useState<string>('');

  // Tag create & edit state
  const [newTagName, setNewTagName] = useState('');
  const [newTagColor, setNewTagColor] = useState<OrganizationColorKey>('sky');
  const [isCreatingTag, setIsCreatingTag] = useState(false);

  const [editingTagId, setEditingTagId] = useState<string | null>(null);
  const [editTagName, setEditTagName] = useState('');
  const [editTagColor, setEditTagColor] = useState<OrganizationColorKey>('sky');

  const [deletingTag, setDeletingTag] = useState<TagDto | null>(null);

  const handleCreateProject = async (event: FormEvent) => {
    event.preventDefault();
    setErrorMessage(null);
    const parsed = createProjectSchema.safeParse({
      name: newProjectName,
      colorKey: newProjectColor,
    });
    if (!parsed.success) {
      setErrorMessage(parsed.error.issues[0]?.message ?? 'Invalid project name.');
      return;
    }

    setIsCreatingProject(true);
    try {
      await createProjectRequest(parsed.data);
      setNewProjectName('');
      await onChanged();
    } catch (err) {
      setErrorMessage(err instanceof TaskClientError ? err.message : 'Could not create project.');
    } finally {
      setIsCreatingProject(false);
    }
  };

  const startEditProject = (project: ProjectDto) => {
    setErrorMessage(null);
    setDeletingProject(null);
    setEditingProjectId(project.id);
    setEditProjectName(project.name);
    setEditProjectColor(project.colorKey);
  };

  const handleSaveProject = async (projectId: string) => {
    setErrorMessage(null);
    const trimmed = editProjectName.trim();
    if (!trimmed) {
      setErrorMessage('Project name cannot be empty.');
      return;
    }

    setBusyId(projectId);
    try {
      await updateProjectRequest(projectId, { name: trimmed, colorKey: editProjectColor });
      setEditingProjectId(null);
      await onChanged();
    } catch (err) {
      setErrorMessage(err instanceof TaskClientError ? err.message : 'Could not update project.');
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleArchiveProject = async (project: ProjectDto) => {
    setErrorMessage(null);
    setBusyId(project.id);
    try {
      await updateProjectRequest(project.id, { archived: !project.archived });
      await onChanged();
    } catch (err) {
      setErrorMessage(err instanceof TaskClientError ? err.message : 'Could not update project.');
    } finally {
      setBusyId(null);
    }
  };

  const startDeleteProject = (project: ProjectDto) => {
    setErrorMessage(null);
    setEditingProjectId(null);
    setDeletingProject(project);
    setDeleteProjectMode('unassign');
    const firstAlternative = projects.find((candidate) => candidate.id !== project.id);
    setReassignTargetId(firstAlternative?.id ?? '');
  };

  const handleConfirmDeleteProject = async () => {
    if (!deletingProject) {
      return;
    }
    setErrorMessage(null);
    if (deleteProjectMode === 'reassign' && !reassignTargetId) {
      setErrorMessage('Select a target project to reassign tasks.');
      return;
    }

    setBusyId(deletingProject.id);
    try {
      await deleteProjectRequest(
        deletingProject.id,
        deleteProjectMode === 'reassign'
          ? { mode: 'reassign', targetProjectId: reassignTargetId }
          : { mode: 'unassign' },
      );
      setDeletingProject(null);
      await onChanged();
    } catch (err) {
      setErrorMessage(err instanceof TaskClientError ? err.message : 'Could not delete project.');
    } finally {
      setBusyId(null);
    }
  };

  const handleCreateTag = async (event: FormEvent) => {
    event.preventDefault();
    setErrorMessage(null);
    const parsed = createTagSchema.safeParse({
      name: newTagName,
      colorKey: newTagColor,
    });
    if (!parsed.success) {
      setErrorMessage(parsed.error.issues[0]?.message ?? 'Invalid tag name.');
      return;
    }

    setIsCreatingTag(true);
    try {
      await createTagRequest(parsed.data);
      setNewTagName('');
      await onChanged();
    } catch (err) {
      setErrorMessage(err instanceof TaskClientError ? err.message : 'Could not create tag.');
    } finally {
      setIsCreatingTag(false);
    }
  };

  const startEditTag = (tag: TagDto) => {
    setErrorMessage(null);
    setDeletingTag(null);
    setEditingTagId(tag.id);
    setEditTagName(tag.name);
    setEditTagColor(tag.colorKey);
  };

  const handleSaveTag = async (tagId: string) => {
    setErrorMessage(null);
    const trimmed = editTagName.trim();
    if (!trimmed) {
      setErrorMessage('Tag name cannot be empty.');
      return;
    }

    setBusyId(tagId);
    try {
      await updateTagRequest(tagId, { name: trimmed, colorKey: editTagColor });
      setEditingTagId(null);
      await onChanged();
    } catch (err) {
      setErrorMessage(err instanceof TaskClientError ? err.message : 'Could not update tag.');
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmDeleteTag = async () => {
    if (!deletingTag) {
      return;
    }
    setErrorMessage(null);
    setBusyId(deletingTag.id);
    try {
      await deleteTagRequest(deletingTag.id);
      setDeletingTag(null);
      await onChanged();
    } catch (err) {
      setErrorMessage(err instanceof TaskClientError ? err.message : 'Could not delete tag.');
    } finally {
      setBusyId(null);
    }
  };

  const alternativeProjects = deletingProject
    ? projects.filter((candidate) => candidate.id !== deletingProject.id)
    : [];

  return (
    <div className="space-y-4">
      <div
        role="tablist"
        aria-label="Organization sections"
        className="grid grid-cols-2 gap-2 rounded-[var(--radius-md)] border border-[var(--border-color)] bg-[var(--card-alt-bg)] p-1"
      >
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'projects'}
          onClick={() => {
            setErrorMessage(null);
            setTab('projects');
          }}
          className={`min-h-[40px] cursor-pointer rounded-[var(--radius-sm)] px-3 text-sm font-medium transition-colors ${
            tab === 'projects'
              ? 'bg-[var(--card-bg)] text-[var(--text-color)] shadow-[var(--shadow-card)]'
              : 'text-[var(--muted-color)] hover:text-[var(--text-color)]'
          }`}
        >
          Projects ({projects.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'tags'}
          onClick={() => {
            setErrorMessage(null);
            setTab('tags');
          }}
          className={`min-h-[40px] cursor-pointer rounded-[var(--radius-sm)] px-3 text-sm font-medium transition-colors ${
            tab === 'tags'
              ? 'bg-[var(--card-bg)] text-[var(--text-color)] shadow-[var(--shadow-card)]'
              : 'text-[var(--muted-color)] hover:text-[var(--text-color)]'
          }`}
        >
          Tags ({tags.length})
        </button>
      </div>

      {errorMessage ? (
        <p
          role="alert"
          className="rounded-[var(--radius-md)] border border-[var(--overdue-border)] bg-[var(--overdue-bg)] px-3 py-2 text-xs font-medium text-[var(--overdue-fg)]"
        >
          {errorMessage}
        </p>
      ) : null}

      {tab === 'projects' ? (
        <div className="space-y-4">
          <form
            onSubmit={handleCreateProject}
            className="space-y-2.5 rounded-[var(--radius-md)] border border-[var(--border-color)] bg-[var(--card-alt-bg)] p-3"
          >
            <label
              htmlFor="new-project-name"
              className="block text-xs font-medium text-[var(--muted-color)]"
            >
              Create project
            </label>
            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                id="new-project-name"
                type="text"
                maxLength={MAX_PROJECT_NAME_LENGTH}
                value={newProjectName}
                onChange={(e) => setNewProjectName(e.target.value)}
                placeholder="e.g., Work, Personal, Fitness"
                className="min-h-[42px] w-full flex-1 rounded-[var(--radius-md)] border border-[var(--border-color)] bg-[var(--input-bg)] px-3 text-sm text-[var(--text-color)]"
              />
              <Button type="submit" size="sm" disabled={isCreatingProject} className="min-h-[42px]">
                {isCreatingProject ? 'Adding...' : 'Add Project'}
              </Button>
            </div>
            <ColorSwatchPicker
              selected={newProjectColor}
              onSelect={setNewProjectColor}
              label="New project color"
            />
          </form>

          {deletingProject ? (
            <div
              role="region"
              aria-label={`Confirm deleting project ${deletingProject.name}`}
              className="space-y-3 rounded-[var(--radius-md)] border border-[var(--overdue-border)] bg-[var(--overdue-bg)]/50 p-3.5 text-sm"
            >
              <p className="font-medium text-[var(--text-color)]">
                Delete &ldquo;{deletingProject.name}&rdquo;?
              </p>
              <p className="text-xs text-[var(--muted-color)]">
                Tasks in this project will not be deleted. Choose what should happen to{' '}
                {deletingProject.taskCount}{' '}
                {deletingProject.taskCount === 1 ? 'active task' : 'active tasks'}:
              </p>

              <div className="space-y-2 text-xs text-[var(--text-color)]">
                <label className="flex cursor-pointer items-center gap-2">
                  <input
                    type="radio"
                    name="project-delete-mode"
                    checked={deleteProjectMode === 'unassign'}
                    onChange={() => setDeleteProjectMode('unassign')}
                  />
                  Move tasks to Inbox (no project)
                </label>

                {alternativeProjects.length > 0 ? (
                  <div className="space-y-1.5">
                    <label className="flex cursor-pointer items-center gap-2">
                      <input
                        type="radio"
                        name="project-delete-mode"
                        checked={deleteProjectMode === 'reassign'}
                        onChange={() => setDeleteProjectMode('reassign')}
                      />
                      Reassign tasks to another project
                    </label>
                    {deleteProjectMode === 'reassign' ? (
                      <select
                        aria-label="Target project for reassignment"
                        value={reassignTargetId}
                        onChange={(e) => setReassignTargetId(e.target.value)}
                        className="min-h-[38px] w-full rounded-[var(--radius-sm)] border border-[var(--border-color)] bg-[var(--input-bg)] px-2.5 text-xs text-[var(--text-color)]"
                      >
                        {alternativeProjects.map((candidate) => (
                          <option key={candidate.id} value={candidate.id}>
                            {candidate.name}
                          </option>
                        ))}
                      </select>
                    ) : null}
                  </div>
                ) : null}
              </div>

              <div className="flex flex-wrap justify-end gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setDeletingProject(null)}
                  disabled={busyId === deletingProject.id}
                >
                  Cancel
                </Button>
                <Button
                  variant="danger"
                  size="sm"
                  onClick={() => void handleConfirmDeleteProject()}
                  disabled={busyId === deletingProject.id}
                >
                  {busyId === deletingProject.id ? 'Deleting...' : 'Delete Project'}
                </Button>
              </div>
            </div>
          ) : null}

          {isLoadingProjects ? (
            <div className="space-y-2" aria-busy="true">
              {[0, 1].map((idx) => (
                <div
                  key={idx}
                  className="h-12 animate-pulse rounded-[var(--radius-md)] border border-[var(--border-color)] bg-[var(--card-alt-bg)]"
                />
              ))}
            </div>
          ) : projectsError ? (
            <div
              role="alert"
              className="flex items-center justify-between gap-2 rounded-[var(--radius-md)] border border-[var(--overdue-border)] bg-[var(--overdue-bg)] p-3 text-xs text-[var(--overdue-fg)]"
            >
              <span>{projectsError}</span>
              <Button variant="secondary" size="sm" onClick={onRetryProjects}>
                Retry
              </Button>
            </div>
          ) : projects.length === 0 ? (
            <p className="rounded-[var(--radius-md)] border border-dashed border-[var(--border-color)] px-4 py-6 text-center text-xs text-[var(--muted-color)]">
              No projects yet. Create one above to group related tasks.
            </p>
          ) : (
            <ul className="max-h-[280px] space-y-2 overflow-y-auto pr-1">
              {projects.map((project) => {
                const style = getOrganizationColorStyle(project.colorKey);
                const isEditing = editingProjectId === project.id;
                const isBusy = busyId === project.id;

                return (
                  <li
                    key={project.id}
                    className="rounded-[var(--radius-md)] border border-[var(--border-color)] bg-[var(--card-bg)] p-3"
                  >
                    {isEditing ? (
                      <div className="space-y-2.5">
                        <input
                          type="text"
                          aria-label={`Edit name for ${project.name}`}
                          maxLength={MAX_PROJECT_NAME_LENGTH}
                          value={editProjectName}
                          onChange={(e) => setEditProjectName(e.target.value)}
                          className="min-h-[40px] w-full rounded-[var(--radius-sm)] border border-[var(--border-color)] bg-[var(--input-bg)] px-2.5 text-sm text-[var(--text-color)]"
                        />
                        <ColorSwatchPicker
                          selected={editProjectColor}
                          onSelect={setEditProjectColor}
                          label="Edit project color"
                        />
                        <div className="flex justify-end gap-2">
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => setEditingProjectId(null)}
                            disabled={isBusy}
                          >
                            Cancel
                          </Button>
                          <Button
                            size="sm"
                            onClick={() => void handleSaveProject(project.id)}
                            disabled={isBusy}
                          >
                            {isBusy ? 'Saving...' : 'Save'}
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2">
                          <span
                            aria-hidden="true"
                            className="h-3 w-3 shrink-0 rounded-full"
                            style={{ backgroundColor: style.dot }}
                          />
                          <span className="truncate text-sm font-medium text-[var(--text-color)]">
                            {project.name}
                          </span>
                          {project.archived ? (
                            <span className="rounded-[var(--radius-pill)] bg-[var(--card-alt-bg)] px-2 py-0.5 text-[10px] font-medium text-[var(--muted-color)]">
                              Archived
                            </span>
                          ) : null}
                          <span className="text-xs text-[var(--muted-color)]">
                            {project.taskCount} {project.taskCount === 1 ? 'task' : 'tasks'}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-1">
                          <Button
                            variant="ghost"
                            size="sm"
                            disabled={isBusy}
                            onClick={() => startEditProject(project)}
                          >
                            Edit
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            disabled={isBusy}
                            onClick={() => void handleToggleArchiveProject(project)}
                          >
                            {project.archived ? 'Unarchive' : 'Archive'}
                          </Button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => startDeleteProject(project)}
                            className="inline-flex min-h-[34px] cursor-pointer items-center justify-center rounded-[var(--radius-sm)] px-2.5 text-xs font-medium text-[var(--danger-fg)] hover:bg-[var(--danger-hover-bg)] disabled:opacity-50"
                          >
                            Delete
                          </button>
                        </div>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          <form
            onSubmit={handleCreateTag}
            className="space-y-2.5 rounded-[var(--radius-md)] border border-[var(--border-color)] bg-[var(--card-alt-bg)] p-3"
          >
            <label
              htmlFor="new-tag-name"
              className="block text-xs font-medium text-[var(--muted-color)]"
            >
              Create tag
            </label>
            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                id="new-tag-name"
                type="text"
                maxLength={MAX_TAG_NAME_LENGTH}
                value={newTagName}
                onChange={(e) => setNewTagName(e.target.value)}
                placeholder="e.g., urgent, deep-work, errand"
                className="min-h-[42px] w-full flex-1 rounded-[var(--radius-md)] border border-[var(--border-color)] bg-[var(--input-bg)] px-3 text-sm text-[var(--text-color)]"
              />
              <Button type="submit" size="sm" disabled={isCreatingTag} className="min-h-[42px]">
                {isCreatingTag ? 'Adding...' : 'Add Tag'}
              </Button>
            </div>
            <ColorSwatchPicker
              selected={newTagColor}
              onSelect={setNewTagColor}
              label="New tag color"
            />
          </form>

          {deletingTag ? (
            <div
              role="region"
              aria-label={`Confirm deleting tag ${deletingTag.name}`}
              className="space-y-3 rounded-[var(--radius-md)] border border-[var(--overdue-border)] bg-[var(--overdue-bg)]/50 p-3.5 text-sm"
            >
              <p className="font-medium text-[var(--text-color)]">
                Delete tag &ldquo;{deletingTag.name}&rdquo;?
              </p>
              <p className="text-xs text-[var(--muted-color)]">
                The tag will be detached from {deletingTag.taskCount}{' '}
                {deletingTag.taskCount === 1 ? 'active task' : 'active tasks'}. Tasks themselves
                will not be deleted.
              </p>
              <div className="flex flex-wrap justify-end gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setDeletingTag(null)}
                  disabled={busyId === deletingTag.id}
                >
                  Cancel
                </Button>
                <Button
                  variant="danger"
                  size="sm"
                  onClick={() => void handleConfirmDeleteTag()}
                  disabled={busyId === deletingTag.id}
                >
                  {busyId === deletingTag.id ? 'Deleting...' : 'Delete Tag'}
                </Button>
              </div>
            </div>
          ) : null}

          {isLoadingTags ? (
            <div className="space-y-2" aria-busy="true">
              {[0, 1].map((idx) => (
                <div
                  key={idx}
                  className="h-12 animate-pulse rounded-[var(--radius-md)] border border-[var(--border-color)] bg-[var(--card-alt-bg)]"
                />
              ))}
            </div>
          ) : tagsError ? (
            <div
              role="alert"
              className="flex items-center justify-between gap-2 rounded-[var(--radius-md)] border border-[var(--overdue-border)] bg-[var(--overdue-bg)] p-3 text-xs text-[var(--overdue-fg)]"
            >
              <span>{tagsError}</span>
              <Button variant="secondary" size="sm" onClick={onRetryTags}>
                Retry
              </Button>
            </div>
          ) : tags.length === 0 ? (
            <p className="rounded-[var(--radius-md)] border border-dashed border-[var(--border-color)] px-4 py-6 text-center text-xs text-[var(--muted-color)]">
              No tags yet. Create reusable tags to label tasks across projects.
            </p>
          ) : (
            <ul className="max-h-[280px] space-y-2 overflow-y-auto pr-1">
              {tags.map((tag) => {
                const style = getOrganizationColorStyle(tag.colorKey);
                const isEditing = editingTagId === tag.id;
                const isBusy = busyId === tag.id;

                return (
                  <li
                    key={tag.id}
                    className="rounded-[var(--radius-md)] border border-[var(--border-color)] bg-[var(--card-bg)] p-3"
                  >
                    {isEditing ? (
                      <div className="space-y-2.5">
                        <input
                          type="text"
                          aria-label={`Edit name for ${tag.name}`}
                          maxLength={MAX_TAG_NAME_LENGTH}
                          value={editTagName}
                          onChange={(e) => setEditTagName(e.target.value)}
                          className="min-h-[40px] w-full rounded-[var(--radius-sm)] border border-[var(--border-color)] bg-[var(--input-bg)] px-2.5 text-sm text-[var(--text-color)]"
                        />
                        <ColorSwatchPicker
                          selected={editTagColor}
                          onSelect={setEditTagColor}
                          label="Edit tag color"
                        />
                        <div className="flex justify-end gap-2">
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => setEditingTagId(null)}
                            disabled={isBusy}
                          >
                            Cancel
                          </Button>
                          <Button
                            size="sm"
                            onClick={() => void handleSaveTag(tag.id)}
                            disabled={isBusy}
                          >
                            {isBusy ? 'Saving...' : 'Save'}
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2">
                          <span
                            className="inline-flex items-center gap-1.5 rounded-[var(--radius-pill)] px-2.5 py-0.5 text-xs font-medium"
                            style={{ backgroundColor: style.bg, color: style.fg }}
                          >
                            <span
                              aria-hidden="true"
                              className="h-2 w-2 rounded-full"
                              style={{ backgroundColor: style.dot }}
                            />
                            {tag.name}
                          </span>
                          <span className="text-xs text-[var(--muted-color)]">
                            {tag.taskCount} {tag.taskCount === 1 ? 'task' : 'tasks'}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-1">
                          <Button
                            variant="ghost"
                            size="sm"
                            disabled={isBusy}
                            onClick={() => startEditTag(tag)}
                          >
                            Edit
                          </Button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => {
                              setErrorMessage(null);
                              setEditingTagId(null);
                              setDeletingTag(tag);
                            }}
                            className="inline-flex min-h-[34px] cursor-pointer items-center justify-center rounded-[var(--radius-sm)] px-2.5 text-xs font-medium text-[var(--danger-fg)] hover:bg-[var(--danger-hover-bg)] disabled:opacity-50"
                          >
                            Delete
                          </button>
                        </div>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}

      <div className="flex justify-end border-t border-[var(--border-color)] pt-3">
        <Button variant="secondary" onClick={onClose}>
          Done
        </Button>
      </div>
    </div>
  );
}

export function ManageOrganizationDialog(props: ManageOrganizationDialogProps) {
  const titleId = useId();
  const { open, onClose, ...rest } = props;

  return (
    <ModalDialog open={open} title="Manage Projects & Tags" titleId={titleId} onClose={onClose}>
      {open ? <ManageOrganizationBody {...rest} onClose={onClose} /> : null}
    </ModalDialog>
  );
}
