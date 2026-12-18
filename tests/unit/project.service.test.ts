import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ProjectRow } from '@/db/schema';
import { ConflictError, NotFoundError, ValidationError } from '@/lib/errors';
import { projectRepository, type ProjectWithCountRow } from '@/repositories/project.repository';
import { projectService } from '@/services/project.service';

function makeProjectRow(overrides: Partial<ProjectRow> = {}): ProjectRow {
  const now = new Date('2026-12-16T10:00:00.000Z');
  return {
    id: '123e4567-e89b-42d3-a456-426614174100',
    userId: 'local-user',
    name: 'Work',
    colorKey: 'indigo',
    archived: false,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

function makeProjectWithCount(
  overrides: Partial<ProjectRow> = {},
  taskCount = 0,
): ProjectWithCountRow {
  return { project: makeProjectRow(overrides), taskCount };
}

describe('projectService unit tests (FR-EXT-001, D-045)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('creates a project and rejects case-insensitive duplicates with ConflictError', async () => {
    vi.spyOn(projectRepository, 'findByNameCaseInsensitive')
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(makeProjectRow({ name: 'Work' }));
    const createSpy = vi
      .spyOn(projectRepository, 'create')
      .mockResolvedValueOnce(makeProjectWithCount({ name: 'Work' }, 0));

    const created = await projectService.create('local-user', { name: 'Work', colorKey: 'indigo' });
    expect(createSpy).toHaveBeenCalledWith('local-user', { name: 'Work', colorKey: 'indigo' });
    expect(created.name).toBe('Work');
    expect(created.taskCount).toBe(0);

    await expect(
      projectService.create('local-user', { name: 'work', colorKey: 'indigo' }),
    ).rejects.toBeInstanceOf(ConflictError);
  });

  it('maps database unique constraint violations (23505) on create to ConflictError', async () => {
    vi.spyOn(projectRepository, 'findByNameCaseInsensitive').mockResolvedValueOnce(null);
    vi.spyOn(projectRepository, 'create').mockRejectedValueOnce({ code: '23505' });

    await expect(
      projectService.create('local-user', { name: 'Race', colorKey: 'slate' }),
    ).rejects.toBeInstanceOf(ConflictError);
  });

  it('lists and retrieves projects or throws NotFoundError for foreign/missing IDs', async () => {
    vi.spyOn(projectRepository, 'list').mockResolvedValueOnce([makeProjectWithCount({}, 3)]);
    const items = await projectService.list('local-user', { status: 'active' });
    expect(items).toHaveLength(1);
    expect(items[0]?.taskCount).toBe(3);

    vi.spyOn(projectRepository, 'findById')
      .mockResolvedValueOnce(makeProjectWithCount({}, 2))
      .mockResolvedValueOnce(null);
    expect((await projectService.getById('local-user', 'p1')).taskCount).toBe(2);
    await expect(projectService.getById('other-user', 'p1')).rejects.toBeInstanceOf(NotFoundError);
  });

  it('updates a project, rejects duplicate names, and handles NotFoundError', async () => {
    vi.spyOn(projectRepository, 'findByNameCaseInsensitive')
      .mockResolvedValueOnce(makeProjectRow({ id: 'other-id', name: 'Personal' }))
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(null);
    vi.spyOn(projectRepository, 'update')
      .mockResolvedValueOnce(makeProjectWithCount({ name: 'Updated', archived: true }, 1))
      .mockResolvedValueOnce(null);

    await expect(
      projectService.update('local-user', 'p1', { name: 'personal' }),
    ).rejects.toBeInstanceOf(ConflictError);

    const updated = await projectService.update('local-user', 'p1', {
      name: 'Updated',
      archived: true,
    });
    expect(updated.archived).toBe(true);

    await expect(
      projectService.update('other-user', 'p1', { name: 'Updated' }),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it('deletes a project safely and maps target validation / missing errors', async () => {
    vi.spyOn(projectRepository, 'delete')
      .mockResolvedValueOnce({ status: 'deleted' })
      .mockResolvedValueOnce({ status: 'same_target' })
      .mockResolvedValueOnce({ status: 'project_not_found' })
      .mockResolvedValueOnce({ status: 'target_not_found' });

    await expect(
      projectService.delete('local-user', 'p1', { mode: 'unassign' }),
    ).resolves.toBeUndefined();
    await expect(
      projectService.delete('local-user', 'p1', { mode: 'reassign', targetProjectId: 'p1' }),
    ).rejects.toBeInstanceOf(ValidationError);
    await expect(
      projectService.delete('local-user', 'p1', { mode: 'unassign' }),
    ).rejects.toBeInstanceOf(NotFoundError);
    await expect(
      projectService.delete('local-user', 'p1', { mode: 'reassign', targetProjectId: 'p2' }),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it('maps 23505 race conditions on update, rethrows non-conflict DB errors, and falls back unknown color keys', async () => {
    vi.spyOn(projectRepository, 'findByNameCaseInsensitive').mockResolvedValue(null);
    vi.spyOn(projectRepository, 'create').mockRejectedValueOnce(new Error('connection lost'));
    await expect(
      projectService.create('local-user', { name: 'Err', colorKey: 'indigo' }),
    ).rejects.toThrow('connection lost');

    vi.spyOn(projectRepository, 'update')
      .mockRejectedValueOnce({ cause: { code: '23505' } })
      .mockRejectedValueOnce(new Error('update failed'))
      .mockResolvedValueOnce(makeProjectWithCount({ colorKey: 'bad-color' }));

    await expect(
      projectService.update('local-user', 'p1', { name: 'Race' }),
    ).rejects.toBeInstanceOf(ConflictError);
    await expect(projectService.update('local-user', 'p1', { name: 'Boom' })).rejects.toThrow(
      'update failed',
    );
    const fallback = await projectService.update('local-user', 'p1', {});
    expect(fallback.colorKey).toBe('slate');
  });
});
