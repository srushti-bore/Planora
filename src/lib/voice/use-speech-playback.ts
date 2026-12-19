'use client';

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import {
  createSpeechSynthesisController,
  getAvailableSpeechVoices,
  isSpeechSynthesisSupported,
  readSelectedVoiceURI,
  saveSelectedVoiceURI,
  subscribeSpeechVoicesChanged,
  VOICE_URI_STORAGE_KEY,
  type SpeechSynthesisController,
  type SpeechSynthesisLike,
  type SpeechVoiceLike,
  type UtteranceFactory,
} from '@/lib/voice/speech-synthesis';
import type { VoiceError, VoiceLanguage, VoiceSynthesisState } from '@/lib/voice/types';

const VOICE_URI_CHANGE_EVENT = 'planora:voice-uri-change';
const EMPTY_VOICES: ReadonlyArray<SpeechVoiceLike> = Object.freeze([]);
const subscribeNoop = () => () => {};

let cachedVoicesSignature = '';
let cachedVoicesList: ReadonlyArray<SpeechVoiceLike> = EMPTY_VOICES;

function getVoicesSnapshot(override?: SpeechSynthesisLike | null): ReadonlyArray<SpeechVoiceLike> {
  if (typeof window === 'undefined' && override === undefined) {
    return EMPTY_VOICES;
  }
  const voices = getAvailableSpeechVoices(override);
  const signature = voices.map((v) => `${v.voiceURI}:${v.lang}`).join('|');
  if (signature === cachedVoicesSignature) {
    return cachedVoicesList;
  }
  cachedVoicesSignature = signature;
  cachedVoicesList = Object.freeze(voices);
  return cachedVoicesList;
}

function getServerVoicesSnapshot(): ReadonlyArray<SpeechVoiceLike> {
  return EMPTY_VOICES;
}

function subscribeSelectedVoiceURI(listener: () => void): () => void {
  if (typeof window === 'undefined') {
    return () => {};
  }
  const onCustom = () => listener();
  const onStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === VOICE_URI_STORAGE_KEY) {
      listener();
    }
  };
  window.addEventListener(VOICE_URI_CHANGE_EVENT, onCustom);
  window.addEventListener('storage', onStorage);
  return () => {
    window.removeEventListener(VOICE_URI_CHANGE_EVENT, onCustom);
    window.removeEventListener('storage', onStorage);
  };
}

export interface UseSpeechPlaybackOptions {
  synthesisOverride?: SpeechSynthesisLike | null;
  utteranceFactory?: UtteranceFactory;
}

export interface UseSpeechPlaybackResult {
  isSupported: boolean;
  voices: ReadonlyArray<SpeechVoiceLike>;
  selectedVoiceURI: string | null;
  setSelectedVoiceURI: (voiceURI: string | null) => void;
  synthesisState: VoiceSynthesisState;
  activeMessageId: string | null;
  error: VoiceError | null;
  speakMessage: (messageId: string, text: string, preferredLanguage: VoiceLanguage) => boolean;
  stopSpeaking: () => void;
  clearError: () => void;
}

/**
 * Reactive SSR-safe Text-to-Speech hook (`WP-7C`).
 * Tracks async browser voices (`voiceschanged`), single active message playback, explicit Stop/barge-in,
 * optional persistent browser voice selection, and clean unmount cancellation.
 */
export function useSpeechPlayback(options: UseSpeechPlaybackOptions = {}): UseSpeechPlaybackResult {
  const { synthesisOverride, utteranceFactory } = options;

  const isSupported = useSyncExternalStore(
    subscribeNoop,
    () => isSpeechSynthesisSupported(synthesisOverride),
    () => false,
  );

  const subscribeVoices = useCallback(
    (listener: () => void) => subscribeSpeechVoicesChanged(listener, synthesisOverride),
    [synthesisOverride],
  );

  const voices = useSyncExternalStore<ReadonlyArray<SpeechVoiceLike>>(
    subscribeVoices,
    () => getVoicesSnapshot(synthesisOverride),
    getServerVoicesSnapshot,
  );

  const selectedVoiceURI = useSyncExternalStore<string | null>(
    subscribeSelectedVoiceURI,
    readSelectedVoiceURI,
    () => null,
  );

  const [synthesisState, setSynthesisState] = useState<VoiceSynthesisState>('idle');
  const [activeMessageId, setActiveMessageId] = useState<string | null>(null);
  const [error, setError] = useState<VoiceError | null>(null);

  const controllerRef = useRef<SpeechSynthesisController | null>(null);

  useEffect(() => {
    const controller = createSpeechSynthesisController({
      synthesisOverride,
      utteranceFactory,
      onStateChange: (nextState, nextMessageId) => {
        setSynthesisState(nextState);
        setActiveMessageId(nextMessageId);
      },
      onError: (err) => {
        setError(err);
      },
    });
    controllerRef.current = controller;

    return () => {
      controller.dispose();
      if (controllerRef.current === controller) {
        controllerRef.current = null;
      }
    };
  }, [synthesisOverride, utteranceFactory]);

  const setSelectedVoiceURI = useCallback((voiceURI: string | null) => {
    saveSelectedVoiceURI(voiceURI);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event(VOICE_URI_CHANGE_EVENT));
    }
  }, []);

  const speakMessage = useCallback(
    (messageId: string, text: string, preferredLanguage: VoiceLanguage): boolean => {
      const controller = controllerRef.current;
      if (!controller) {
        return false;
      }
      return controller.speak(messageId, text, preferredLanguage, selectedVoiceURI);
    },
    [selectedVoiceURI],
  );

  const stopSpeaking = useCallback(() => {
    controllerRef.current?.stop();
  }, []);

  const clearError = useCallback(() => {
    setError(null);
  }, []);

  return {
    isSupported,
    voices,
    selectedVoiceURI,
    setSelectedVoiceURI,
    synthesisState,
    activeMessageId,
    error,
    speakMessage,
    stopSpeaking,
    clearError,
  };
}
