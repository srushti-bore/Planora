'use client';

import { useCallback, useSyncExternalStore } from 'react';
import {
  isVoiceLanguage,
  isVoiceListeningMode,
  VOICE_SAFETY_GUARDRAILS,
  type VoicePreferences,
  type VoicePreferencesPatch,
} from '@/lib/voice/types';

export const VOICE_PREFERENCES_STORAGE_KEY = 'planora.voice.settings.v1';
const VOICE_PREFERENCES_CHANGE_EVENT = 'planora:voice-preferences-change';

/**
 * Safe defaults for Phase 7 voice interaction (`D-033`–`D-036`).
 * Manual transcript review (`autoSend: false`) and opt-in voice playback (`autoSpeak: false`)
 * are strictly enforced by default.
 */
export const DEFAULT_VOICE_PREFERENCES: Readonly<VoicePreferences> = Object.freeze({
  language: 'en-IN',
  listeningMode: 'push-to-talk',
  autoSend: false,
  autoSpeak: false,
});

export interface VoiceStorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem?(key: string): void;
}

const inMemoryListeners = new Set<() => void>();

let cachedRawValue: string | null | undefined;
let cachedSnapshot: Readonly<VoicePreferences> = DEFAULT_VOICE_PREFERENCES;

function clonePreferences(prefs: Readonly<VoicePreferences>): VoicePreferences {
  return {
    language: prefs.language,
    listeningMode: prefs.listeningMode,
    autoSend: prefs.autoSend,
    autoSpeak: prefs.autoSpeak,
  };
}

function getDefaultBrowserStorage(): VoiceStorageLike | null {
  if (typeof window === 'undefined') {
    return null;
  }
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function emitPreferenceChange(): void {
  for (const listener of inMemoryListeners) {
    listener();
  }
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    try {
      window.dispatchEvent(new Event(VOICE_PREFERENCES_CHANGE_EVENT));
    } catch {
      // Ignore synthetic environment Event restrictions
    }
  }
}

/**
 * Validates and merges a partial preference patch onto a base preference object,
 * rejecting invalid languages, modes, or non-boolean flags.
 */
export function sanitizeVoicePreferences(
  candidate: unknown,
  base: Readonly<VoicePreferences> = DEFAULT_VOICE_PREFERENCES,
): Readonly<VoicePreferences> {
  if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) {
    return Object.freeze(clonePreferences(base));
  }

  const record = candidate as Record<string, unknown>;
  return Object.freeze({
    language: isVoiceLanguage(record.language) ? record.language : base.language,
    listeningMode: isVoiceListeningMode(record.listeningMode)
      ? record.listeningMode
      : base.listeningMode,
    autoSend: typeof record.autoSend === 'boolean' ? record.autoSend : base.autoSend,
    autoSpeak: typeof record.autoSpeak === 'boolean' ? record.autoSpeak : base.autoSpeak,
  });
}

/**
 * Safely parses a JSON-serialized preference string from storage,
 * falling back to safe defaults on malformed, outdated, or invalid payloads.
 */
export function parseStoredVoicePreferences(
  raw: string | null | undefined,
): Readonly<VoicePreferences> {
  if (typeof raw !== 'string' || raw.trim().length === 0) {
    return DEFAULT_VOICE_PREFERENCES;
  }

  try {
    const parsed: unknown = JSON.parse(raw);
    return sanitizeVoicePreferences(parsed, DEFAULT_VOICE_PREFERENCES);
  } catch {
    return DEFAULT_VOICE_PREFERENCES;
  }
}

/**
 * Returns a cached, referentially stable snapshot for `useSyncExternalStore`.
 */
export function getVoicePreferencesSnapshot(
  storage: VoiceStorageLike | null = getDefaultBrowserStorage(),
): Readonly<VoicePreferences> {
  if (!storage) {
    return cachedSnapshot;
  }

  let raw: string | null = null;
  try {
    raw = storage.getItem(VOICE_PREFERENCES_STORAGE_KEY);
  } catch {
    return cachedSnapshot;
  }

  if (raw === cachedRawValue) {
    return cachedSnapshot;
  }

  cachedRawValue = raw;
  cachedSnapshot = parseStoredVoicePreferences(raw);
  return cachedSnapshot;
}

export function getServerVoicePreferencesSnapshot(): Readonly<VoicePreferences> {
  return DEFAULT_VOICE_PREFERENCES;
}

/**
 * Reads the current user's sanitized voice preferences without triggering mic or network access.
 */
export function readVoicePreferences(
  storage: VoiceStorageLike | null = getDefaultBrowserStorage(),
): VoicePreferences {
  return clonePreferences(getVoicePreferencesSnapshot(storage));
}

/**
 * Applies a validated partial preference update, persists to storage safely, and notifies subscribers.
 */
export function updateVoicePreferences(
  patch: VoicePreferencesPatch,
  storage: VoiceStorageLike | null = getDefaultBrowserStorage(),
): VoicePreferences {
  const current = getVoicePreferencesSnapshot(storage);
  const next = sanitizeVoicePreferences(patch, current);
  const serialized = JSON.stringify(next);

  cachedSnapshot = next;
  if (storage) {
    try {
      storage.setItem(VOICE_PREFERENCES_STORAGE_KEY, serialized);
      cachedRawValue = serialized;
    } catch {
      cachedRawValue = undefined;
    }
  } else {
    cachedRawValue = serialized;
  }

  emitPreferenceChange();
  return clonePreferences(next);
}

/**
 * Restores all voice preferences to safe defaults (`autoSend: false`, `autoSpeak: false`, `en-IN`, `push-to-talk`).
 */
export function resetVoicePreferences(
  storage: VoiceStorageLike | null = getDefaultBrowserStorage(),
): VoicePreferences {
  cachedSnapshot = DEFAULT_VOICE_PREFERENCES;
  cachedRawValue = null;

  if (storage) {
    try {
      if (typeof storage.removeItem === 'function') {
        storage.removeItem(VOICE_PREFERENCES_STORAGE_KEY);
      } else {
        storage.setItem(VOICE_PREFERENCES_STORAGE_KEY, JSON.stringify(DEFAULT_VOICE_PREFERENCES));
      }
    } catch {
      cachedRawValue = undefined;
    }
  }

  emitPreferenceChange();
  return clonePreferences(DEFAULT_VOICE_PREFERENCES);
}

/**
 * Subscribes to preference updates across the active tab, cross-tab `storage` events, and headless listeners.
 */
export function subscribeVoicePreferences(listener: () => void): () => void {
  inMemoryListeners.add(listener);

  if (typeof window === 'undefined' || typeof window.addEventListener !== 'function') {
    return () => {
      inMemoryListeners.delete(listener);
    };
  }

  const handleStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === VOICE_PREFERENCES_STORAGE_KEY) {
      cachedRawValue = undefined;
      listener();
    }
  };

  window.addEventListener('storage', handleStorage);
  return () => {
    inMemoryListeners.delete(listener);
    window.removeEventListener('storage', handleStorage);
  };
}

/**
 * Clears in-memory snapshot cache cleanly (intended solely for isolated deterministic tests).
 */
export function resetVoicePreferencesCacheForTesting(): void {
  cachedRawValue = undefined;
  cachedSnapshot = DEFAULT_VOICE_PREFERENCES;
}

export interface UseVoicePreferencesResult {
  preferences: Readonly<VoicePreferences>;
  safetyGuardrails: typeof VOICE_SAFETY_GUARDRAILS;
  updatePreferences: (patch: VoicePreferencesPatch) => VoicePreferences;
  resetPreferences: () => VoicePreferences;
}

/**
 * SSR-safe reactive React hook backed by `useSyncExternalStore`.
 * Never accesses microphone permissions, SpeechRecognition, SpeechSynthesis, or network APIs.
 */
export function useVoicePreferences(): UseVoicePreferencesResult {
  const preferences = useSyncExternalStore<Readonly<VoicePreferences>>(
    subscribeVoicePreferences,
    () => getVoicePreferencesSnapshot(),
    getServerVoicePreferencesSnapshot,
  );

  const updatePreferences = useCallback(
    (patch: VoicePreferencesPatch) => updateVoicePreferences(patch),
    [],
  );

  const resetPreferences = useCallback(() => resetVoicePreferences(), []);

  return {
    preferences,
    safetyGuardrails: VOICE_SAFETY_GUARDRAILS,
    updatePreferences,
    resetPreferences,
  };
}
