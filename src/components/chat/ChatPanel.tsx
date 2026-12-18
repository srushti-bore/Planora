'use client';

import { useChat } from '@ai-sdk/react';
import { DefaultChatTransport, getToolName, isToolUIPart } from 'ai';
import { useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import useSWR from 'swr';
import { Button } from '@/components/ui/Button';
import {
  MUTATING_TASK_TOOL_NAMES,
  parseToolOutputEnvelope,
  type BudgetWarningNotificationDto,
  type ModelFallbackNotificationDto,
  type PlanoraChatUIMessage,
} from '@/validation/chat.schema';
import type { UsageHistoryResponseDto } from '@/validation/usage.schema';
import { ToolCallCard } from './ToolCallCard';
import { USAGE_URL, fetchUsageHistory, parseChatClientError } from './usage-client';

interface ChatPanelProps {
  onMutatingToolSuccess?: () => void | Promise<void>;
  className?: string;
}

const STARTER_PROMPTS = [
  'Show my pending tasks',
  'Kal shaam 6 baje milk lana add karo',
  'आज के बचे हुए काम दिखाओ',
];

export function ChatPanel({ onMutatingToolSuccess, className = '' }: ChatPanelProps) {
  const [draft, setDraft] = useState('');
  const [fallbackNotice, setFallbackNotice] = useState<ModelFallbackNotificationDto | null>(null);
  const [streamBudgetWarning, setStreamBudgetWarning] =
    useState<BudgetWarningNotificationDto | null>(null);
  const seenMutatingToolCallIdsRef = useRef<Set<string>>(new Set());

  const { data: usageData, mutate: mutateUsage } = useSWR<UsageHistoryResponseDto>(
    USAGE_URL,
    fetchUsageHistory,
  );

  const transport = useMemo(
    () => new DefaultChatTransport<PlanoraChatUIMessage>({ api: '/api/chat' }),
    [],
  );

  const { messages, status, error, sendMessage, stop, regenerate, clearError } =
    useChat<PlanoraChatUIMessage>({
      transport,
      onData: (dataPart) => {
        if (dataPart.type === 'data-model-fallback') {
          setFallbackNotice(dataPart.data);
        } else if (dataPart.type === 'data-budget-warning') {
          setStreamBudgetWarning(dataPart.data);
        }
      },
      onFinish: ({ message }) => {
        void mutateUsage();
        if (!onMutatingToolSuccess) {
          return;
        }
        let hasNewMutation = false;
        for (const part of message.parts) {
          if (!isToolUIPart(part) || part.state !== 'output-available') {
            continue;
          }
          if (seenMutatingToolCallIdsRef.current.has(part.toolCallId)) {
            continue;
          }
          const toolName = getToolName(part);
          if (!MUTATING_TASK_TOOL_NAMES.has(toolName)) {
            continue;
          }
          const parsed = parseToolOutputEnvelope(part.output);
          if (parsed?.ok) {
            seenMutatingToolCallIdsRef.current.add(part.toolCallId);
            hasNewMutation = true;
          }
        }
        if (hasNewMutation) {
          void onMutatingToolSuccess();
        }
      },
      onError: () => {
        void mutateUsage();
      },
    });

  useEffect(() => {
    if (!onMutatingToolSuccess) {
      return;
    }
    let hasNewMutation = false;
    for (const message of messages) {
      if (message.role !== 'assistant') {
        continue;
      }
      for (const part of message.parts) {
        if (!isToolUIPart(part) || part.state !== 'output-available') {
          continue;
        }
        if (seenMutatingToolCallIdsRef.current.has(part.toolCallId)) {
          continue;
        }
        const toolName = getToolName(part);
        if (!MUTATING_TASK_TOOL_NAMES.has(toolName)) {
          continue;
        }
        const parsed = parseToolOutputEnvelope(part.output);
        if (parsed?.ok) {
          seenMutatingToolCallIdsRef.current.add(part.toolCallId);
          hasNewMutation = true;
        }
      }
    }
    if (hasNewMutation) {
      void onMutatingToolSuccess();
    }
  }, [messages, onMutatingToolSuccess]);

  const parsedError = parseChatClientError(error);
  const isStreaming = status === 'submitted' || status === 'streaming';
  const summary = usageData?.summary;
  const isBudgetBlocked = summary?.status === 'BLOCKED' || Boolean(parsedError?.isBudgetBlocked);
  const isBudgetWarning =
    !isBudgetBlocked && (summary?.status === 'WARNING' || streamBudgetWarning !== null);

  async function submitPrompt(promptText: string) {
    const trimmed = promptText.trim();
    if (!trimmed || isStreaming || isBudgetBlocked) {
      return;
    }
    setFallbackNotice(null);
    clearError();
    setDraft('');
    await sendMessage({ text: trimmed });
  }

  function handleFormSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void submitPrompt(draft);
  }

  function handleComposerKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      void submitPrompt(draft);
    }
  }

  const statusText = isBudgetBlocked
    ? 'Budget Blocked'
    : isStreaming
      ? 'Thinking...'
      : status === 'error'
        ? 'Unavailable'
        : 'Ready';

  return (
    <section
      aria-labelledby="chat-panel-heading"
      className={`flex min-w-0 flex-col rounded-[var(--radius-lg)] border border-[var(--border-color)] bg-[var(--card-bg)] p-4 shadow-[var(--shadow-card)] sm:p-5 ${className}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-color)] pb-3">
        <div className="min-w-0">
          <h2 id="chat-panel-heading" className="text-base font-semibold text-[var(--text-color)]">
            AI Assistant
          </h2>
          <p className="text-xs text-[var(--muted-color)]">
            English, Hinglish &amp; Hindi task management
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {summary ? (
            <span
              className="rounded-[var(--radius-pill)] border border-[var(--border-color)] bg-[var(--card-alt-bg)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--muted-color)]"
              title={summary.disclaimer}
            >
              Est. ₹{summary.spentInr.toFixed(2)} / ₹{summary.budgetInr}
            </span>
          ) : null}
          <span className="text-xs font-medium text-[var(--muted-color)]">{statusText}</span>
        </div>
      </div>

      {fallbackNotice ? (
        <div
          role="status"
          className="mt-3 rounded-[var(--radius-md)] border border-[var(--border-color)] bg-[var(--org-sky-bg)] px-3 py-2 text-xs text-[var(--org-sky-fg)]"
        >
          <strong>Model fallback active:</strong> Switched from{' '}
          <code>{fallbackNotice.previousModel}</code> to <code>{fallbackNotice.backupModel}</code> (
          {fallbackNotice.reason}).
        </div>
      ) : null}

      {isBudgetWarning ? (
        <div
          role="status"
          className="mt-3 rounded-[var(--radius-md)] border border-[var(--border-color)] bg-[var(--priority-medium-bg)] px-3 py-2 text-xs text-[var(--priority-medium-fg)]"
        >
          <strong>80% budget warning:</strong>{' '}
          {streamBudgetWarning?.message ??
            `Estimated AI spend reached ₹${summary?.spentInr.toFixed(2) ?? '20.00'} of ₹${summary?.budgetInr ?? 25} (${summary?.percentUsed.toFixed(0) ?? '80'}%).`}
        </div>
      ) : null}

      {isBudgetBlocked ? (
        <div
          role="alert"
          className="mt-3 rounded-[var(--radius-md)] border border-[var(--overdue-border)] bg-[var(--overdue-bg)] px-3 py-2.5 text-xs text-[var(--overdue-fg)]"
        >
          <p className="font-semibold">
            Monthly ₹{summary?.budgetInr ?? 25} AI estimated budget reached (100%).
          </p>
          <p className="mt-1">
            AI requests are paused until the next monthly reset. Classic task forms and lists
            continue working normally.
          </p>
        </div>
      ) : null}

      {parsedError && !isBudgetBlocked ? (
        <div
          role="alert"
          className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-md)] border border-[var(--overdue-border)] bg-[var(--overdue-bg)] px-3 py-2 text-xs text-[var(--overdue-fg)]"
        >
          <span className="min-w-0 flex-1 break-words">{parsedError.message}</span>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => {
              clearError();
              void regenerate();
            }}
          >
            Retry
          </Button>
        </div>
      ) : null}

      <div
        aria-live="polite"
        aria-label="Conversation messages"
        className="mt-3 flex max-h-[460px] min-h-[260px] flex-1 flex-col gap-3 overflow-y-auto rounded-[var(--radius-md)] border border-[var(--border-color)] bg-[var(--card-alt-bg)] p-3"
      >
        {messages.length === 0 ? (
          <div className="my-auto space-y-3 text-center">
            <div>
              <p className="text-sm font-medium text-[var(--text-color)]">
                Ask Planora to manage your tasks
              </p>
              <p className="mt-1 text-xs text-[var(--muted-color)]">
                Try natural commands in English, Hinglish, or Hindi.
              </p>
            </div>
            <div className="flex flex-wrap justify-center gap-1.5">
              {STARTER_PROMPTS.map((starter) => (
                <button
                  key={starter}
                  type="button"
                  disabled={isStreaming || isBudgetBlocked}
                  onClick={() => void submitPrompt(starter)}
                  className="min-h-[36px] cursor-pointer rounded-[var(--radius-pill)] border border-[var(--border-color)] bg-[var(--card-bg)] px-3 py-1 text-xs text-[var(--text-color)] transition hover:bg-[var(--page-bg)] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {starter}
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((msg) => {
            const isUser = msg.role === 'user';
            const hasVisiblePart = msg.parts.some(
              (part) => (part.type === 'text' && part.text.length > 0) || isToolUIPart(part),
            );
            return (
              <article
                key={msg.id}
                className={`rounded-[var(--radius-md)] border px-3 py-2.5 text-sm ${
                  isUser
                    ? 'ml-auto max-w-[88%] border-[var(--focus-ring)] bg-[var(--card-bg)] text-[var(--text-color)]'
                    : 'mr-auto w-full max-w-[96%] border-[var(--border-color)] bg-[var(--card-bg)] text-[var(--text-color)]'
                }`}
              >
                <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-[var(--muted-color)]">
                  {isUser ? 'You' : 'Planora AI'}
                </p>
                <div className="space-y-2">
                  {!hasVisiblePart && isStreaming ? (
                    <p className="text-xs text-[var(--muted-color)]">...</p>
                  ) : (
                    msg.parts.map((part, index) => {
                      if (part.type === 'text') {
                        if (!part.text) {
                          return null;
                        }
                        return (
                          <div
                            key={`${msg.id}-text-${index}`}
                            className="whitespace-pre-wrap break-words leading-relaxed"
                          >
                            {part.text}
                          </div>
                        );
                      }
                      if (isToolUIPart(part)) {
                        return <ToolCallCard key={part.toolCallId} part={part} />;
                      }
                      return null;
                    })
                  )}
                </div>
              </article>
            );
          })
        )}
      </div>

      <form onSubmit={handleFormSubmit} className="mt-3 flex flex-col gap-2.5">
        <label htmlFor="workspace-chat-input" className="sr-only">
          Message AI task assistant
        </label>
        <textarea
          id="workspace-chat-input"
          rows={2}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={handleComposerKeyDown}
          disabled={isBudgetBlocked}
          placeholder={
            isBudgetBlocked
              ? 'Monthly ₹25 AI budget reached — use Classic Tasks'
              : 'e.g. "Kal 5 baje milk lana add kar" or "Show overdue tasks"...'
          }
          className="w-full min-w-0 resize-y rounded-[var(--radius-md)] border border-[var(--border-color)] bg-[var(--input-bg)] px-3 py-2 text-sm text-[var(--text-color)] placeholder:text-[var(--muted-color)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)] disabled:opacity-60"
        />
        <div className="flex flex-wrap items-center justify-end gap-2">
          {isStreaming ? (
            <Button type="button" variant="secondary" size="sm" onClick={() => void stop()}>
              Stop
            </Button>
          ) : null}
          <Button
            type="submit"
            variant="primary"
            size="sm"
            disabled={!draft.trim() || isStreaming || isBudgetBlocked}
          >
            {isStreaming ? 'Sending...' : 'Send'}
          </Button>
        </div>
      </form>
    </section>
  );
}
