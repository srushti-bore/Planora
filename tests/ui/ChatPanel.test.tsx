import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { SWRConfig } from 'swr';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ChatPanel } from '@/components/chat/ChatPanel';
import type { PlanoraChatUIMessage } from '@/validation/chat.schema';
import type { UsageHistoryResponseDto } from '@/validation/usage.schema';

const mockUseChat = vi.fn();

vi.mock('@ai-sdk/react', () => ({
  useChat: (opts: unknown) => mockUseChat(opts),
}));

function makeUsagePayload(
  overrides: Partial<UsageHistoryResponseDto['summary']> = {},
): UsageHistoryResponseDto {
  return {
    summary: {
      timeZone: 'Asia/Kolkata',
      monthKey: '2026-12',
      resetsAt: '2026-12-31T18:30:00.000Z',
      budgetInr: 25,
      warningThresholdInr: 20,
      warningThresholdPct: 80,
      spentInr: 1.5,
      remainingInr: 23.5,
      percentUsed: 6,
      status: 'OK',
      disclaimer: 'Application-level estimated usage cost for budget control only.',
      ...overrides,
    },
    records: [],
  };
}

function renderPanel(onMutatingToolSuccess?: () => void | Promise<void>) {
  return render(
    <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
      <ChatPanel onMutatingToolSuccess={onMutatingToolSuccess} />
    </SWRConfig>,
  );
}

describe('Phase 4 ChatPanel & ToolCallCard UI tests (FR-UI-008, FR-CHAT-001..003, FR-CHAT-006)', () => {
  const sendMessage = vi.fn(async () => {});
  const stop = vi.fn(async () => {});
  const regenerate = vi.fn(async () => {});
  const clearError = vi.fn();

  beforeEach(() => {
    sendMessage.mockClear();
    stop.mockClear();
    regenerate.mockClear();
    clearError.mockClear();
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
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('renders multilingual starter chips, submits Hinglish message, supports Stop/Retry, and avoids XSS', async () => {
    const xssPayload = '<script>window.__chatPanelXss=true</script><img src=x onerror=alert(1) />';

    mockUseChat.mockReturnValue({
      messages: [],
      status: 'ready',
      error: undefined,
      sendMessage,
      stop,
      regenerate,
      clearError,
    });

    const { container, rerender } = renderPanel();
    expect(screen.getByText('AI Assistant')).toBeInTheDocument();
    expect(screen.getByText('Ask Planora to manage your tasks')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Kal shaam 6 baje milk lana add karo' }));
    await waitFor(() => {
      expect(sendMessage).toHaveBeenCalledWith({ text: 'Kal shaam 6 baje milk lana add karo' });
    });

    const input = screen.getByLabelText('Message AI task assistant');
    fireEvent.change(input, { target: { value: 'Show overdue tasks' } });
    fireEvent.submit(input.closest('form')!);
    await waitFor(() => {
      expect(sendMessage).toHaveBeenCalledWith({ text: 'Show overdue tasks' });
    });

    const streamingMessages: PlanoraChatUIMessage[] = [
      { id: 'u1', role: 'user', parts: [{ type: 'text', text: 'Hello' }] },
      { id: 'a1', role: 'assistant', parts: [{ type: 'text', text: xssPayload }] },
    ];
    mockUseChat.mockReturnValue({
      messages: streamingMessages,
      status: 'streaming',
      error: new Error(
        JSON.stringify({
          error: { code: 'PROVIDER_UNAVAILABLE', message: 'Temporary provider hiccup.' },
        }),
      ),
      sendMessage,
      stop,
      regenerate,
      clearError,
    });

    rerender(
      <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
        <ChatPanel />
      </SWRConfig>,
    );

    expect(screen.getByText('Thinking...')).toBeInTheDocument();
    expect(screen.getByText(xssPayload)).toBeInTheDocument();
    expect(container.querySelector('script')).toBeNull();
    expect((window as unknown as { __chatPanelXss?: boolean }).__chatPanelXss).toBeUndefined();

    fireEvent.click(screen.getByRole('button', { name: 'Stop' }));
    expect(stop).toHaveBeenCalledTimes(1);

    clearError.mockClear();
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(clearError).toHaveBeenCalledTimes(1);
    expect(regenerate).toHaveBeenCalledTimes(1);
  });

  it('renders ToolCallCard states (Running, Done, Confirmation required, Failed) and auto-refreshes tasks once per completed mutating tool', async () => {
    const onMutatingToolSuccess = vi.fn();

    const messagesWithTools: PlanoraChatUIMessage[] = [
      { id: 'u1', role: 'user', parts: [{ type: 'text', text: 'kal 5 baje milk lana add kar' }] },
      {
        id: 'a1',
        role: 'assistant',
        parts: [
          {
            type: 'dynamic-tool',
            toolName: 'createTask',
            toolCallId: 'tc-create-1',
            state: 'output-available',
            input: { title: 'Milk lana', dueDate: '2026-12-19T11:30:00.000Z' },
            output: {
              ok: true,
              data: { task: { id: 't-1', title: 'Milk lana', status: 'PENDING' } },
            },
          },
          {
            type: 'dynamic-tool',
            toolName: 'deleteTask',
            toolCallId: 'tc-del-1',
            state: 'output-available',
            input: { taskId: 't-2' },
            output: {
              ok: true,
              data: {
                status: 'confirmation_required',
                taskId: 't-2',
                title: 'Old note',
                summary: 'Confirmation required before deleting "Old note". Task was not deleted.',
              },
            },
          },
          {
            type: 'dynamic-tool',
            toolName: 'getAllTasks',
            toolCallId: 'tc-list-1',
            state: 'input-available',
            input: { status: 'pending' },
          },
          {
            type: 'dynamic-tool',
            toolName: 'updateTask',
            toolCallId: 'tc-upd-err',
            state: 'output-error',
            input: { taskId: 'bad-id' },
            errorText: 'Task not found.',
          },
          {
            type: 'text',
            text: 'Milk lana kal shaam 5 baje ke liye add kar diya hai.',
          },
        ],
      },
    ];

    mockUseChat.mockReturnValue({
      messages: messagesWithTools,
      status: 'ready',
      error: undefined,
      sendMessage,
      stop,
      regenerate,
      clearError,
    });

    const { rerender } = renderPanel(onMutatingToolSuccess);

    await waitFor(() => {
      expect(onMutatingToolSuccess).toHaveBeenCalledTimes(1);
    });

    // Re-rendering the same completed toolCallId does not trigger duplicate refreshes
    rerender(
      <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
        <ChatPanel onMutatingToolSuccess={onMutatingToolSuccess} />
      </SWRConfig>,
    );
    expect(onMutatingToolSuccess).toHaveBeenCalledTimes(1);

    expect(screen.getByTestId('tool-call-card-createTask')).toHaveTextContent('Done');
    expect(screen.getByTestId('tool-call-card-createTask')).toHaveTextContent('Task: "Milk lana"');
    expect(screen.getByTestId('tool-call-card-deleteTask')).toHaveTextContent(
      'Confirmation required',
    );
    expect(screen.getByTestId('tool-call-card-deleteTask')).toHaveTextContent(
      'Task was not deleted.',
    );
    expect(screen.getByTestId('tool-call-card-getAllTasks')).toHaveTextContent('Running...');
    expect(screen.getByTestId('tool-call-card-updateTask')).toHaveTextContent('Failed');
    expect(screen.getByTestId('tool-call-card-updateTask')).toHaveTextContent('Task not found.');
    expect(
      screen.getByText('Milk lana kal shaam 5 baje ke liye add kar diya hai.'),
    ).toBeInTheDocument();
  });

  it('does not auto-refresh when only read/confirmation/failed tools ran', async () => {
    const onMutatingToolSuccess = vi.fn();

    mockUseChat.mockReturnValue({
      messages: [
        { id: 'u1', role: 'user', parts: [{ type: 'text', text: 'List tasks' }] },
        {
          id: 'a1',
          role: 'assistant',
          parts: [
            {
              type: 'dynamic-tool',
              toolName: 'getPendingTasks',
              toolCallId: 'tc-pending-1',
              state: 'output-available',
              input: {},
              output: { ok: true, data: { count: 2, tasks: [] } },
            },
            {
              type: 'dynamic-tool',
              toolName: 'updateTask',
              toolCallId: 'tc-upd-fail',
              state: 'output-available',
              input: { taskId: 'missing' },
              output: { ok: false, error: { code: 'NOT_FOUND', message: 'Task not found' } },
            },
          ],
        },
      ] satisfies PlanoraChatUIMessage[],
      status: 'ready',
      error: undefined,
      sendMessage,
      stop,
      regenerate,
      clearError,
    });

    renderPanel(onMutatingToolSuccess);
    expect(screen.getByTestId('tool-call-card-getPendingTasks')).toHaveTextContent(
      '2 tasks returned',
    );
    expect(screen.getByTestId('tool-call-card-updateTask')).toHaveTextContent('Task not found');
    expect(onMutatingToolSuccess).not.toHaveBeenCalled();
  });

  it('renders ₹20 budget warning banner and ₹25 budget block banner while keeping Classic Tasks active', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(
            JSON.stringify(
              makeUsagePayload({
                spentInr: 20.5,
                remainingInr: 4.5,
                percentUsed: 82,
                status: 'WARNING',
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

    const { unmount } = renderPanel();
    expect(await screen.findByText(/80% budget warning:/i)).toBeInTheDocument();
    expect(screen.getByLabelText('Message AI task assistant')).not.toBeDisabled();
    unmount();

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

    renderPanel();

    expect(
      await screen.findByText(/Monthly ₹25 AI estimated budget reached \(100%\)/i),
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Message AI task assistant')).toBeDisabled();
  });

  it('shows fallback banner when onData receives data-model-fallback', () => {
    let capturedOnData: ((part: { type: string; data: unknown }) => void) | undefined;
    mockUseChat.mockImplementation(
      (opts: { onData?: (part: { type: string; data: unknown }) => void }) => {
        capturedOnData = opts.onData;
        return {
          messages: [],
          status: 'ready',
          error: undefined,
          sendMessage,
          stop,
          regenerate,
          clearError,
        };
      },
    );

    renderPanel();
    expect(capturedOnData).toBeDefined();

    fireEvent(window, new Event('focus'));
    capturedOnData!({
      type: 'data-model-fallback',
      data: {
        previousModel: 'gemini-free-fast',
        backupModel: 'gemini-free-fallback',
        reason: 'rate_limit',
      },
    });

    return waitFor(() => {
      expect(screen.getByText(/Model fallback active:/i)).toBeInTheDocument();
      expect(screen.getByText('gemini-free-fallback')).toBeInTheDocument();
    });
  });
});
