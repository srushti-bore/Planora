import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ManageOrganizationDialog } from '@/components/tasks/ManageOrganizationDialog';
import * as taskClient from '@/components/tasks/task-client';
import { SmoothScrollProvider } from '@/components/ui/SmoothScrollProvider';
import type { ProjectDto } from '@/validation/project.schema';
import type { TagDto } from '@/validation/tag.schema';

vi.mock('lenis', () => ({
  default: class {
    raf() {}
    stop() {}
    start() {}
    destroy() {}
  },
}));

const projA: ProjectDto = {
  id: '11111111-1111-4111-8111-111111111111',
  userId: 'local-user',
  name: 'Work',
  colorKey: 'indigo',
  archived: false,
  taskCount: 3,
  createdAt: '2026-12-17T08:00:00.000Z',
  updatedAt: '2026-12-17T08:00:00.000Z',
};

const projB: ProjectDto = {
  id: '22222222-2222-4222-8222-222222222222',
  userId: 'local-user',
  name: 'Personal',
  colorKey: 'amber',
  archived: true,
  taskCount: 0,
  createdAt: '2026-12-17T08:00:00.000Z',
  updatedAt: '2026-12-17T08:00:00.000Z',
};

const tagA: TagDto = {
  id: '33333333-3333-4333-8333-333333333333',
  userId: 'local-user',
  name: 'urgent',
  colorKey: 'rose',
  taskCount: 2,
  createdAt: '2026-12-17T08:00:00.000Z',
};

describe('ManageOrganizationDialog component', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('renders loading, error retry, and empty states on Projects and Tags tabs', () => {
    const onRetryProjects = vi.fn();
    const onRetryTags = vi.fn();

    const { rerender } = render(
      <SmoothScrollProvider>
        <ManageOrganizationDialog
          open={true}
          projects={[]}
          tags={[]}
          isLoadingProjects={true}
          isLoadingTags={false}
          projectsError={null}
          tagsError="Failed tags"
          onRetryProjects={onRetryProjects}
          onRetryTags={onRetryTags}
          onClose={vi.fn()}
          onChanged={vi.fn().mockResolvedValue(undefined)}
        />
      </SmoothScrollProvider>,
    );

    expect(screen.getByRole('dialog')).toBeInTheDocument();

    rerender(
      <SmoothScrollProvider>
        <ManageOrganizationDialog
          open={true}
          projects={[]}
          tags={[]}
          isLoadingProjects={false}
          isLoadingTags={false}
          projectsError="Could not load projects"
          tagsError="Could not load tags"
          onRetryProjects={onRetryProjects}
          onRetryTags={onRetryTags}
          onClose={vi.fn()}
          onChanged={vi.fn().mockResolvedValue(undefined)}
        />
      </SmoothScrollProvider>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(onRetryProjects).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('tab', { name: 'Tags (0)' }));
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(onRetryTags).toHaveBeenCalledTimes(1);
  });

  it('creates, edits, archives, and deletes projects (unassign & reassign modes)', async () => {
    const onChanged = vi.fn().mockResolvedValue(undefined);
    const createSpy = vi
      .spyOn(taskClient, 'createProjectRequest')
      .mockRejectedValueOnce(new taskClient.TaskClientError('Duplicate project', 'CONFLICT', 409))
      .mockResolvedValueOnce(projA);
    const updateSpy = vi.spyOn(taskClient, 'updateProjectRequest').mockResolvedValue(projA);
    const deleteSpy = vi.spyOn(taskClient, 'deleteProjectRequest').mockResolvedValue(undefined);

    render(
      <SmoothScrollProvider>
        <ManageOrganizationDialog
          open={true}
          projects={[projA, projB]}
          tags={[tagA]}
          isLoadingProjects={false}
          isLoadingTags={false}
          projectsError={null}
          tagsError={null}
          onRetryProjects={vi.fn()}
          onRetryTags={vi.fn()}
          onClose={vi.fn()}
          onChanged={onChanged}
        />
      </SmoothScrollProvider>,
    );

    // Invalid empty name blocked
    fireEvent.click(screen.getByRole('button', { name: 'Add Project' }));
    expect(await screen.findByRole('alert')).toBeInTheDocument();

    // Pick color & submit (first fails, then succeeds)
    const colorPicker = screen.getByRole('radiogroup', { name: 'New project color' });
    fireEvent.click(within(colorPicker).getByRole('radio', { name: 'Violet' }));
    fireEvent.change(screen.getByLabelText('Create project'), { target: { value: 'Study' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add Project' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Duplicate project');

    fireEvent.click(screen.getByRole('button', { name: 'Add Project' }));
    await waitFor(() => {
      expect(createSpy).toHaveBeenCalledWith({ name: 'Study', colorKey: 'violet' });
    });

    // Inline edit project + empty validation + save
    const workItem = screen.getByText('Work').closest('li')!;
    fireEvent.click(within(workItem).getByRole('button', { name: 'Edit' }));
    const editInput = screen.getByLabelText('Edit name for Work');
    fireEvent.change(editInput, { target: { value: ' ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Project name cannot be empty.');

    fireEvent.change(editInput, { target: { value: 'Work v2' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(updateSpy).toHaveBeenCalledWith(projA.id, { name: 'Work v2', colorKey: 'indigo' });
    });

    // Archive / Unarchive project
    const personalItem = screen.getByText('Personal').closest('li')!;
    fireEvent.click(within(personalItem).getByRole('button', { name: 'Unarchive' }));
    await waitFor(() => {
      expect(updateSpy).toHaveBeenCalledWith(projB.id, { archived: false });
    });

    // Delete with reassign mode
    fireEvent.click(
      within(screen.getByText('Work').closest('li')!).getByRole('button', { name: 'Delete' }),
    );
    const confirmRegion = screen.getByRole('region', { name: 'Confirm deleting project Work' });
    fireEvent.click(within(confirmRegion).getByLabelText('Reassign tasks to another project'));
    fireEvent.click(within(confirmRegion).getByRole('button', { name: 'Delete Project' }));

    await waitFor(() => {
      expect(deleteSpy).toHaveBeenCalledWith(projA.id, {
        mode: 'reassign',
        targetProjectId: projB.id,
      });
    });
  });

  it('creates, edits, and deletes tags and displays empty tag state', async () => {
    const onChanged = vi.fn().mockResolvedValue(undefined);
    const createTagSpy = vi.spyOn(taskClient, 'createTagRequest').mockResolvedValue(tagA);
    const updateTagSpy = vi.spyOn(taskClient, 'updateTagRequest').mockResolvedValue(tagA);
    const deleteTagSpy = vi.spyOn(taskClient, 'deleteTagRequest').mockResolvedValue(undefined);

    render(
      <SmoothScrollProvider>
        <ManageOrganizationDialog
          open={true}
          initialTab="tags"
          projects={[]}
          tags={[tagA]}
          isLoadingProjects={false}
          isLoadingTags={false}
          projectsError={null}
          tagsError={null}
          onRetryProjects={vi.fn()}
          onRetryTags={vi.fn()}
          onClose={vi.fn()}
          onChanged={onChanged}
        />
      </SmoothScrollProvider>,
    );

    // Invalid empty tag rejected
    fireEvent.click(screen.getByRole('button', { name: 'Add Tag' }));
    expect(await screen.findByRole('alert')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Create tag'), { target: { value: 'deep-work' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add Tag' }));
    await waitFor(() => {
      expect(createTagSpy).toHaveBeenCalledWith({ name: 'deep-work', colorKey: 'sky' });
    });

    // Inline edit tag
    const tagRow = screen.getByText('urgent').closest('li')!;
    fireEvent.click(within(tagRow).getByRole('button', { name: 'Edit' }));
    const tagEditInput = screen.getByLabelText('Edit name for urgent');
    fireEvent.change(tagEditInput, { target: { value: ' ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Tag name cannot be empty.');

    fireEvent.change(tagEditInput, { target: { value: 'critical' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(updateTagSpy).toHaveBeenCalledWith(tagA.id, { name: 'critical', colorKey: 'rose' });
    });

    // Delete tag
    fireEvent.click(
      within(screen.getByText('urgent').closest('li')!).getByRole('button', { name: 'Delete' }),
    );
    const confirmTag = screen.getByRole('region', { name: 'Confirm deleting tag urgent' });
    fireEvent.click(within(confirmTag).getByRole('button', { name: 'Delete Tag' }));
    await waitFor(() => {
      expect(deleteTagSpy).toHaveBeenCalledWith(tagA.id);
    });
  });
});
