import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_VOICE_PREFERENCES,
  getServerVoicePreferencesSnapshot,
  getVoicePreferencesSnapshot,
  parseStoredVoicePreferences,
  readVoicePreferences,
  resetVoicePreferences,
  resetVoicePreferencesCacheForTesting,
  sanitizeVoicePreferences,
  subscribeVoicePreferences,
  updateVoicePreferences,
  VOICE_PREFERENCES_STORAGE_KEY,
  type VoiceStorageLike,
} from '@/lib/voice/voice-preferences';

function createMemoryStorage(initial?: Record<string, string>): {
  storage: VoiceStorageLike;
  data: Map<string, string>;
} {
  const data = new Map<string, string>(Object.entries(initial ?? {}));
  return {
    data,
    storage: {
      getItem: (key) => data.get(key) ?? null,
      setItem: (key, value) => {
        data.set(key, value);
      },
      removeItem: (key) => {
        data.delete(key);
      },
    },
  };
}

describe('WP-7A Stage 2 Voice Preferences & Guardrails', () => {
  beforeEach(() => {
    resetVoicePreferencesCacheForTesting();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    resetVoicePreferencesCacheForTesting();
  });

  it('enforces safe default preferences (en-IN, push-to-talk, autoSend=false, autoSpeak=false)', () => {
    expect(DEFAULT_VOICE_PREFERENCES).toEqual({
      language: 'en-IN',
      listeningMode: 'push-to-talk',
      autoSend: false,
      autoSpeak: false,
    });
    expect(getServerVoicePreferencesSnapshot()).toBe(DEFAULT_VOICE_PREFERENCES);

    const { storage } = createMemoryStorage();
    expect(readVoicePreferences(storage)).toEqual(DEFAULT_VOICE_PREFERENCES);
  });

  it('updates, persists, restores, and resets preferences cleanly', () => {
    const { storage, data } = createMemoryStorage();

    const updated = updateVoicePreferences(
      {
        language: 'hi-IN',
        listeningMode: 'continuous',
        autoSend: true,
        autoSpeak: true,
      },
      storage,
    );

    expect(updated).toEqual({
      language: 'hi-IN',
      listeningMode: 'continuous',
      autoSend: true,
      autoSpeak: true,
    });
    expect(data.has(VOICE_PREFERENCES_STORAGE_KEY)).toBe(true);

    // Simulate page reload by clearing only in-memory cache while keeping persisted storage
    resetVoicePreferencesCacheForTesting();
    expect(readVoicePreferences(storage)).toEqual({
      language: 'hi-IN',
      listeningMode: 'continuous',
      autoSend: true,
      autoSpeak: true,
    });

    const resetResult = resetVoicePreferences(storage);
    expect(resetResult).toEqual(DEFAULT_VOICE_PREFERENCES);
    expect(data.has(VOICE_PREFERENCES_STORAGE_KEY)).toBe(false);
    expect(readVoicePreferences(storage)).toEqual(DEFAULT_VOICE_PREFERENCES);
  });

  it('handles missing, malformed, outdated, or invalid stored preferences without throwing', () => {
    expect(parseStoredVoicePreferences(null)).toEqual(DEFAULT_VOICE_PREFERENCES);
    expect(parseStoredVoicePreferences('')).toEqual(DEFAULT_VOICE_PREFERENCES);
    expect(parseStoredVoicePreferences('{invalid-json')).toEqual(DEFAULT_VOICE_PREFERENCES);
    expect(parseStoredVoicePreferences('["array-not-object"]')).toEqual(DEFAULT_VOICE_PREFERENCES);
    expect(parseStoredVoicePreferences('"raw-string"')).toEqual(DEFAULT_VOICE_PREFERENCES);

    const invalidPayload = JSON.stringify({
      language: 'en-US',
      listeningMode: 'always-on',
      autoSend: 'true',
      autoSpeak: 1,
      legacyField: 'ignored',
    });
    expect(parseStoredVoicePreferences(invalidPayload)).toEqual(DEFAULT_VOICE_PREFERENCES);

    // Valid partial field preserves valid choice while ignoring invalid sibling fields
    const mixed = sanitizeVoicePreferences(
      { language: 'hi-IN', listeningMode: 'invalid-mode', autoSend: 'yes' },
      DEFAULT_VOICE_PREFERENCES,
    );
    expect(mixed).toEqual({
      language: 'hi-IN',
      listeningMode: 'push-to-talk',
      autoSend: false,
      autoSpeak: false,
    });
  });

  it('notifies subscribers on update and reset and stops after unsubscribe', () => {
    const { storage } = createMemoryStorage();
    const listener = vi.fn();
    const unsubscribe = subscribeVoicePreferences(listener);

    updateVoicePreferences({ language: 'hi-IN' }, storage);
    expect(listener).toHaveBeenCalledTimes(1);

    resetVoicePreferences(storage);
    expect(listener).toHaveBeenCalledTimes(2);

    unsubscribe();
    updateVoicePreferences({ autoSpeak: true }, storage);
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it('returns referentially stable snapshots for identical storage values and degrades gracefully when storage throws', () => {
    const { storage } = createMemoryStorage();
    const snap1 = getVoicePreferencesSnapshot(storage);
    const snap2 = getVoicePreferencesSnapshot(storage);
    expect(snap1).toBe(snap2);

    const throwingStorage: VoiceStorageLike = {
      getItem() {
        throw new Error('SecurityError: storage disabled');
      },
      setItem() {
        throw new Error('QuotaExceededError');
      },
      removeItem() {
        throw new Error('SecurityError: storage disabled');
      },
    };

    expect(readVoicePreferences(throwingStorage)).toEqual(DEFAULT_VOICE_PREFERENCES);
    expect(updateVoicePreferences({ language: 'hi-IN' }, throwingStorage)).toEqual({
      language: 'hi-IN',
      listeningMode: 'push-to-talk',
      autoSend: false,
      autoSpeak: false,
    });
    expect(resetVoicePreferences(throwingStorage)).toEqual(DEFAULT_VOICE_PREFERENCES);
  });

  it('never touches microphone permissions, Web Speech APIs, or network fetch during preference operations', () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const originalNav = globalThis.navigator;
    const getUserMediaMock = vi.fn();
    const permissionsMock = vi.fn();
    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: {
        mediaDevices: { getUserMedia: getUserMediaMock },
        permissions: { query: permissionsMock },
      },
    });

    try {
      const { storage } = createMemoryStorage();
      readVoicePreferences(storage);
      updateVoicePreferences({ language: 'hi-IN', autoSpeak: true }, storage);
      resetVoicePreferences(storage);

      expect(fetchSpy).not.toHaveBeenCalled();
      expect(getUserMediaMock).not.toHaveBeenCalled();
      expect(permissionsMock).not.toHaveBeenCalled();
    } finally {
      Object.defineProperty(globalThis, 'navigator', {
        configurable: true,
        value: originalNav,
      });
    }
  });

  it('maintains strict zero-coupling from WP-7A modules to UI, Web Speech runtime APIs, Gemini provider, and backend APIs', () => {
    const wp7aFiles = ['src/lib/voice/types.ts', 'src/lib/voice/voice-preferences.ts'];
    const forbiddenPatterns = [
      /\bChatPanel\b/,
      /\bVoiceButton\b/,
      /\bwindow\.(?:speechSynthesis|SpeechRecognition|webkitSpeechRecognition)\b/,
      /\bnew\s+(?:SpeechRecognition|webkitSpeechRecognition|SpeechSynthesisUtterance)\b/,
      /\bnavigator\.mediaDevices\b/,
      /@\/(?:agent|services|repositories|db)\b/,
      /\bfetch\s*\(/,
      /\/api\//,
    ];

    for (const relPath of wp7aFiles) {
      const content = readFileSync(path.resolve(process.cwd(), relPath), 'utf8');
      for (const pattern of forbiddenPatterns) {
        expect(content).not.toMatch(pattern);
      }
    }
  });
});
