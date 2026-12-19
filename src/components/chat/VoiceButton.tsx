'use client';

import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent,
  type PointerEvent,
} from 'react';
import { Button } from '@/components/ui/Button';
import {
  createSpeechRecognitionController,
  getServerVoiceCapabilitiesSnapshot,
  getVoiceCapabilitiesSnapshot,
  type SpeechRecognitionController,
} from '@/lib/voice/speech-recognition';
import {
  VOICE_LANGUAGE_OPTIONS,
  type SpeechRecognitionConstructorLike,
  type VoiceCapabilities,
  type VoiceError,
  type VoiceLanguage,
  type VoiceListeningMode,
  type VoiceRecognitionState,
} from '@/lib/voice/types';

interface VoiceButtonProps {
  language: VoiceLanguage;
  listeningMode: VoiceListeningMode;
  disabled?: boolean;
  disabledReason?: string;
  capabilitiesOverride?: VoiceCapabilities;
  recognitionConstructorOverride?: SpeechRecognitionConstructorLike | null;
  onBeforeStartListening?: () => void;
  onFinalTranscript: (transcript: string, language: VoiceLanguage) => void;
  onLanguageChange?: (language: VoiceLanguage) => void;
}

const subscribeNoop = () => () => {};
const HOLD_THRESHOLD_MS = 250;

function getNextLanguage(current: VoiceLanguage): VoiceLanguage {
  return current === 'en-IN' ? 'hi-IN' : 'en-IN';
}

export function VoiceButton({
  language,
  listeningMode,
  disabled = false,
  disabledReason,
  capabilitiesOverride,
  recognitionConstructorOverride,
  onBeforeStartListening,
  onFinalTranscript,
  onLanguageChange,
}: VoiceButtonProps) {
  const detectedCapabilities = useSyncExternalStore<Readonly<VoiceCapabilities>>(
    subscribeNoop,
    () => getVoiceCapabilitiesSnapshot(),
    getServerVoiceCapabilitiesSnapshot,
  );
  const capabilities = capabilitiesOverride ?? detectedCapabilities;

  const [recState, setRecState] = useState<VoiceRecognitionState>('idle');
  const [interimText, setInterimText] = useState('');
  const [lastCapturedNotice, setLastCapturedNotice] = useState(false);
  const [error, setError] = useState<VoiceError | null>(null);

  const controllerRef = useRef<SpeechRecognitionController | null>(null);
  const pointerDownStateRef = useRef<{ startedSession: boolean; downAt: number } | null>(null);
  const suppressClickUntilRef = useRef<number>(0);

  useEffect(() => {
    return () => {
      controllerRef.current?.dispose();
      controllerRef.current = null;
    };
  }, []);

  const isSupported = capabilities.speechRecognitionSupported;
  const isListeningOrPending =
    recState === 'requesting_permission' || recState === 'listening' || recState === 'processing';
  const isMicActive = recState === 'requesting_permission' || recState === 'listening';

  function startListening(): boolean {
    if (!isSupported || disabled) {
      return false;
    }
    if (controllerRef.current?.isActive()) {
      return false;
    }

    setError(null);
    setLastCapturedNotice(false);
    setInterimText('');
    onBeforeStartListening?.();

    const controller = createSpeechRecognitionController({
      language,
      continuous: listeningMode === 'continuous',
      constructorOverride: recognitionConstructorOverride,
      onStateChange: (nextState) => {
        setRecState(nextState);
      },
      onInterimTranscript: (txt) => {
        setInterimText(txt);
      },
      onFinalTranscript: (finalText) => {
        setLastCapturedNotice(true);
        onFinalTranscript(finalText, language);
      },
      onError: (err) => {
        setError(err);
      },
      onEnded: () => {
        controllerRef.current = null;
      },
    });

    controllerRef.current = controller;
    const started = controller.start();
    if (!started) {
      controllerRef.current = null;
    }
    return started;
  }

  function stopListening() {
    controllerRef.current?.stop();
  }

  function abortListening() {
    pointerDownStateRef.current = null;
    suppressClickUntilRef.current = 0;
    controllerRef.current?.abort();
    controllerRef.current = null;
    setInterimText('');
  }

  function handlePointerDown(event: PointerEvent<HTMLButtonElement>) {
    if (listeningMode !== 'push-to-talk' || !isSupported || disabled) {
      return;
    }
    if (event.pointerType === 'mouse' && event.button !== 0) {
      return;
    }
    if (isMicActive || controllerRef.current?.isActive()) {
      return;
    }

    const started = startListening();
    if (started) {
      pointerDownStateRef.current = { startedSession: true, downAt: Date.now() };
      suppressClickUntilRef.current = 0;
      try {
        event.currentTarget.setPointerCapture?.(event.pointerId);
      } catch {
        // Ignore synthetic or non-capturable pointers in tests/sandboxed browsers
      }
    }
  }

  function handlePointerUp(event: PointerEvent<HTMLButtonElement>) {
    if (listeningMode !== 'push-to-talk' || pointerDownStateRef.current === null) {
      return;
    }
    const downState = pointerDownStateRef.current;
    pointerDownStateRef.current = null;

    try {
      if (event.currentTarget.hasPointerCapture?.(event.pointerId)) {
        event.currentTarget.releasePointerCapture?.(event.pointerId);
      }
    } catch {
      // Ignore release failures when capture is already released
    }

    if (!downState.startedSession) {
      return;
    }

    // Both quick tap (<250ms, keeps mic active for second tap) and long hold (>=250ms, stops mic)
    // already handled session transition on pointer interaction, so suppress only the immediate trailing click.
    suppressClickUntilRef.current = Date.now() + 100;
    const elapsed = Date.now() - downState.downAt;
    if (elapsed >= HOLD_THRESHOLD_MS && (isMicActive || controllerRef.current?.isActive())) {
      stopListening();
    }
  }

  function handlePointerInterrupted() {
    if (listeningMode !== 'push-to-talk' || pointerDownStateRef.current === null) {
      return;
    }
    const downState = pointerDownStateRef.current;
    pointerDownStateRef.current = null;
    if (!downState.startedSession) {
      return;
    }
    suppressClickUntilRef.current = Date.now() + 100;
    if (controllerRef.current?.isActive() || isMicActive) {
      const elapsed = Date.now() - downState.downAt;
      if (elapsed >= HOLD_THRESHOLD_MS) {
        stopListening();
      } else {
        abortListening();
      }
    }
  }

  function handleClick() {
    if (suppressClickUntilRef.current > 0) {
      const withinWindow = Date.now() <= suppressClickUntilRef.current;
      suppressClickUntilRef.current = 0;
      if (withinWindow) {
        return;
      }
    }
    if (isMicActive || controllerRef.current?.isActive()) {
      stopListening();
    } else {
      startListening();
    }
  }

  function handleKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    if (event.key === 'Escape' && isMicActive) {
      event.preventDefault();
      abortListening();
    }
  }

  const langOption = VOICE_LANGUAGE_OPTIONS[language];
  const nextLang = getNextLanguage(language);
  const micButtonLabel = !isSupported
    ? 'Voice input unsupported in this browser'
    : isMicActive
      ? listeningMode === 'continuous'
        ? `Stop continuous voice input (${langOption.shortLabel})`
        : `Stop voice input (${langOption.shortLabel})`
      : listeningMode === 'continuous'
        ? `Start continuous voice input (${langOption.shortLabel})`
        : `Speak task (${langOption.shortLabel})`;

  const statusAnnouncement = !isSupported
    ? 'Voice input unavailable in this browser; text input remains ready.'
    : recState === 'requesting_permission'
      ? 'Requesting microphone permission...'
      : recState === 'listening'
        ? listeningMode === 'continuous'
          ? `Listening continuously (${langOption.shortLabel}) — press Stop when finished`
          : `Listening (${langOption.shortLabel})...`
        : recState === 'processing'
          ? 'Finishing speech transcription...'
          : lastCapturedNotice
            ? 'Transcript added to input box for review.'
            : '';

  return (
    <div className="space-y-1.5" data-testid="voice-controls">
      <div className="flex flex-wrap items-center gap-1.5">
        <Button
          type="button"
          variant={isMicActive ? 'danger' : 'secondary'}
          size="sm"
          className="min-h-[44px] sm:min-h-[36px]"
          disabled={!isSupported || (!isMicActive && disabled)}
          aria-pressed={isMicActive}
          aria-label={micButtonLabel}
          title={
            !isSupported
              ? 'Use Chrome or Edge on HTTPS or localhost for voice input'
              : disabledReason || micButtonLabel
          }
          onPointerDown={handlePointerDown}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerInterrupted}
          onLostPointerCapture={handlePointerInterrupted}
          onClick={handleClick}
          onKeyDown={handleKeyDown}
        >
          <span
            aria-hidden="true"
            className={`inline-block h-2.5 w-2.5 rounded-full ${
              isMicActive ? 'bg-white motion-safe:animate-pulse' : 'bg-[var(--scene-accent)]'
            }`}
          />
          <span>
            {isMicActive
              ? listeningMode === 'continuous'
                ? 'Stop listening'
                : 'Listening...'
              : listeningMode === 'continuous'
                ? 'Listen'
                : 'Speak'}
          </span>
        </Button>

        {onLanguageChange ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="min-h-[44px] border border-[var(--border-color)] sm:min-h-[36px]"
            disabled={isListeningOrPending}
            aria-label={`Switch voice language to ${VOICE_LANGUAGE_OPTIONS[nextLang].label}`}
            title={`Current: ${langOption.label}. Click to switch.`}
            onClick={() => onLanguageChange(nextLang)}
          >
            {langOption.shortLabel}
          </Button>
        ) : null}

        {isMicActive ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="min-h-[44px] sm:min-h-[36px]"
            onClick={abortListening}
            aria-label="Cancel voice input"
          >
            Cancel
          </Button>
        ) : null}
      </div>

      <div aria-live="polite" className="min-h-[1rem] text-[11px] text-[var(--muted-color)]">
        {!isSupported ? (
          <span data-testid="voice-unsupported-notice">
            Voice input requires Chrome or Edge over HTTPS/localhost; text chat works normally.
          </span>
        ) : interimText ? (
          <span data-testid="voice-interim-preview" className="italic text-[var(--text-color)]">
            Hearing: &ldquo;{interimText}&rdquo;
          </span>
        ) : statusAnnouncement ? (
          <span data-testid="voice-status-text">{statusAnnouncement}</span>
        ) : null}
      </div>

      {error ? (
        <div
          role="alert"
          data-testid="voice-error-banner"
          className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-sm)] border border-[var(--overdue-border)] bg-[var(--overdue-bg)] px-2.5 py-1.5 text-xs text-[var(--overdue-fg)]"
        >
          <span className="min-w-0 flex-1 break-words">{error.message}</span>
          <button
            type="button"
            onClick={() => setError(null)}
            className="cursor-pointer rounded px-1.5 py-0.5 text-[11px] font-medium underline focus-visible:outline-2 focus-visible:outline-[var(--focus-ring)]"
          >
            Dismiss
          </button>
        </div>
      ) : null}
    </div>
  );
}
