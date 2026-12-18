import { afterEach, describe, expect, it, vi } from 'vitest';
import { NotFoundError } from '@/lib/errors';
import { conversationRepository } from '@/repositories/conversation.repository';
import { conversationService } from '@/services/conversation.service';
import {
  deriveConversationTitleFromPrompt,
  extractPersistableMessageParts,
} from '@/validation/conversation.schema';

describe('Phase 5 conversationService unit tests (FR-CONV-001..007)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('derives normalized titles from first prompts and filters non-persistable parts', () => {
    expect(deriveConversationTitleFromPrompt('   ')).toBeNull();
    expect(deriveConversationTitleFromPrompt('  Add   task   call mom  ')).toBe(
      'Add task call mom',
    );
    const longPrompt = 'a'.repeat(100);
    const clamped = deriveConversationTitleFromPrompt(longPrompt);
    expect(clamped).toHaveLength(80);
    expect(clamped?.endsWith('…')).toBe(true);

    const parts = extractPersistableMessageParts([
      { type: 'step-start' },
      { type: 'data-model-fallback', data: { previousModel: 'a' } },
      { type: 'data-budget-warning', data: { status: 'WARNING' } },
      { type: 'text', text: '' },
      {
        type: 'tool-createTask',
        toolCallId: 'tc-1',
        state: 'output-available',
        input: { title: 'Call mom' },
        output: { ok: true },
      },
      { type: 'text', text: 'Added Call mom.' },
    ]);

    expect(parts).toEqual([
      { type: 'step-start' },
      {
        type: 'tool-createTask',
        toolCallId: 'tc-1',
        state: 'output-available',
        input: { title: 'Call mom' },
        output: { ok: true },
      },
      { type: 'text', text: 'Added Call mom.' },
    ]);
  });

  it('lists, creates, gets detail, renames, deletes, and rejects missing/cross-user conversations', async () => {
    const ts = new Date('2026-12-18T10:00:00.000Z');
    const row = {
      id: '11111111-1111-4111-8111-111111111111',
      userId: 'local-user',
      title: 'Morning Plan',
      createdAt: ts,
      updatedAt: ts,
    };

    vi.spyOn(conversationRepository, 'listByUser').mockResolvedValueOnce([row]);
    const list = await conversationService.list('local-user');
    expect(list).toHaveLength(1);
    expect(list[0]?.title).toBe('Morning Plan');

    vi.spyOn(conversationRepository, 'create').mockResolvedValueOnce({ ...row, title: null });
    const created = await conversationService.create('local-user');
    expect(created.title).toBeNull();

    vi.spyOn(conversationRepository, 'findById').mockResolvedValueOnce(null);
    await expect(conversationService.getDetail('local-user', row.id)).rejects.toThrow(
      NotFoundError,
    );

    vi.spyOn(conversationRepository, 'rename').mockResolvedValueOnce(null);
    await expect(
      conversationService.rename('local-user', row.id, { title: 'Renamed' }),
    ).rejects.toThrow(NotFoundError);

    vi.spyOn(conversationRepository, 'deleteById').mockResolvedValueOnce(false);
    await expect(conversationService.delete('local-user', row.id)).rejects.toThrow(NotFoundError);
  });

  it('bounds loaded history to MAX_HISTORY_MESSAGES and passes autoTitle on appendMessage', async () => {
    const ts = new Date('2026-12-18T10:00:00.000Z');
    const convId = '22222222-2222-4222-8222-222222222222';
    vi.spyOn(conversationRepository, 'findById').mockResolvedValueOnce({
      id: convId,
      userId: 'local-user',
      title: null,
      createdAt: ts,
      updatedAt: ts,
    });
    vi.spyOn(conversationRepository, 'listMessages').mockResolvedValueOnce([
      {
        id: 'm1',
        conversationId: convId,
        role: 'user',
        parts: [{ type: 'text', text: '1' }],
        createdAt: ts,
      },
      {
        id: 'm2',
        conversationId: convId,
        role: 'assistant',
        parts: [{ type: 'text', text: '2' }],
        createdAt: ts,
      },
      {
        id: 'm3',
        conversationId: convId,
        role: 'user',
        parts: [{ type: 'text', text: '3' }],
        createdAt: ts,
      },
      {
        id: 'm4',
        conversationId: convId,
        role: 'assistant',
        parts: [{ type: 'text', text: '4' }],
        createdAt: ts,
      },
    ]);

    const ctx = await conversationService.loadContextWindow('local-user', convId, 2);
    expect(ctx.messages.map((m) => m.id)).toEqual(['m3', 'm4']);

    const appendSpy = vi.spyOn(conversationRepository, 'appendMessage').mockResolvedValueOnce({
      conversation: {
        id: convId,
        userId: 'local-user',
        title: 'add task call mom',
        createdAt: ts,
        updatedAt: ts,
      },
      message: {
        id: 'm5',
        conversationId: convId,
        role: 'user',
        parts: [{ type: 'text', text: 'add task call mom' }],
        createdAt: ts,
      },
    });

    const appended = await conversationService.appendMessage({
      userId: 'local-user',
      conversationId: convId,
      role: 'user',
      parts: [{ type: 'text', text: 'add task call mom' }],
      autoTitleFromPrompt: 'add task call mom',
    });
    expect(appendSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        autoTitleIfNull: 'add task call mom',
      }),
    );
    expect(appended.conversation.title).toBe('add task call mom');
  });
});
