'use client';

import { useChat } from '@ai-sdk/react';
import { DefaultChatTransport, isToolUIPart } from 'ai';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from 'react';
import useSWR from 'swr';
import { Button } from '@/components/ui/Button';
import { appendTranscriptToDraft } from '@/lib/voice/speech-recognition';
import type { SpeechSynthesisLike, UtteranceFactory } from '@/lib/voice/speech-synthesis';
import type { SpeechRecognitionConstructorLike, VoiceCapabilities } from '@/lib/voice/types';
import { useSpeechPlayback } from '@/lib/voice/use-speech-playback';
import { useVoicePreferences } from '@/lib/voice/voice-preferences';
import {
  extractMessageText,
  type BudgetWarningNotificationDto,
  type ModelFallbackNotificationDto,
  type PlanoraChatUIMessage,
} from '@/validation/chat.schema';
import type { PendingActionDto } from '@/validation/confirmation.schema';
import type { ConversationDto } from '@/validation/conversation.schema';
import type { ToolCallLogDto } from '@/validation/trace.schema';
import type { UsageHistoryResponseDto } from '@/validation/usage.schema';
import {
  buildConfirmationsUrl,
  cancelPendingAction,
  confirmPendingAction,
  fetchConfirmations,
} from './confirmation-client';
import { ConversationSidebar } from './ConversationSidebar';
import {
  ACTIVE_CONVERSATION_STORAGE_KEY,
  CONVERSATIONS_URL,
  createConversation,
  deleteConversation,
  fetchConversationDetail,
  fetchConversations,
  hasNewSuccessfulMutatingTool,
  renameConversation,
  toPlanoraChatUIMessages,
} from './conversation-client';
import { ToolCallCard } from './ToolCallCard';
import { buildTracesUrl, fetchTraces } from './trace-client';
import { TracePanel } from './TracePanel';
import { USAGE_URL, fetchUsageHistory, parseChatClientError } from './usage-client';
import { VoiceButton } from './VoiceButton';

interface ChatPanelProps {
  onMutatingToolSuccess?: () => void | Promise<void>;
  className?: string;
  voiceCapabilitiesOverride?: VoiceCapabilities;
  recognitionConstructorOverride?: SpeechRecognitionConstructorLike | null;
  synthesisOverride?: SpeechSynthesisLike | null;
  utteranceFactory?: UtteranceFactory;
}

const STARTER_PROMPTS = [
  'Show my pending tasks',
  'Kal shaam 6 baje milk lana add karo',
  'आज के बचे हुए काम दिखाओ',
];

function persistActiveConversationId(id: string | null) {
  try {
    if (typeof window === 'undefined') {
      return;
    }
    if (id) {
      window.localStorage.setItem(ACTIVE_CONVERSATION_STORAGE_KEY, id);
    } else {
      window.localStorage.removeItem(ACTIVE_CONVERSATION_STORAGE_KEY);
    }
  } catch {
    // Ignore storage quota or sandbox restrictions
  }
}

export function ChatPanel({
  onMutatingToolSuccess,
  className = '',
  voiceCapabilitiesOverride,
  recognitionConstructorOverride,
  synthesisOverride,
  utteranceFactory,
}: ChatPanelProps) {
  const [draft, setDraft] = useState('');
  const draftRef = useRef('');
  const [fallbackNotice, setFallbackNotice] = useState<ModelFallbackNotificationDto | null>(null);
  const [streamBudgetWarning, setStreamBudgetWarning] =
    useState<BudgetWarningNotificationDto | null>(null);

  const { preferences: voicePrefs, updatePreferences: updateVoicePrefs } = useVoicePreferences();
  const voicePrefsRef = useRef(voicePrefs);

  useEffect(() => {
    draftRef.current = draft;
  }, [draft]);

  useEffect(() => {
    voicePrefsRef.current = voicePrefs;
  }, [voicePrefs]);

  const {
    isSupported: ttsSupported,
    synthesisState,
    activeMessageId: speakingMessageId,
    error: ttsError,
    speakMessage,
    stopSpeaking,
    clearError: clearTtsError,
  } = useSpeechPlayback({ synthesisOverride, utteranceFactory });

  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const activeConversationIdRef = useRef<string | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [traceOpen, setTraceOpen] = useState(false);
  const [conversationError, setConversationError] = useState<string | null>(null);
  const [isLoadingHistory, setIsLoadingHistory] = useState(false);
  const hasInitializedRef = useRef(false);
  const seenMutatingToolCallIdsRef = useRef<Set<string>>(new Set());
  const isSubmittingRef = useRef(false);
  const loadConversationRef = useRef<((id: string) => Promise<void>) | null>(null);

  const updateActiveConversation = useCallback((id: string | null) => {
    activeConversationIdRef.current = id;
    setActiveConversationId(id);
    persistActiveConversationId(id);
  }, []);

  const { data: usageData, mutate: mutateUsage } = useSWR<UsageHistoryResponseDto>(
    USAGE_URL,
    fetchUsageHistory,
  );

  const confirmationsUrl = buildConfirmationsUrl(activeConversationId);
  const { data: pendingActions = [], mutate: mutateConfirmations } = useSWR<PendingActionDto[]>(
    confirmationsUrl,
    fetchConfirmations,
  );

  const confirmationsById = useMemo(() => {
    const map = new Map<string, PendingActionDto>();
    for (const action of pendingActions) {
      map.set(action.id, action);
    }
    return map;
  }, [pendingActions]);

  const tracesUrl = traceOpen ? buildTracesUrl(activeConversationId) : null;
  const {
    data: traces = [],
    isLoading: isTracesLoading,
    error: tracesError,
    mutate: mutateTraces,
  } = useSWR<ToolCallLogDto[]>(tracesUrl, fetchTraces);

  const transport = useMemo(
    () =>
      new DefaultChatTransport<PlanoraChatUIMessage>({
        api: '/api/chat',
        body: activeConversationId ? { conversationId: activeConversationId } : {},
      }),
    [activeConversationId],
  );

  const {
    data: conversations = [],
    isLoading: isConversationsLoading,
    mutate: mutateConversations,
  } = useSWR<ConversationDto[]>(CONVERSATIONS_URL, fetchConversations, {
    onSuccess: (items) => {
      if (hasInitializedRef.current || items.length === 0) {
        return;
      }
      hasInitializedRef.current = true;
      let storedId: string | null = null;
      try {
        storedId =
          typeof window !== 'undefined'
            ? window.localStorage.getItem(ACTIVE_CONVERSATION_STORAGE_KEY)
            : null;
      } catch {
        storedId = null;
      }
      const target = (storedId ? items.find((c) => c.id === storedId) : undefined) ?? items[0];
      if (target) {
        void loadConversationRef.current?.(target.id);
      }
    },
  });

  const { messages, status, error, sendMessage, setMessages, stop, regenerate, clearError } =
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
        void mutateConversations();
        void mutateConfirmations();
        if (traceOpen) {
          void mutateTraces();
        }
        if (
          onMutatingToolSuccess &&
          hasNewSuccessfulMutatingTool([message], seenMutatingToolCallIdsRef.current)
        ) {
          void onMutatingToolSuccess();
        }
        if (voicePrefsRef.current.autoSpeak) {
          const replyText = extractMessageText({
            parts: message.parts as Array<Record<string, unknown>>,
          });
          if (replyText) {
            speakMessage(message.id, replyText, voicePrefsRef.current.language);
          }
        }
      },
      onError: () => {
        void mutateUsage();
        void mutateConversations();
        void mutateConfirmations();
        if (traceOpen) {
          void mutateTraces();
        }
      },
    });

  useEffect(() => {
    if (
      onMutatingToolSuccess &&
      hasNewSuccessfulMutatingTool(messages, seenMutatingToolCallIdsRef.current)
    ) {
      void onMutatingToolSuccess();
    }
  }, [messages, onMutatingToolSuccess]);

  const loadConversation = useCallback(
    async (id: string) => {
      stopSpeaking();
      setConversationError(null);
      setFallbackNotice(null);
      clearError();
      setIsLoadingHistory(true);
      try {
        const detail = await fetchConversationDetail(id);
        const restored = toPlanoraChatUIMessages(detail.messages);
        // Mark historical mutating tool results as already processed so loading history does not trigger duplicate task refreshes
        const existingSeen = new Set<string>();
        hasNewSuccessfulMutatingTool(restored, existingSeen);
        seenMutatingToolCallIdsRef.current = existingSeen;
        setMessages?.(restored);
        updateActiveConversation(detail.conversation.id);
      } catch (err) {
        setConversationError(err instanceof Error ? err.message : 'Unable to load conversation.');
        updateActiveConversation(null);
      } finally {
        setIsLoadingHistory(false);
      }
    },
    [clearError, setMessages, stopSpeaking, updateActiveConversation],
  );

  useEffect(() => {
    loadConversationRef.current = loadConversation;
  }, [loadConversation]);

  async function handleCreateConversation() {
    stopSpeaking();
    setConversationError(null);
    setFallbackNotice(null);
    clearError();
    try {
      const created = await createConversation();
      seenMutatingToolCallIdsRef.current = new Set();
      setMessages?.([]);
      if (created) {
        updateActiveConversation(created.id);
      } else {
        updateActiveConversation(null);
      }
      await mutateConversations();
    } catch (err) {
      setConversationError(
        err instanceof Error ? err.message : 'Unable to start a new conversation.',
      );
    }
  }

  async function handleSelectConversation(id: string) {
    await loadConversation(id);
  }

  async function handleRenameConversation(id: string, title: string) {
    await renameConversation(id, title);
    await mutateConversations();
  }

  async function handleDeleteConversation(id: string) {
    await deleteConversation(id);
    const updatedList = await mutateConversations();
    if (activeConversationIdRef.current === id) {
      seenMutatingToolCallIdsRef.current = new Set();
      const next = (updatedList ?? []).find((c) => c.id !== id) ?? null;
      if (next) {
        await loadConversation(next.id);
      } else {
        setMessages?.([]);
        updateActiveConversation(null);
      }
    }
  }

  async function handleConfirmAction(id: string) {
    const result = await confirmPendingAction(id);
    void mutateConfirmations();
    if (onMutatingToolSuccess) {
      void onMutatingToolSuccess();
    }
    return result;
  }

  async function handleCancelAction(id: string) {
    const result = await cancelPendingAction(id);
    void mutateConfirmations();
    return result;
  }

  const parsedError = parseChatClientError(error);
  const isStreaming = status === 'submitted' || status === 'streaming';
  const summary = usageData?.summary;
  const isBudgetBlocked = summary?.status === 'BLOCKED' || Boolean(parsedError?.isBudgetBlocked);
  const isBudgetWarning =
    !isBudgetBlocked && (summary?.status === 'WARNING' || streamBudgetWarning !== null);

  async function submitPrompt(promptText: string) {
    const trimmed = promptText.trim();
    if (!trimmed || isSubmittingRef.current || isStreaming || isBudgetBlocked || isLoadingHistory) {
      return;
    }

    isSubmittingRef.current = true;
    try {
      stopSpeaking();
      setConversationError(null);
      setFallbackNotice(null);
      clearError();

      let targetConversationId = activeConversationIdRef.current;
      if (!targetConversationId) {
        try {
          const created = await createConversation();
          if (created?.id) {
            targetConversationId = created.id;
            updateActiveConversation(created.id);
            void mutateConversations();
          }
        } catch (err) {
          setConversationError(
            err instanceof Error ? err.message : 'Unable to create conversation.',
          );
          return;
        }
      }

      // Preserve any voice transcript appended while createConversation() was in flight (FIND-7-07)
      const currentDraft = draftRef.current;
      const remainingDraft = currentDraft.startsWith(promptText)
        ? currentDraft.slice(promptText.length).trimStart()
        : currentDraft === trimmed
          ? ''
          : currentDraft.replace(trimmed, '').trimStart();
      draftRef.current = remainingDraft;
      setDraft(remainingDraft);
      if (targetConversationId) {
        await sendMessage({ text: trimmed }, { body: { conversationId: targetConversationId } });
      } else {
        await sendMessage({ text: trimmed });
      }
    } finally {
      isSubmittingRef.current = false;
    }
  }

  function handleFormSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void submitPrompt(draft);
  }

  function handleVoiceTranscript(transcript: string) {
    const nextDraft = appendTranscriptToDraft(draftRef.current, transcript);
    draftRef.current = nextDraft;
    setDraft(nextDraft);

    if (
      voicePrefsRef.current.autoSend &&
      nextDraft.trim() &&
      !isSubmittingRef.current &&
      !isStreaming &&
      !isBudgetBlocked &&
      !isLoadingHistory
    ) {
      void submitPrompt(nextDraft);
    }
  }

  function handleComposerKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      void submitPrompt(draft);
    }
  }

  const activeConversation = conversations.find((c) => c.id === activeConversationId) ?? null;

  const statusText = isBudgetBlocked
    ? 'Budget Blocked'
    : isLoadingHistory
      ? 'Loading...'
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
          <p className="truncate text-xs text-[var(--muted-color)]">
            {activeConversation?.title
              ? activeConversation.title
              : 'English, Hinglish & Hindi task management'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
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

      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            aria-expanded={sidebarOpen}
            onClick={() => setSidebarOpen((open) => !open)}
          >
            {sidebarOpen ? 'Hide history' : `History (${conversations.length})`}
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            aria-expanded={traceOpen}
            onClick={() => setTraceOpen((open) => !open)}
          >
            {traceOpen ? 'Hide trace' : 'Trace'}
          </Button>
        </div>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          disabled={isStreaming || isLoadingHistory}
          onClick={() => void handleCreateConversation()}
        >
          + New chat
        </Button>
      </div>

      {sidebarOpen ? (
        <ConversationSidebar
          conversations={conversations}
          activeConversationId={activeConversationId}
          isLoading={isConversationsLoading}
          isBusy={isStreaming || isLoadingHistory}
          errorMessage={conversationError}
          onSelectConversation={handleSelectConversation}
          onCreateConversation={handleCreateConversation}
          onRenameConversation={handleRenameConversation}
          onDeleteConversation={handleDeleteConversation}
          onClose={() => setSidebarOpen(false)}
        />
      ) : null}

      {traceOpen ? (
        <TracePanel
          traces={traces}
          isLoading={isTracesLoading}
          errorMessage={tracesError instanceof Error ? tracesError.message : null}
          usageSummary={summary}
          usageRecords={usageData?.records}
          onRefresh={() => void mutateTraces()}
          onClose={() => setTraceOpen(false)}
        />
      ) : null}

      {!sidebarOpen && conversationError ? (
        <div
          role="alert"
          className="mt-3 rounded-[var(--radius-md)] border border-[var(--overdue-border)] bg-[var(--overdue-bg)] px-3 py-2 text-xs text-[var(--overdue-fg)]"
        >
          {conversationError}
        </div>
      ) : null}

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
                  disabled={isStreaming || isBudgetBlocked || isLoadingHistory}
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
            const readableReplyText = !isUser
              ? extractMessageText({ parts: msg.parts as Array<Record<string, unknown>> })
              : '';
            const isSpeakingThisMessage =
              !isUser && synthesisState === 'speaking' && speakingMessageId === msg.id;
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
                <div className="mb-1 flex items-center justify-between gap-2">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--muted-color)]">
                    {isUser ? 'You' : 'Planora AI'}
                  </p>
                  {!isUser && ttsSupported && readableReplyText ? (
                    <button
                      type="button"
                      aria-pressed={isSpeakingThisMessage}
                      aria-label={
                        isSpeakingThisMessage
                          ? 'Stop speaking assistant reply'
                          : 'Listen to assistant reply'
                      }
                      onClick={() => {
                        if (isSpeakingThisMessage) {
                          stopSpeaking();
                        } else {
                          speakMessage(msg.id, readableReplyText, voicePrefs.language);
                        }
                      }}
                      className="inline-flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center rounded-[var(--radius-pill)] border border-[var(--border-color)] bg-[var(--card-alt-bg)] px-3 py-1 text-[11px] font-medium text-[var(--text-color)] transition hover:bg-[var(--page-bg)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)] sm:min-h-[32px]"
                    >
                      {isSpeakingThisMessage ? 'Stop audio' : 'Listen'}
                    </button>
                  ) : null}
                </div>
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
                        return (
                          <ToolCallCard
                            key={part.toolCallId}
                            part={part}
                            confirmationsById={confirmationsById}
                            onConfirmAction={handleConfirmAction}
                            onCancelAction={handleCancelAction}
                          />
                        );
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

      {ttsError ? (
        <div
          role="alert"
          data-testid="tts-error-banner"
          className="mt-2 flex items-center justify-between gap-2 rounded-[var(--radius-sm)] border border-[var(--overdue-border)] bg-[var(--overdue-bg)] px-2.5 py-1.5 text-xs text-[var(--overdue-fg)]"
        >
          <span>{ttsError.message}</span>
          <button
            type="button"
            onClick={clearTtsError}
            className="cursor-pointer text-[11px] font-medium underline"
          >
            Dismiss
          </button>
        </div>
      ) : null}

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
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <VoiceButton
              language={voicePrefs.language}
              listeningMode={voicePrefs.listeningMode}
              disabled={isStreaming || isBudgetBlocked || isLoadingHistory}
              disabledReason={
                isBudgetBlocked ? 'Monthly ₹25 AI budget reached — use Classic Tasks' : undefined
              }
              capabilitiesOverride={voiceCapabilitiesOverride}
              recognitionConstructorOverride={recognitionConstructorOverride}
              onBeforeStartListening={stopSpeaking}
              onFinalTranscript={handleVoiceTranscript}
              onLanguageChange={(nextLanguage) => updateVoicePrefs({ language: nextLanguage })}
            />
          </div>
          <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">
            {isStreaming ? (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => {
                  stopSpeaking();
                  void stop();
                }}
              >
                Stop
              </Button>
            ) : null}
            <Button
              type="submit"
              variant="primary"
              size="sm"
              className="min-h-[44px] sm:min-h-[36px]"
              disabled={!draft.trim() || isStreaming || isBudgetBlocked || isLoadingHistory}
            >
              {isStreaming ? 'Sending...' : 'Send'}
            </Button>
          </div>
        </div>
      </form>
    </section>
  );
}
