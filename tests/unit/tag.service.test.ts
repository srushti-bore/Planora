import { afterEach, describe, expect, it, vi } from 'vitest';
import type { TagRow } from '@/db/schema';
import { ConflictError, NotFoundError } from '@/lib/errors';
import { tagRepository, type TagWithCountRow } from '@/repositories/tag.repository';
import { tagService } from '@/services/tag.service';

function makeTagRow(overrides: Partial<TagRow> = {}): TagRow {
  return {
    id: '123e4567-e89b-42d3-a456-426614174200',
    userId: 'local-user',
    name: 'urgent',
    colorKey: 'rose',
    createdAt: new Date('2026-12-16T10:00:00.000Z'),
    ...overrides,
  };
}

function makeTagWithCount(overrides: Partial<TagRow> = {}, taskCount = 0): TagWithCountRow {
  return { tag: makeTagRow(overrides), taskCount };
}

describe('tagService unit tests (FR-EXT-001, D-045)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('creates tags and prevents case-insensitive duplicate tag names per user', async () => {
    vi.spyOn(tagRepository, 'findByNameCaseInsensitive')
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(makeTagRow({ name: 'urgent' }));
    vi.spyOn(tagRepository, 'create').mockResolvedValueOnce(makeTagWithCount({}, 0));

    const created = await tagService.create('local-user', { name: 'urgent', colorKey: 'rose' });
    expect(created.name).toBe('urgent');
    expect(created.colorKey).toBe('rose');

    await expect(
      tagService.create('local-user', { name: 'URGENT', colorKey: 'rose' }),
    ).rejects.toBeInstanceOf(ConflictError);
  });

  it('lists, gets, updates, and deletes tags with ownership errors mapped cleanly', async () => {
    vi.spyOn(tagRepository, 'list').mockResolvedValueOnce([makeTagWithCount({}, 4)]);
    const listed = await tagService.list('local-user');
    expect(listed[0]?.taskCount).toBe(4);

    vi.spyOn(tagRepository, 'findById')
      .mockResolvedValueOnce(makeTagWithCount())
      .mockResolvedValueOnce(null);
    expect((await tagService.getById('local-user', 't1')).name).toBe('urgent');
    await expect(tagService.getById('other-user', 't1')).rejects.toBeInstanceOf(NotFoundError);

    vi.spyOn(tagRepository, 'findByNameCaseInsensitive')
      .mockResolvedValueOnce(makeTagRow({ id: 'other-tag', name: 'deep' }))
      .mockResolvedValueOnce(null);
    vi.spyOn(tagRepository, 'update').mockResolvedValueOnce(makeTagWithCount({ name: 'focus' }, 2));

    await expect(tagService.update('local-user', 't1', { name: 'DEEP' })).rejects.toBeInstanceOf(
      ConflictError,
    );
    expect((await tagService.update('local-user', 't1', { name: 'focus' })).name).toBe('focus');

    vi.spyOn(tagRepository, 'delete').mockResolvedValueOnce(true).mockResolvedValueOnce(false);
    await expect(tagService.delete('local-user', 't1')).resolves.toBeUndefined();
    await expect(tagService.delete('other-user', 't1')).rejects.toBeInstanceOf(NotFoundError);
  });

  it('maps PostgreSQL 23505 race conditions to ConflictError and falls back invalid color keys', async () => {
    vi.spyOn(tagRepository, 'findByNameCaseInsensitive').mockResolvedValue(null);
    vi.spyOn(tagRepository, 'create')
      .mockRejectedValueOnce({ code: '23505' })
      .mockRejectedValueOnce(new Error('db unavailable'));

    await expect(
      tagService.create('local-user', { name: 'race', colorKey: 'rose' }),
    ).rejects.toBeInstanceOf(ConflictError);
    await expect(
      tagService.create('local-user', { name: 'boom', colorKey: 'rose' }),
    ).rejects.toThrow('db unavailable');

    vi.spyOn(tagRepository, 'update')
      .mockRejectedValueOnce({ cause: { code: '23505' } })
      .mockResolvedValueOnce(makeTagWithCount({ colorKey: 'unknown' }));

    await expect(tagService.update('local-user', 't1', { name: 'race' })).rejects.toBeInstanceOf(
      ConflictError,
    );
    const fallback = await tagService.update('local-user', 't1', {});
    expect(fallback.colorKey).toBe('sky');
  });
});
