import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { SWRConfig } from 'swr';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ChatPanel } from '@/components/chat/ChatPanel';
import { ACTIVE_CONVERSATION_STORAGE_KEY } from '@/components/chat/conversation-client';
import type { PlanoraChatUIMessage } from '@/validation/chat.schema';
import type { ConversationDto, ConversationMessageDto } from '@/validation/conversation.schema';

const mockUseChat = vi.fn();

vi.mock('@ai-sdk/react', () => ({
  useChat: (opts: unknown) => mockUseChat(opts),
}));

describe('Phase 5 ConversationSidebar & ChatPanel Persistence UI tests (FR-CONV-001..007, FR-CHAT-005)', () => {
  const sendMessage = vi.fn(async () => {});
  const setMessages = vi.fn();
  const stop = vi.fn(async () => {});
  const regenerate = vi.fn(async () => {});
  const clearError = vi.fn();

  let conversationsStore: ConversationDto[];
  let messagesByConv: Record<string, ConversationMessageDto[]>;

  beforeEach(() => {
    window.localStorage.clear();
    sendMessage.mockClear();
    setMessages.mockClear();
    stop.mockClear();
    regenerate.mockClear();
    clearError.mockClear();

    conversationsStore = [
      {
        id: '11111111-1111-4111-8111-111111111111',
        userId: 'local-user',
        title: 'Morning Errands',
        createdAt: '2026-12-18T08:00:00.000Z',
        updatedAt: '2026-12-18T09:00:00.000Z',
      },
      {
        id: '22222222-2222-4222-8222-222222222222',
        userId: 'local-user',
        title: 'Study Goals',
        createdAt: '2026-12-18T07:00:00.000Z',
        updatedAt: '2026-12-18T08:00:00.000Z',
      },
    ];

    messagesByConv = {
      '11111111-1111-4111-8111-111111111111': [
        {
          id: 'm-u-1',
          conversationId: '11111111-1111-4111-8111-111111111111',
          role: 'user',
          parts: [{ type: 'text', text: 'add task call mom' }],
          createdAt: '2026-12-18T08:00:00.000Z',
        },
        {
          id: 'm-a-1',
          conversationId: '11111111-1111-4111-8111-111111111111',
          role: 'assistant',
          parts: [
            {
              type: 'dynamic-tool',
              toolName: 'createTask',
              toolCallId: 'tc-hist-1',
              state: 'output-available',
              input: { title: 'Call mom' },
              output: {
                ok: true,
                data: { task: { id: 't-1', title: 'Call mom', status: 'PENDING' } },
              },
            },
            { type: 'text', text: 'Added "Call mom".' },
          ],
          createdAt: '2026-12-18T08:00:05.000Z',
        },
      ],
      '22222222-2222-4222-8222-222222222222': [
        {
          id: 'm-u-2',
          conversationId: '22222222-2222-4222-8222-222222222222',
          role: 'user',
          parts: [{ type: 'text', text: 'Plan exam prep' }],
          createdAt: '2026-12-18T07:00:00.000Z',
        },
      ],
    };

    mockUseChat.mockReturnValue({
      messages: [] satisfies PlanoraChatUIMessage[],
      status: 'ready',
      error: undefined,
      sendMessage,
      setMessages,
      stop,
      regenerate,
      clearError,
    });

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input, init) => {
        const url = typeof input === 'string' ? input : input.toString();
        const method = init?.method ?? 'GET';

        if (url === '/api/usage' && method === 'GET') {
          return new Response(
            JSON.stringify({
              summary: {
                timeZone: 'Asia/Kolkata',
                monthKey: '2026-12',
                resetsAt: '2026-12-31T18:30:00.000Z',
                budgetInr: 25,
                warningThresholdInr: 20,
                warningThresholdPct: 80,
                spentInr: 0.5,
                remainingInr: 24.5,
                percentUsed: 2,
                status: 'OK',
                disclaimer: 'Est',
              },
              records: [],
            }),
            { status: 200, headers: { 'content-type': 'application/json' } },
          );
        }

        if (url === '/api/conversations' && method === 'GET') {
          return new Response(JSON.stringify({ conversations: conversationsStore }), {
            status: 200,
            headers: { 'content-type': 'application/json' },
          });
        }

        if (url === '/api/conversations' && method === 'POST') {
          const newConv: ConversationDto = {
            id: '33333333-3333-4333-8333-333333333333',
            userId: 'local-user',
            title: null,
            createdAt: '2026-12-18T10:00:00.000Z',
            updatedAt: '2026-12-18T10:00:00.000Z',
          };
          conversationsStore = [newConv, ...conversationsStore];
          messagesByConv[newConv.id] = [];
          return new Response(JSON.stringify({ conversation: newConv }), {
            status: 201,
            headers: { 'content-type': 'application/json' },
          });
        }

        if (url.startsWith('/api/conversations/') && method === 'GET') {
          const id = url.split('/').pop()!;
          const found = conversationsStore.find((c) => c.id === id);
          if (!found) {
            return new Response(
              JSON.stringify({ error: { code: 'NOT_FOUND', message: 'Not found' } }),
              {
                status: 404,
              },
            );
          }
          return new Response(
            JSON.stringify({ conversation: found, messages: messagesByConv[id] ?? [] }),
            { status: 200, headers: { 'content-type': 'application/json' } },
          );
        }

        if (url.startsWith('/api/conversations/') && method === 'PATCH') {
          const id = url.split('/').pop()!;
          const body = JSON.parse(String(init?.body ?? '{}')) as { title: string };
          conversationsStore = conversationsStore.map((c) =>
            c.id === id ? { ...c, title: body.title } : c,
          );
          const updated = conversationsStore.find((c) => c.id === id)!;
          return new Response(JSON.stringify({ conversation: updated }), {
            status: 200,
            headers: { 'content-type': 'application/json' },
          });
        }

        if (url.startsWith('/api/conversations/') && method === 'DELETE') {
          const id = url.split('/').pop()!;
          conversationsStore = conversationsStore.filter((c) => c.id !== id);
          delete messagesByConv[id];
          return new Response(null, { status: 204 });
        }

        return new Response(JSON.stringify({}), { status: 200 });
      }),
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('restores saved conversation on reload without duplicate task refresh, switches, creates new, renames, and deletes with confirmation', async () => {
    const onMutatingToolSuccess = vi.fn();
    window.localStorage.setItem(
      ACTIVE_CONVERSATION_STORAGE_KEY,
      '11111111-1111-4111-8111-111111111111',
    );

    render(
      <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
        <ChatPanel onMutatingToolSuccess={onMutatingToolSuccess} />
      </SWRConfig>,
    );

    // Restores stored conversation history automatically
    await waitFor(() => {
      expect(setMessages).toHaveBeenCalledWith(
        expect.arrayContaining([
          expect.objectContaining({ id: 'm-u-1', role: 'user' }),
          expect.objectContaining({ id: 'm-a-1', role: 'assistant' }),
        ]),
      );
    });
    expect(onMutatingToolSuccess).not.toHaveBeenCalled();

    // Open history drawer
    fireEvent.click(screen.getByRole('button', { name: /History \(2\)/i }));
    const sidebar = await screen.findByRole('region', { name: 'Conversation history' });
    expect(within(sidebar).getByText('Morning Errands')).toBeInTheDocument();
    expect(within(sidebar).getByText('Study Goals')).toBeInTheDocument();

    // Switch conversation -> calls GET /api/conversations/:id
    fireEvent.click(within(sidebar).getByRole('button', { name: 'Study Goals' }));
    await waitFor(() => {
      expect(setMessages).toHaveBeenCalledWith(
        expect.arrayContaining([expect.objectContaining({ id: 'm-u-2' })]),
      );
      expect(window.localStorage.getItem(ACTIVE_CONVERSATION_STORAGE_KEY)).toBe(
        '22222222-2222-4222-8222-222222222222',
      );
    });

    // Rename conversation
    fireEvent.click(
      within(sidebar).getByRole('button', { name: 'Rename conversation Study Goals' }),
    );
    const renameInput = within(sidebar).getByLabelText('Rename conversation');
    fireEvent.change(renameInput, { target: { value: 'Final Exam Plan' } });
    fireEvent.click(within(sidebar).getByRole('button', { name: 'Save' }));
    expect(await within(sidebar).findByText('Final Exam Plan')).toBeInTheDocument();

    // Delete with ConfirmDialog (cancel preserves, confirm deletes)
    fireEvent.click(
      within(sidebar).getByRole('button', { name: 'Delete conversation Final Exam Plan' }),
    );
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent('Delete conversation?');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(within(sidebar).getByText('Final Exam Plan')).toBeInTheDocument();

    fireEvent.click(
      within(sidebar).getByRole('button', { name: 'Delete conversation Final Exam Plan' }),
    );
    const confirmDialog = await screen.findByRole('dialog');
    fireEvent.click(within(confirmDialog).getByRole('button', { name: 'Delete conversation' }));
    await waitFor(() => {
      expect(within(sidebar).queryByText('Final Exam Plan')).not.toBeInTheDocument();
    });

    // Create + New chat clears messages & switches active ID
    fireEvent.click(screen.getByRole('button', { name: '+ New chat' }));
    await waitFor(() => {
      expect(window.localStorage.getItem(ACTIVE_CONVERSATION_STORAGE_KEY)).toBe(
        '33333333-3333-4333-8333-333333333333',
      );
    });
  });
});
