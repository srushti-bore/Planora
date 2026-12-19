import type { VoiceError, VoiceLanguage, VoiceSynthesisState } from '@/lib/voice/types';

export const VOICE_URI_STORAGE_KEY = 'planora.voice.voiceURI.v1';

export interface SpeechVoiceLike {
  readonly voiceURI: string;
  readonly name: string;
  readonly lang: string;
  readonly default?: boolean;
  readonly localService?: boolean;
}

export interface SpeechUtteranceLike {
  text: string;
  lang: string;
  voice: SpeechVoiceLike | null;
  rate: number;
  pitch: number;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
}

export interface SpeechSynthesisLike {
  readonly speaking?: boolean;
  readonly pending?: boolean;
  getVoices(): ReadonlyArray<SpeechVoiceLike>;
  speak(utterance: SpeechUtteranceLike): void;
  cancel(): void;
  addEventListener?(type: 'voiceschanged', listener: () => void): void;
  removeEventListener?(type: 'voiceschanged', listener: () => void): void;
  onvoiceschanged?: (() => void) | null;
}

export type UtteranceFactory = (text: string) => SpeechUtteranceLike;

function resolveSpeechSynthesis(override?: SpeechSynthesisLike | null): SpeechSynthesisLike | null {
  if (override !== undefined) {
    return override;
  }
  if (typeof window === 'undefined') {
    return null;
  }
  const synth = (window as unknown as { speechSynthesis?: SpeechSynthesisLike }).speechSynthesis;
  return synth && typeof synth.speak === 'function' && typeof synth.cancel === 'function'
    ? synth
    : null;
}

export function isSpeechSynthesisSupported(override?: SpeechSynthesisLike | null): boolean {
  const synth = resolveSpeechSynthesis(override);
  if (!synth) {
    return false;
  }
  return override !== undefined || typeof SpeechSynthesisUtterance !== 'undefined';
}

export function getAvailableSpeechVoices(override?: SpeechSynthesisLike | null): SpeechVoiceLike[] {
  const synth = resolveSpeechSynthesis(override);
  if (!synth || typeof synth.getVoices !== 'function') {
    return [];
  }
  try {
    const voices = synth.getVoices();
    return Array.isArray(voices) ? [...voices] : [];
  } catch {
    return [];
  }
}

/**
 * Subscribes safely to browser `voiceschanged` events cleanly, supporting both standard
 * EventTarget listeners and legacy `onvoiceschanged` fallback.
 */
export function subscribeSpeechVoicesChanged(
  listener: () => void,
  override?: SpeechSynthesisLike | null,
): () => void {
  const synth = resolveSpeechSynthesis(override);
  if (!synth) {
    return () => {};
  }

  if (
    typeof synth.addEventListener === 'function' &&
    typeof synth.removeEventListener === 'function'
  ) {
    synth.addEventListener('voiceschanged', listener);
    return () => {
      synth.removeEventListener?.('voiceschanged', listener);
    };
  }

  const previous = synth.onvoiceschanged ?? null;
  const wrapped = () => {
    previous?.();
    listener();
  };
  synth.onvoiceschanged = wrapped;
  return () => {
    if (synth.onvoiceschanged === wrapped) {
      synth.onvoiceschanged = previous;
    }
  };
}

/**
 * Infers preferred BCP-47 speech locale from response text script (`hi-IN` when Devanagari is present).
 */
export function inferSpeechLocale(text: string, preferredLanguage: VoiceLanguage): VoiceLanguage {
  return /[\u0900-\u097F]/.test(text) ? 'hi-IN' : preferredLanguage;
}

function normalizeLangTag(tag: string): string {
  return tag.trim().replaceAll('_', '-').toLowerCase();
}

/**
 * Selects the best available browser voice respecting optional explicit user selection (`preferredVoiceURI`),
 * exact BCP-47 locale match (`en-IN` / `hi-IN`), base language prefix (`en` / `hi`), and OS default fallback (`D-037`).
 */
export function selectBestSpeechVoice(
  voices: ReadonlyArray<SpeechVoiceLike>,
  preferredLanguage: VoiceLanguage,
  text: string,
  preferredVoiceURI?: string | null,
): SpeechVoiceLike | null {
  if (voices.length === 0) {
    return null;
  }

  if (preferredVoiceURI) {
    const explicit = voices.find((v) => v.voiceURI === preferredVoiceURI);
    if (explicit) {
      return explicit;
    }
  }

  const targetLocale = normalizeLangTag(inferSpeechLocale(text, preferredLanguage));
  const baseLang = targetLocale.split('-')[0] ?? targetLocale;

  const exactMatch = voices.find((v) => normalizeLangTag(v.lang) === targetLocale);
  if (exactMatch) {
    return exactMatch;
  }

  const prefixMatch = voices.find((v) => {
    const norm = normalizeLangTag(v.lang);
    return norm === baseLang || norm.startsWith(`${baseLang}-`);
  });
  if (prefixMatch) {
    return prefixMatch;
  }

  const defaultVoice = voices.find((v) => v.default);
  return defaultVoice ?? voices[0] ?? null;
}

/**
 * Cleans assistant text for clear speech playback by stripping markdown punctuation and fenced code blocks.
 */
export function sanitizeTextForSpeech(rawText: string): string {
  return rawText
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/\[([^\]]+)\]\((?:[^)]+)\)/g, '$1')
    .replace(/[*_~>#]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function readSelectedVoiceURI(): string | null {
  if (typeof window === 'undefined') {
    return null;
  }
  try {
    const value = window.localStorage.getItem(VOICE_URI_STORAGE_KEY);
    return value && value.trim().length > 0 ? value : null;
  } catch {
    return null;
  }
}

export function saveSelectedVoiceURI(voiceURI: string | null): void {
  if (typeof window === 'undefined') {
    return;
  }
  try {
    if (voiceURI && voiceURI.trim().length > 0) {
      window.localStorage.setItem(VOICE_URI_STORAGE_KEY, voiceURI);
    } else {
      window.localStorage.removeItem(VOICE_URI_STORAGE_KEY);
    }
  } catch {
    // Ignore storage access/quota errors cleanly
  }
}

export interface SpeechSynthesisControllerOptions {
  synthesisOverride?: SpeechSynthesisLike | null;
  utteranceFactory?: UtteranceFactory;
  onStateChange: (state: VoiceSynthesisState, activeMessageId: string | null) => void;
  onError: (error: VoiceError | null) => void;
}

export interface SpeechSynthesisController {
  speak: (
    messageId: string,
    rawText: string,
    preferredLanguage: VoiceLanguage,
    preferredVoiceURI?: string | null,
  ) => boolean;
  stop: () => void;
  dispose: () => void;
  getState: () => VoiceSynthesisState;
  getActiveMessageId: () => string | null;
}

function defaultUtteranceFactory(text: string): SpeechUtteranceLike {
  return new SpeechSynthesisUtterance(text) as unknown as SpeechUtteranceLike;
}

/**
 * Manages safe single-utterance Web Speech synthesis with pre-play cancellation,
 * benign cancellation filtering, error normalization, and unmount cleanup.
 */
export function createSpeechSynthesisController(
  options: SpeechSynthesisControllerOptions,
): SpeechSynthesisController {
  let state: VoiceSynthesisState = 'idle';
  let activeMessageId: string | null = null;
  let activeUtterance: SpeechUtteranceLike | null = null;
  let intentionalCancel = false;
  let disposed = false;

  const setState = (nextState: VoiceSynthesisState, nextId: string | null) => {
    state = nextState;
    activeMessageId = nextId;
    options.onStateChange(nextState, nextId);
  };

  const detachUtterance = (utterance: SpeechUtteranceLike | null) => {
    if (!utterance) return;
    utterance.onstart = null;
    utterance.onend = null;
    utterance.onerror = null;
    if (activeUtterance === utterance) {
      activeUtterance = null;
    }
  };

  const stopInternal = (notifyIdle: boolean) => {
    const synth = resolveSpeechSynthesis(options.synthesisOverride);
    const hadUtterance = activeUtterance !== null;
    intentionalCancel = true;
    detachUtterance(activeUtterance);
    if (synth && (hadUtterance || synth.speaking || synth.pending)) {
      try {
        synth.cancel();
      } catch {
        // Ignore browser cancel failures
      }
    }
    if (notifyIdle && !disposed) {
      setState('idle', null);
    }
  };

  return {
    getState: () => state,
    getActiveMessageId: () => activeMessageId,

    speak(messageId, rawText, preferredLanguage, preferredVoiceURI) {
      if (disposed) {
        return false;
      }

      const synth = resolveSpeechSynthesis(options.synthesisOverride);
      const supported =
        synth !== null &&
        (options.utteranceFactory !== undefined || isSpeechSynthesisSupported(synth));

      if (!synth || !supported) {
        setState('unsupported', null);
        options.onError({
          code: 'UNSUPPORTED_BROWSER',
          message: 'Speech playback is not supported in this browser.',
          recoverable: false,
        });
        return false;
      }

      const spokenText = sanitizeTextForSpeech(rawText);
      if (!spokenText) {
        stopInternal(true);
        return false;
      }

      // Prevent duplicate/overlapping speech: always cancel prior speech cleanly first
      stopInternal(false);
      options.onError(null);
      intentionalCancel = false;

      const createUtterance = options.utteranceFactory ?? defaultUtteranceFactory;
      const utterance = createUtterance(spokenText);
      const voices = getAvailableSpeechVoices(synth);
      const locale = inferSpeechLocale(spokenText, preferredLanguage);
      const matchedVoice = selectBestSpeechVoice(
        voices,
        preferredLanguage,
        spokenText,
        preferredVoiceURI,
      );

      utterance.lang = matchedVoice?.lang ?? locale;
      utterance.voice = matchedVoice;
      utterance.rate = 1;
      utterance.pitch = 1;

      activeUtterance = utterance;
      setState('speaking', messageId);

      utterance.onstart = () => {
        if (disposed || activeUtterance !== utterance) return;
        setState('speaking', messageId);
      };

      utterance.onend = () => {
        if (activeUtterance !== utterance) {
          detachUtterance(utterance);
          return;
        }
        detachUtterance(utterance);
        if (!disposed) {
          setState('idle', null);
        }
      };

      utterance.onerror = (event) => {
        const errCode = event?.error ?? '';
        const wasIntentional =
          intentionalCancel || errCode === 'interrupted' || errCode === 'canceled';
        detachUtterance(utterance);
        if (disposed) return;

        if (wasIntentional) {
          setState('idle', null);
          return;
        }

        setState('error', null);
        options.onError({
          code: 'SYNTHESIS_FAILED',
          message: 'Browser speech playback failed. Text responses remain visible.',
          recoverable: true,
          rawCode: errCode || undefined,
        });
      };

      try {
        synth.speak(utterance);
        return true;
      } catch {
        detachUtterance(utterance);
        setState('error', null);
        options.onError({
          code: 'SYNTHESIS_FAILED',
          message: 'Unable to start browser speech playback.',
          recoverable: true,
        });
        return false;
      }
    },

    stop() {
      stopInternal(true);
    },

    dispose() {
      disposed = true;
      stopInternal(false);
    },
  };
}
