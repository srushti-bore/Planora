'use client';

import { useChat } from '@ai-sdk/react';
import { DefaultChatTransport } from 'ai';
import Link from 'next/link';
import { useMemo, useState, type FormEvent } from 'react';
import useSWR from 'swr';
import { AtmosphericScene } from '@/components/ui/AtmosphericScene';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { formatDateInTimeZone, getTimePeriodMetadata, type TimePeriod } from '@/lib/dates';
import type {
  BudgetWarningNotificationDto,
  ModelFallbackNotificationDto,
  PlanoraChatUIMessage,
} from '@/validation/chat.schema';
import type { UsageHistoryResponseDto } from '@/validation/usage.schema';
import {
  USAGE_URL,
  deleteAllUsageRecords,
  deleteUsageRecord,
  fetchUsageHistory,
  parseChatClientError,
} from './usage-client';

interface ChatTestWorkspaceProps {
  initialPeriod: TimePeriod;
  timeZone: string;
}

function getMessageTextParts(message: PlanoraChatUIMessage): string {
  const texts: string[] = [];
  for (const part of message.parts) {
    if (part.type === 'text') {
      texts.push(part.text);
    }
  }
  return texts.join('');
}

export function ChatTestWorkspace({ initialPeriod, timeZone }: ChatTestWorkspaceProps) {
  const periodMeta = getTimePeriodMetadata(initialPeriod);
  const [draft, setDraft] = useState('');
  const [fallbackNotice, setFallbackNotice] = useState<ModelFallbackNotificationDto | null>(null);
  const [streamBudgetWarning, setStreamBudgetWarning] =
    useState<BudgetWarningNotificationDto | null>(null);
  const [usageActionError, setUsageActionError] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [confirmDeleteAllOpen, setConfirmDeleteAllOpen] = useState(false);
  const [isDeletingAll, setIsDeletingAll] = useState(false);

  const {
    data: usageData,
    error: usageLoadError,
    isLoading: isUsageLoading,
    mutate: mutateUsage,
  } = useSWR<UsageHistoryResponseDto>(USAGE_URL, fetchUsageHistory);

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
      onFinish: () => {
        void mutateUsage();
      },
      onError: () => {
        void mutateUsage();
      },
    });

  const parsedError = parseChatClientError(error);
  const isStreaming = status === 'submitted' || status === 'streaming';
  const summary = usageData?.summary;
  const isBudgetBlocked = summary?.status === 'BLOCKED' || Boolean(parsedError?.isBudgetBlocked);
  const isBudgetWarning =
    !isBudgetBlocked && (summary?.status === 'WARNING' || streamBudgetWarning !== null);

  async function handleSend(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = draft.trim();
    if (!trimmed || isStreaming || isBudgetBlocked) {
      return;
    }
    setFallbackNotice(null);
    clearError();
    setDraft('');
    await sendMessage({ text: trimmed });
  }

  async function handleDeleteOne(id: string) {
    setUsageActionError(null);
    setDeletingId(id);
    try {
      await deleteUsageRecord(id);
      await mutateUsage();
    } catch (err) {
      setUsageActionError(err instanceof Error ? err.message : 'Failed to delete usage record.');
    } finally {
      setDeletingId(null);
    }
  }

  async function handleConfirmDeleteAll() {
    setUsageActionError(null);
    setIsDeletingAll(true);
    try {
      await deleteAllUsageRecords();
      setConfirmDeleteAllOpen(false);
      setStreamBudgetWarning(null);
      await mutateUsage();
    } catch (err) {
      setUsageActionError(
        err instanceof Error ? err.message : 'Failed to delete all usage records.',
      );
    } finally {
      setIsDeletingAll(false);
    }
  }

  return (
    <div
      data-period={initialPeriod}
      className="min-h-screen overflow-x-hidden bg-[var(--page-bg)] text-[var(--text-color)]"
    >
      <header className="relative overflow-hidden border-b border-[var(--border-color)] px-4 pb-12 pt-8 sm:px-6">
        <AtmosphericScene period={initialPeriod} />
        <div className="relative z-10 mx-auto max-w-5xl">
          <div className="rounded-[var(--radius-lg)] border border-[var(--border-color)] bg-[var(--card-bg)] p-4 shadow-[var(--shadow-card)] sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-semibold uppercase tracking-wide text-[var(--muted-color)]">
                  {periodMeta.emoji} Phase 2 Streaming Test Surface
                </p>
                <h1 className="mt-1 text-xl font-bold tracking-tight text-[var(--text-color)] sm:text-2xl">
                  Planora AI Chat Test
                </h1>
                <p className="mt-1 text-sm text-[var(--muted-color)]">
                  Streaming Gemini chat without task tools. Classic Tasks remains untouched at{' '}
                  <code className="rounded bg-[var(--card-alt-bg)] px-1.5 py-0.5 text-xs">/</code>.
                </p>
              </div>
              <Link
                href="/"
                className="inline-flex min-h-[44px] items-center justify-center rounded-[var(--radius-md)] border border-[var(--border-color)] bg-[var(--card-alt-bg)] px-4 py-2 text-sm font-medium text-[var(--text-color)] transition hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
              >
                ← Classic Tasks
              </Link>
            </div>
          </div>
        </div>
      </header>

      <main className="relative z-10 mx-auto -mt-6 grid max-w-5xl gap-6 px-4 pb-12 sm:px-6 lg:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]">
        {/* Chat Stream Card */}
        <section
          aria-label="Streaming AI chat"
          className="flex min-w-0 flex-col rounded-[var(--radius-lg)] border border-[var(--border-color)] bg-[var(--card-bg)] p-4 shadow-[var(--shadow-card)] sm:p-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-color)] pb-3">
            <h2 className="text-base font-semibold text-[var(--text-color)]">
              Gemini Conversation
            </h2>
            <span className="text-xs font-medium text-[var(--muted-color)]">
              Status:{' '}
              {isBudgetBlocked
                ? 'Budget Blocked'
                : isStreaming
                  ? 'Streaming...'
                  : status === 'error'
                    ? 'Error'
                    : 'Ready'}
            </span>
          </div>

          {fallbackNotice ? (
            <div
              role="status"
              className="mt-4 rounded-[var(--radius-md)] border border-[var(--border-color)] bg-[var(--org-sky-bg)] px-3 py-2.5 text-sm text-[var(--org-sky-fg)]"
            >
              <strong>Model fallback active:</strong> Switched from{' '}
              <code>{fallbackNotice.previousModel}</code> to{' '}
              <code>{fallbackNotice.backupModel}</code> ({fallbackNotice.reason}).
            </div>
          ) : null}

          {isBudgetWarning ? (
            <div
              role="status"
              className="mt-4 rounded-[var(--radius-md)] border border-[var(--border-color)] bg-[var(--priority-medium-bg)] px-3 py-2.5 text-sm text-[var(--priority-medium-fg)]"
            >
              <strong>80% budget warning:</strong>{' '}
              {streamBudgetWarning?.message ??
                `Estimated AI spend reached ₹${summary?.spentInr.toFixed(2) ?? '20.00'} of ₹${summary?.budgetInr ?? 25} (${summary?.percentUsed.toFixed(0) ?? '80'}%).`}
            </div>
          ) : null}

          {isBudgetBlocked ? (
            <div
              role="alert"
              className="mt-4 rounded-[var(--radius-md)] border border-[var(--overdue-border)] bg-[var(--overdue-bg)] px-3 py-3 text-sm text-[var(--overdue-fg)]"
            >
              <p className="font-semibold">
                Monthly ₹{summary?.budgetInr ?? 25} AI estimated budget reached (100%).
              </p>
              <p className="mt-1">
                Further AI requests are blocked until the next monthly reset.{' '}
                <Link href="/" className="underline">
                  Classic Tasks at /
                </Link>{' '}
                continue working normally.
              </p>
            </div>
          ) : null}

          {parsedError && !isBudgetBlocked ? (
            <div
              role="alert"
              className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-md)] border border-[var(--overdue-border)] bg-[var(--overdue-bg)] px-3 py-2.5 text-sm text-[var(--overdue-fg)]"
            >
              <span>{parsedError.message}</span>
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
            className="mt-4 flex min-h-[260px] flex-1 flex-col gap-3 overflow-y-auto rounded-[var(--radius-md)] border border-[var(--border-color)] bg-[var(--card-alt-bg)] p-3"
          >
            {messages.length === 0 ? (
              <div className="my-auto text-center text-sm text-[var(--muted-color)]">
                <p className="font-medium text-[var(--text-color)]">No messages yet.</p>
                <p className="mt-1">
                  Try asking in English, Hinglish, or Hindi. Task tools are not active in Phase 2.
                </p>
              </div>
            ) : (
              messages.map((msg) => {
                const text = getMessageTextParts(msg);
                const isUser = msg.role === 'user';
                return (
                  <article
                    key={msg.id}
                    className={`rounded-[var(--radius-md)] border px-3 py-2.5 text-sm whitespace-pre-wrap break-words ${
                      isUser
                        ? 'ml-auto max-w-[85%] border-[var(--focus-ring)] bg-[var(--card-bg)] text-[var(--text-color)]'
                        : 'mr-auto max-w-[92%] border-[var(--border-color)] bg-[var(--card-bg)] text-[var(--text-color)]'
                    }`}
                  >
                    <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-[var(--muted-color)]">
                      {isUser ? 'You' : 'Planora AI'}
                    </p>
                    <div>{text || (isStreaming ? '...' : '')}</div>
                  </article>
                );
              })
            )}
          </div>

          <form onSubmit={handleSend} className="mt-4 flex flex-col gap-3">
            <label htmlFor="chat-test-input" className="sr-only">
              Message Planora AI
            </label>
            <textarea
              id="chat-test-input"
              rows={3}
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              disabled={isBudgetBlocked}
              placeholder={
                isBudgetBlocked
                  ? 'Monthly ₹25 AI budget reached — Classic Tasks remain active at /'
                  : 'Ask Planora AI (e.g., "Help me organize my afternoon")...'
              }
              className="w-full min-w-0 rounded-[var(--radius-md)] border border-[var(--border-color)] bg-[var(--input-bg)] px-3 py-2 text-sm text-[var(--text-color)] placeholder:text-[var(--muted-color)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)] disabled:opacity-60"
            />
            <div className="flex flex-wrap items-center justify-end gap-2">
              {isStreaming ? (
                <Button type="button" variant="secondary" onClick={() => void stop()}>
                  Stop
                </Button>
              ) : null}
              <Button
                type="submit"
                variant="primary"
                disabled={!draft.trim() || isStreaming || isBudgetBlocked}
              >
                {isStreaming ? 'Sending...' : 'Send'}
              </Button>
            </div>
          </form>
        </section>

        {/* Usage & Budget Panel */}
        <section
          aria-label="AI usage and budget history"
          className="flex min-w-0 flex-col rounded-[var(--radius-lg)] border border-[var(--border-color)] bg-[var(--card-bg)] p-4 shadow-[var(--shadow-card)] sm:p-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-color)] pb-3">
            <h2 className="text-base font-semibold text-[var(--text-color)]">
              Estimated AI Budget
            </h2>
            <Button
              type="button"
              variant="danger"
              size="sm"
              disabled={!usageData || usageData.records.length === 0 || isDeletingAll}
              onClick={() => {
                setUsageActionError(null);
                setConfirmDeleteAllOpen(true);
              }}
            >
              Delete all
            </Button>
          </div>

          {isUsageLoading ? (
            <p className="mt-4 text-sm text-[var(--muted-color)]">Loading usage summary...</p>
          ) : usageLoadError ? (
            <div role="alert" className="mt-4 text-sm text-[var(--overdue-fg)]">
              Unable to load usage summary.
            </div>
          ) : summary ? (
            <div className="mt-4 space-y-2 rounded-[var(--radius-md)] border border-[var(--border-color)] bg-[var(--card-alt-bg)] p-3 text-sm">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[var(--muted-color)]">Month ({summary.monthKey})</span>
                <span className="font-semibold text-[var(--text-color)]">
                  ₹{summary.spentInr.toFixed(4)} / ₹{summary.budgetInr}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[var(--muted-color)]">Remaining</span>
                <span className="font-medium text-[var(--text-color)]">
                  ₹{summary.remainingInr.toFixed(4)} ({summary.status})
                </span>
              </div>
              <p className="text-xs text-[var(--muted-color)]">
                Resets: {formatDateInTimeZone(new Date(summary.resetsAt), timeZone)}
              </p>
              <p className="text-xs leading-relaxed text-[var(--muted-color)]">
                {summary.disclaimer}
              </p>
            </div>
          ) : null}

          {usageActionError ? (
            <p role="alert" className="mt-3 text-sm text-[var(--overdue-fg)]">
              {usageActionError}
            </p>
          ) : null}

          <div className="mt-4 flex-1">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--muted-color)]">
              Usage History
            </h3>
            {!usageData || usageData.records.length === 0 ? (
              <p className="mt-2 text-sm text-[var(--muted-color)]">
                No AI usage records recorded yet.
              </p>
            ) : (
              <ul className="mt-2 space-y-2">
                {usageData.records.map((record) => (
                  <li
                    key={record.id}
                    className="flex items-start justify-between gap-3 rounded-[var(--radius-md)] border border-[var(--border-color)] bg-[var(--card-alt-bg)] p-2.5 text-xs"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <p className="truncate font-semibold text-[var(--text-color)]">
                        {record.modelId} ({record.modelRole})
                      </p>
                      <p className="text-[var(--muted-color)]">
                        {formatDateInTimeZone(new Date(record.createdAt), timeZone)}
                      </p>
                      <p className="text-[var(--muted-color)]">
                        {record.totalTokens} tokens · ₹{record.estimatedCostInr} · {record.status}
                      </p>
                    </div>
                    <Button
                      type="button"
                      variant="danger"
                      size="sm"
                      disabled={deletingId === record.id}
                      onClick={() => void handleDeleteOne(record.id)}
                      aria-label={`Delete usage record ${record.id}`}
                    >
                      {deletingId === record.id ? 'Deleting...' : 'Delete'}
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      </main>

      <ConfirmDialog
        open={confirmDeleteAllOpen}
        title="Delete all usage history?"
        description="This permanently removes all finalized AI usage history records for your workspace."
        confirmLabel="Delete all"
        busyLabel="Deleting..."
        isBusy={isDeletingAll}
        errorMessage={usageActionError}
        onCancel={() => setConfirmDeleteAllOpen(false)}
        onConfirm={() => void handleConfirmDeleteAll()}
      />
    </div>
  );
}
