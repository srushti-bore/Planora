import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { SWRConfig } from 'swr';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ChatTestWorkspace } from '@/components/chat/ChatTestWorkspace';
import type { PlanoraChatUIMessage } from '@/validation/chat.schema';
import type { UsageHistoryResponseDto } from '@/validation/usage.schema';

const mockUseChat = vi.fn();

vi.mock('@ai-sdk/react', () => ({
  useChat: (opts: unknown) => mockUseChat(opts),
}));

vi.mock('@/components/ui/AtmosphericScene', () => ({
  AtmosphericScene: () => <div data-testid="atmospheric-scene" />,
}));

function makeUsagePayload(
  overrides: Partial<UsageHistoryResponseDto['summary']> = {},
  records: UsageHistoryResponseDto['records'] = [],
): UsageHistoryResponseDto {
  return {
    summary: {
      timeZone: 'Asia/Kolkata',
      monthKey: '2026-12',
      resetsAt: '2026-12-31T18:30:00.000Z',
      budgetInr: 25,
      warningThresholdInr: 20,
      warningThresholdPct: 80,
      spentInr: 2.5,
      remainingInr: 22.5,
      percentUsed: 10,
      status: 'OK',
      disclaimer: 'Application-level estimated usage cost for budget control only.',
      ...overrides,
    },
    records,
  };
}

function renderWorkspace() {
  return render(
    <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
      <ChatTestWorkspace initialPeriod="afternoon" timeZone="Asia/Kolkata" />
    </SWRConfig>,
  );
}

describe('WP-2H ChatTestWorkspace UI tests (D-014, D-018–D-020, D-024–D-025, D-055–D-056, T9)', () => {
  const sendMessage = vi.fn(async () => {});
  const stop = vi.fn(async () => {});
  const regenerate = vi.fn(async () => {});
  const clearError = vi.fn();

  beforeEach(() => {
    sendMessage.mockClear();
    stop.mockClear();
    regenerate.mockClear();
    clearError.mockClear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders empty state, sends messages, handles streaming stop state, and renders XSS payload safely as text', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(JSON.stringify(makeUsagePayload()), {
            status: 200,
            headers: { 'content-type': 'application/json' },
          }),
      ),
    );

    const xssPayload = '<script>window.__xss=true</script><img src=x onerror=alert(1) />';
    const streamingMessages: PlanoraChatUIMessage[] = [
      { id: 'u1', role: 'user', parts: [{ type: 'text', text: 'Hello' }] },
      { id: 'a1', role: 'assistant', parts: [{ type: 'text', text: xssPayload }] },
    ];

    mockUseChat.mockReturnValue({
      messages: [],
      status: 'ready',
      error: undefined,
      sendMessage,
      stop,
      regenerate,
      clearError,
    });

    const { rerender } = renderWorkspace();
    expect(screen.getByText('Planora AI Chat Test')).toBeInTheDocument();
    expect(screen.getByText('No messages yet.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Classic Tasks/i })).toHaveAttribute('href', '/');

    const input = screen.getByLabelText('Message Planora AI');
    fireEvent.change(input, { target: { value: 'Plan my day' } });
    fireEvent.submit(input.closest('form')!);
    expect(sendMessage).toHaveBeenCalledWith({ text: 'Plan my day' });

    // Streaming state shows Stop button and escapes XSS markup safely
    mockUseChat.mockReturnValue({
      messages: streamingMessages,
      status: 'streaming',
      error: undefined,
      sendMessage,
      stop,
      regenerate,
      clearError,
    });
    rerender(
      <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
        <ChatTestWorkspace initialPeriod="afternoon" timeZone="Asia/Kolkata" />
      </SWRConfig>,
    );

    expect(screen.getByText(xssPayload)).toBeInTheDocument();
    expect(document.querySelector('script')).toBeNull();
    expect(document.querySelector('img')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Stop' }));
    expect(stop).toHaveBeenCalledOnce();
  });

  it('displays fallback banner, 80% warning, friendly error + retry, and 100% budget-blocked state', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(
            JSON.stringify(
              makeUsagePayload({
                spentInr: 21,
                remainingInr: 4,
                percentUsed: 84,
                status: 'WARNING',
              }),
            ),
            { status: 200, headers: { 'content-type': 'application/json' } },
          ),
      ),
    );

    let capturedOnData: ((part: unknown) => void) | undefined;
    mockUseChat.mockImplementation((opts: { onData?: (part: unknown) => void }) => {
      capturedOnData = opts.onData;
      return {
        messages: [],
        status: 'error',
        error: new Error(
          '{"error":{"code":"MODEL_UNAVAILABLE","message":"AI temporarily unavailable"}}',
        ),
        sendMessage,
        stop,
        regenerate,
        clearError,
      };
    });

    const { unmount } = renderWorkspace();
    await waitFor(() => expect(screen.getByText(/80% budget warning:/i)).toBeInTheDocument());
    expect(screen.getByText('AI temporarily unavailable')).toBeInTheDocument();

    // Trigger data-model-fallback notification
    capturedOnData?.({
      type: 'data-model-fallback',
      data: {
        previousModel: 'gemini-free-fast',
        backupModel: 'gemini-free-fb',
        reason: 'rate_limit',
      },
    });
    await waitFor(() => expect(screen.getByText(/Model fallback active:/i)).toBeInTheDocument());
    expect(screen.getByText('gemini-free-fb')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(regenerate).toHaveBeenCalledOnce();

    // Budget blocked at 100% disables input and shows Classic Mode link
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(
            JSON.stringify(
              makeUsagePayload({
                spentInr: 25,
                remainingInr: 0,
                percentUsed: 100,
                status: 'BLOCKED',
              }),
            ),
            { status: 200, headers: { 'content-type': 'application/json' } },
          ),
      ),
    );
    mockUseChat.mockReturnValue({
      messages: [],
      status: 'ready',
      error: undefined,
      sendMessage,
      stop,
      regenerate,
      clearError,
    });
    unmount();
    renderWorkspace();

    await waitFor(() =>
      expect(screen.getByText(/Monthly ₹25 AI estimated budget reached/i)).toBeInTheDocument(),
    );
    expect(screen.getByLabelText('Message Planora AI')).toBeDisabled();
  });

  it('supports single-record deletion and confirmed delete-all dialog for usage history (D-024, D-025)', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url === '/api/usage' && (!init?.method || init.method === 'GET')) {
        return new Response(
          JSON.stringify(
            makeUsagePayload({}, [
              {
                id: '11111111-1111-4111-8111-111111111111',
                userId: 'local-user',
                requestId: 'req-1',
                modelId: 'gemini-free-fast',
                modelRole: 'FAST',
                status: 'COMPLETED',
                inputTokens: 100,
                outputTokens: 50,
                totalTokens: 150,
                usageSource: 'PROVIDER_REPORTED',
                estimatedCostInr: '0.120000',
                fallbackUsed: false,
                createdAt: '2026-12-18T08:00:00.000Z',
              },
            ]),
          ),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      if (url.startsWith('/api/usage/1111') && init?.method === 'DELETE') {
        return new Response(null, { status: 204 });
      }
      if (url === '/api/usage' && init?.method === 'DELETE') {
        return new Response(JSON.stringify({ deletedCount: 1 }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      return new Response('{}', { status: 404 });
    });
    vi.stubGlobal('fetch', fetchMock);

    mockUseChat.mockReturnValue({
      messages: [],
      status: 'ready',
      error: undefined,
      sendMessage,
      stop,
      regenerate,
      clearError,
    });

    renderWorkspace();
    await waitFor(() => expect(screen.getByText('gemini-free-fast (FAST)')).toBeInTheDocument());

    // Single delete
    fireEvent.click(
      screen.getByRole('button', {
        name: 'Delete usage record 11111111-1111-4111-8111-111111111111',
      }),
    );
    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith('/api/usage/11111111-1111-4111-8111-111111111111', {
        method: 'DELETE',
      }),
    );

    // Delete-all opens ConfirmDialog and only sends DELETE /api/usage with { confirm: true } after confirm click
    fireEvent.click(screen.getByRole('button', { name: 'Delete all' }));
    expect(screen.getByText('Delete all usage history?')).toBeInTheDocument();

    const confirmButtons = screen.getAllByRole('button', { name: 'Delete all' });
    fireEvent.click(confirmButtons[confirmButtons.length - 1]!);
    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith('/api/usage', {
        method: 'DELETE',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ confirm: true }),
      }),
    );
  });
});
