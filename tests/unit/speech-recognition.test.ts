import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  appendTranscriptToDraft,
  createSpeechRecognitionController,
  detectVoiceCapabilities,
  getServerVoiceCapabilitiesSnapshot,
  getSpeechRecognitionConstructor,
  mapSpeechRecognitionError,
  queryMicrophonePermission,
} from '@/lib/voice/speech-recognition';
import type {
  SpeechRecognitionConstructorLike,
  SpeechRecognitionErrorEventLike,
  SpeechRecognitionInstanceLike,
  SpeechRecognitionResultEventLike,
  VoiceError,
  VoiceRecognitionState,
} from '@/lib/voice/types';

class MockSpeechRecognition implements SpeechRecognitionInstanceLike {
  static instances: MockSpeechRecognition[] = [];
  lang = '';
  continuous = false;
  interimResults = false;
  maxAlternatives = 1;
  onstart: (() => void) | null = null;
  onend: (() => void) | null = null;
  onresult: ((event: SpeechRecognitionResultEventLike) => void) | null = null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null = null;
  startCalls = 0;
  stopCalls = 0;
  abortCalls = 0;

  constructor() {
    MockSpeechRecognition.instances.push(this);
  }

  start() {
    this.startCalls += 1;
  }

  stop() {
    this.stopCalls += 1;
  }

  abort() {
    this.abortCalls += 1;
  }
}

function makeRecognitionEvent(
  items: Array<{ transcript: string; isFinal: boolean; confidence?: number }>,
  resultIndex = 0,
): SpeechRecognitionResultEventLike {
  const results = items.map((entry) => {
    const alt = { transcript: entry.transcript, confidence: entry.confidence ?? 0.92 };
    return {
      isFinal: entry.isFinal,
      length: 1,
      item: () => alt,
      0: alt,
    };
  });
  const resultList = Object.assign([], results, {
    item: (idx: number) => results[idx]!,
  });
  return {
    resultIndex,
    results: resultList,
  };
}

describe('WP-7B Stage 1 Speech Recognition Adapter & Lifecycle', () => {
  afterEach(() => {
    MockSpeechRecognition.instances = [];
    vi.restoreAllMocks();
  });

  it('detects native SpeechRecognition, webkitSpeechRecognition, insecure contexts, and unsupported browsers', () => {
    const ctor = MockSpeechRecognition as unknown as SpeechRecognitionConstructorLike;
    expect(getSpeechRecognitionConstructor(undefined)).toBeNull();
    expect(getSpeechRecognitionConstructor({ SpeechRecognition: ctor })).toBe(ctor);
    expect(getSpeechRecognitionConstructor({ webkitSpeechRecognition: ctor })).toBe(ctor);

    expect(getServerVoiceCapabilitiesSnapshot()).toEqual({
      speechRecognitionSupported: false,
      speechSynthesisSupported: false,
      isSecureContext: false,
      microphonePermission: 'unknown',
    });

    expect(
      detectVoiceCapabilities({ webkitSpeechRecognition: ctor, isSecureContext: true }),
    ).toMatchObject({
      speechRecognitionSupported: true,
      isSecureContext: true,
    });

    expect(
      detectVoiceCapabilities({ webkitSpeechRecognition: ctor, isSecureContext: false }),
    ).toMatchObject({
      speechRecognitionSupported: false,
      isSecureContext: false,
    });

    expect(detectVoiceCapabilities({ isSecureContext: true })).toMatchObject({
      speechRecognitionSupported: false,
      isSecureContext: true,
    });
  });

  it('queries microphone permission defensively without opening media devices', async () => {
    expect(await queryMicrophonePermission()).toBe('unknown');
    const originalNav = globalThis.navigator;
    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: {
        permissions: {
          query: vi.fn().mockResolvedValueOnce({ state: 'granted' }),
        },
      },
    });
    try {
      expect(await queryMicrophonePermission()).toBe('granted');
    } finally {
      Object.defineProperty(globalThis, 'navigator', { configurable: true, value: originalNav });
    }
  });

  it('maps Web Speech API errors and formats draft transcript appending cleanly', () => {
    expect(mapSpeechRecognitionError('not-allowed').code).toBe('PERMISSION_DENIED');
    expect(mapSpeechRecognitionError('service-not-allowed').code).toBe('PERMISSION_DENIED');
    expect(mapSpeechRecognitionError('audio-capture').code).toBe('NO_MICROPHONE');
    expect(mapSpeechRecognitionError('no-speech').code).toBe('NO_SPEECH');
    expect(mapSpeechRecognitionError('network').code).toBe('NETWORK_UNAVAILABLE');
    expect(mapSpeechRecognitionError('aborted').code).toBe('RECOGNITION_ABORTED');
    expect(mapSpeechRecognitionError('something-else', 'Custom err').code).toBe('UNKNOWN_ERROR');

    expect(appendTranscriptToDraft('', 'Kal milk lana')).toBe('Kal milk lana');
    expect(appendTranscriptToDraft('Buy', 'bread and butter')).toBe('Buy bread and butter');
    expect(appendTranscriptToDraft('Buy ', 'eggs')).toBe('Buy eggs');
    expect(appendTranscriptToDraft('Existing', '   ')).toBe('Existing');
  });

  it('manages Push-to-Talk lifecycle, prevents duplicate sessions, and cleans up on end/dispose', () => {
    const states: VoiceRecognitionState[] = [];
    const interims: string[] = [];
    const finals: string[] = [];
    const errors: VoiceError[] = [];
    let endedCount = 0;

    const controller = createSpeechRecognitionController({
      language: 'hi-IN',
      continuous: false,
      constructorOverride: MockSpeechRecognition as unknown as SpeechRecognitionConstructorLike,
      onStateChange: (s) => states.push(s),
      onInterimTranscript: (txt) => interims.push(txt),
      onFinalTranscript: (txt) => finals.push(txt),
      onError: (e) => errors.push(e),
      onEnded: () => {
        endedCount += 1;
      },
    });

    expect(controller.start()).toBe(true);
    // Duplicate start while session is active must be rejected
    expect(controller.start()).toBe(false);
    expect(MockSpeechRecognition.instances).toHaveLength(1);

    const inst = MockSpeechRecognition.instances[0]!;
    expect(inst.lang).toBe('hi-IN');
    expect(inst.continuous).toBe(false);
    expect(inst.interimResults).toBe(true);

    inst.onstart?.();
    inst.onresult?.(makeRecognitionEvent([{ transcript: 'आज का', isFinal: false }]));
    inst.onresult?.(makeRecognitionEvent([{ transcript: 'आज के काम दिखाओ', isFinal: true }]));
    controller.stop();
    expect(inst.stopCalls).toBe(1);

    inst.onend?.();

    expect(states).toEqual(['requesting_permission', 'listening', 'processing', 'idle']);
    expect(interims).toEqual(['आज का', '', '']);
    expect(finals).toEqual(['आज के काम दिखाओ']);
    expect(errors).toEqual([]);
    expect(endedCount).toBe(1);
    expect(controller.isActive()).toBe(false);
    // Listeners detached on end to prevent memory leaks
    expect(inst.onresult).toBeNull();
    expect(inst.onend).toBeNull();
  });

  it('handles permission-denied errors cleanly, supports abort recovery, and disposes safely', () => {
    const states: VoiceRecognitionState[] = [];
    const errors: VoiceError[] = [];

    const controller = createSpeechRecognitionController({
      language: 'en-IN',
      continuous: true,
      constructorOverride: MockSpeechRecognition as unknown as SpeechRecognitionConstructorLike,
      onStateChange: (s) => states.push(s),
      onFinalTranscript: vi.fn(),
      onError: (e) => errors.push(e),
    });

    expect(controller.start()).toBe(true);
    const inst = MockSpeechRecognition.instances[0]!;
    inst.onerror?.({ error: 'not-allowed' });
    inst.onend?.();

    expect(errors[0]?.code).toBe('PERMISSION_DENIED');
    expect(states).toContain('error');
    expect(controller.isActive()).toBe(false);

    // Restart after recoverable error works cleanly
    expect(controller.start()).toBe(true);
    const inst2 = MockSpeechRecognition.instances[1]!;
    inst2.onstart?.();
    controller.abort();
    expect(inst2.abortCalls).toBe(1);
    expect(controller.getState()).toBe('idle');

    // Dispose detaches and aborts any active session, blocking future starts
    expect(controller.start()).toBe(true);
    const inst3 = MockSpeechRecognition.instances[2]!;
    controller.dispose();
    expect(inst3.abortCalls).toBe(1);
    expect(controller.start()).toBe(false);
  });

  it('reports UNSUPPORTED_BROWSER when SpeechRecognition constructor is absent', () => {
    const states: VoiceRecognitionState[] = [];
    const errors: VoiceError[] = [];
    const controller = createSpeechRecognitionController({
      language: 'en-IN',
      continuous: false,
      constructorOverride: null,
      onStateChange: (s) => states.push(s),
      onFinalTranscript: vi.fn(),
      onError: (e) => errors.push(e),
    });

    expect(controller.start()).toBe(false);
    expect(states).toEqual(['unsupported']);
    expect(errors[0]?.code).toBe('UNSUPPORTED_BROWSER');
  });
});
