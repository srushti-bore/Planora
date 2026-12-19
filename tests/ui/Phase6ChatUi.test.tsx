import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { SWRConfig } from 'swr';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ChatPanel } from '@/components/chat/ChatPanel';
import type { PlanoraChatUIMessage } from '@/validation/chat.schema';
import type { PendingActionDto } from '@/validation/confirmation.schema';
import type { ToolCallLogDto } from '@/validation/trace.schema';
import type { UsageHistoryResponseDto } from '@/validation/usage.schema';

const mockUseChat = vi.fn();

vi.mock('@ai-sdk/react', () => ({
  useChat: (opts: unknown) => mockUseChat(opts),
}));

const CONFIRMATION_ID = '55555555-5555-4555-8555-555555555555';
const TASK_ID = '11111111-1111-4111-8111-111111111111';
const CONVERSATION_ID = '33333333-3333-4333-8333-333333333333';

function makeUsagePayload(): UsageHistoryResponseDto {
  return {
    summary: {
      timeZone: 'Asia/Kolkata',
      monthKey: '2026-12',
      resetsAt: '2026-12-31T18:30:00.000Z',
      budgetInr: 25,
      warningThresholdInr: 20,
      warningThresholdPct: 80,
      spentInr: 0.25,
      remainingInr: 24.75,
      percentUsed: 1,
      status: 'OK',
      disclaimer: 'Application-level estimate only.',
    },
    records: [
      {
        id: '66666666-6666-4666-8666-666666666666',
        userId: 'local-user',
        requestId: 'req-ui-1',
        modelId: 'gemini-free-fast',
        modelRole: 'FAST',
        status: 'COMPLETED',
        inputTokens: 40,
        outputTokens: 20,
        totalTokens: 60,
        usageSource: 'PROVIDER_REPORTED',
        estimatedCostInr: '0.250000',
        fallbackUsed: false,
        createdAt: '2026-12-18T10:00:00.000Z',
      },
    ],
  };
}

function makePendingAction(overrides: Partial<PendingActionDto> = {}): PendingActionDto {
  return {
    id: CONFIRMATION_ID,
    userId: 'local-user',
    conversationId: CONVERSATION_ID,
    actionType: 'DELETE_TASK',
    payload: {
      taskId: TASK_ID,
      title: 'Outdated draft',
      recurrenceScope: 'occurrence',
    },
    status: 'PENDING',
    createdAt: '2099-12-18T10:00:00.000Z',
    expiresAt: '2099-12-18T10:10:00.000Z',
    resolvedAt: null,
    ...overrides,
  };
}

function makeDeleteMessage(): PlanoraChatUIMessage {
  return {
    id: 'msg-del-1',
    role: 'assistant',
    parts: [
      {
        type: 'tool-deleteTask',
        toolCallId: 'call-del-ui-1',
        state: 'output-available',
        input: { id: TASK_ID },
        output: {
          ok: true,
          data: {
            status: 'confirmation_required',
            confirmationId: CONFIRMATION_ID,
            action: 'DELETE_TASK',
            taskId: TASK_ID,
            title: 'Outdated draft',
            recurrenceScope: 'occurrence',
            expiresAt: '2099-12-18T10:10:00.000Z',
            deleted: false,
            message: 'Confirmation required before deleting "Outdated draft".',
            summary: 'Confirmation required before deleting "Outdated draft".',
          },
        },
      } as never,
    ],
  };
}

function renderPanel(onMutatingToolSuccess?: () => void | Promise<void>) {
  return render(
    <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
      <ChatPanel onMutatingToolSuccess={onMutatingToolSuccess} />
    </SWRConfig>,
  );
}

describe('Phase 6 ConfirmationCard & TracePanel UI tests (FR-SAFE-001..005, FR-CHAT-004)', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('confirms pending delete via POST /api/confirmations/:id/confirm and refreshes TasksPanel', async () => {
    const onRefresh = vi.fn();
    let currentActions: PendingActionDto[] = [makePendingAction()];

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = typeof input === 'string' ? input : input.toString();
        if (url === '/api/usage') {
          return new Response(JSON.stringify(makeUsagePayload()), { status: 200 });
        }
        if (
          url.startsWith('/api/confirmations/') &&
          url.endsWith('/confirm') &&
          init?.method === 'POST'
        ) {
          const confirmed = makePendingAction({
            status: 'CONFIRMED',
            resolvedAt: '2026-12-18T10:01:00.000Z',
          });
          currentActions = [confirmed];
          return new Response(JSON.stringify({ action: confirmed, deletedTaskId: TASK_ID }), {
            status: 200,
          });
        }
        if (url.startsWith('/api/confirmations')) {
          return new Response(JSON.stringify({ actions: currentActions }), { status: 200 });
        }
        if (url === '/api/conversations') {
          return new Response(JSON.stringify({ conversations: [] }), { status: 200 });
        }
        return new Response(JSON.stringify({ traces: [] }), { status: 200 });
      }),
    );

    mockUseChat.mockReturnValue({
      messages: [makeDeleteMessage()],
      status: 'ready',
      error: undefined,
      sendMessage: vi.fn(),
      setMessages: vi.fn(),
      stop: vi.fn(),
      regenerate: vi.fn(),
      clearError: vi.fn(),
    });

    renderPanel(onRefresh);

    const card = await screen.findByTestId('confirmation-card');
    expect(card).toHaveAttribute('data-confirmation-status', 'PENDING');

    const confirmBtn = screen.getByRole('button', { name: 'Confirm delete Outdated draft' });
    fireEvent.click(confirmBtn);

    await waitFor(() => {
      expect(screen.getByTestId('confirmation-card')).toHaveAttribute(
        'data-confirmation-status',
        'CONFIRMED',
      );
    });
    expect(onRefresh).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('button', { name: 'Confirm delete Outdated draft' })).toBeNull();
  });

  it('cancels pending delete and preserves 409 EXPIRED state cleanly across persisted reload', async () => {
    const onRefresh = vi.fn();

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = typeof input === 'string' ? input : input.toString();
        if (url === '/api/usage') {
          return new Response(JSON.stringify(makeUsagePayload()), { status: 200 });
        }
        if (
          url.startsWith('/api/confirmations/') &&
          url.endsWith('/cancel') &&
          init?.method === 'POST'
        ) {
          return new Response(
            JSON.stringify({
              action: makePendingAction({
                status: 'CANCELLED',
                resolvedAt: '2026-12-18T10:01:00.000Z',
              }),
            }),
            { status: 200 },
          );
        }
        if (url.startsWith('/api/confirmations')) {
          return new Response(JSON.stringify({ actions: [makePendingAction()] }), { status: 200 });
        }
        if (url === '/api/conversations') {
          return new Response(JSON.stringify({ conversations: [] }), { status: 200 });
        }
        return new Response(JSON.stringify({ traces: [] }), { status: 200 });
      }),
    );

    mockUseChat.mockReturnValue({
      messages: [makeDeleteMessage()],
      status: 'ready',
      error: undefined,
      sendMessage: vi.fn(),
      setMessages: vi.fn(),
      stop: vi.fn(),
      regenerate: vi.fn(),
      clearError: vi.fn(),
    });

    const { unmount } = renderPanel(onRefresh);
    const cancelBtn = await screen.findByRole('button', { name: 'Cancel delete Outdated draft' });
    fireEvent.click(cancelBtn);

    await waitFor(() => {
      expect(screen.getByTestId('confirmation-card')).toHaveAttribute(
        'data-confirmation-status',
        'CANCELLED',
      );
    });
    expect(onRefresh).not.toHaveBeenCalled();
    unmount();

    // Simulate page reload when GET /api/confirmations already reports EXPIRED
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = typeof input === 'string' ? input : input.toString();
        if (url === '/api/usage') {
          return new Response(JSON.stringify(makeUsagePayload()), { status: 200 });
        }
        if (url.startsWith('/api/confirmations')) {
          return new Response(
            JSON.stringify({ actions: [makePendingAction({ status: 'EXPIRED' })] }),
            { status: 200 },
          );
        }
        if (url === '/api/conversations') {
          return new Response(JSON.stringify({ conversations: [] }), { status: 200 });
        }
        return new Response(JSON.stringify({ traces: [] }), { status: 200 });
      }),
    );

    renderPanel(onRefresh);
    await waitFor(() => {
      expect(screen.getByTestId('confirmation-card')).toHaveAttribute(
        'data-confirmation-status',
        'EXPIRED',
      );
    });
    expect(screen.queryByRole('button', { name: 'Confirm delete Outdated draft' })).toBeNull();
  });

  it('toggles TracePanel and displays tool steps, duration, and usage token summary', async () => {
    const traceEntry: ToolCallLogDto = {
      id: '77777777-7777-4777-8777-777777777777',
      userId: 'local-user',
      conversationId: CONVERSATION_ID,
      messageId: null,
      requestId: 'req-trace-ui',
      stepIndex: 1,
      toolName: 'getAllTasks',
      arguments: { dueFilter: 'overdue' },
      result: { ok: true, data: { tasks: [], count: 0 } },
      status: 'success',
      durationMs: 14,
      createdAt: '2026-12-18T10:00:00.000Z',
    };

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = typeof input === 'string' ? input : input.toString();
        if (url === '/api/usage') {
          return new Response(JSON.stringify(makeUsagePayload()), { status: 200 });
        }
        if (url.startsWith('/api/traces')) {
          return new Response(JSON.stringify({ traces: [traceEntry] }), { status: 200 });
        }
        if (url.startsWith('/api/confirmations')) {
          return new Response(JSON.stringify({ actions: [] }), { status: 200 });
        }
        if (url === '/api/conversations') {
          return new Response(JSON.stringify({ conversations: [] }), { status: 200 });
        }
        return new Response(JSON.stringify({}), { status: 200 });
      }),
    );

    mockUseChat.mockReturnValue({
      messages: [],
      status: 'ready',
      error: undefined,
      sendMessage: vi.fn(),
      setMessages: vi.fn(),
      stop: vi.fn(),
      regenerate: vi.fn(),
      clearError: vi.fn(),
    });

    renderPanel();
    const traceToggle = screen.getByRole('button', { name: 'Trace' });
    expect(traceToggle).toHaveAttribute('aria-expanded', 'false');

    fireEvent.click(traceToggle);

    const panel = await screen.findByTestId('trace-panel');
    expect(panel).toBeInTheDocument();
    expect(await screen.findByText('getAllTasks')).toBeInTheDocument();
    expect(screen.getByText('14ms')).toBeInTheDocument();
    expect(screen.getByText(/Last run: 60 tokens/i)).toBeInTheDocument();
  });
});
