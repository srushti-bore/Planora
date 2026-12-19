import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createSpeechSynthesisController,
  getAvailableSpeechVoices,
  inferSpeechLocale,
  isSpeechSynthesisSupported,
  sanitizeTextForSpeech,
  selectBestSpeechVoice,
  subscribeSpeechVoicesChanged,
  type SpeechSynthesisLike,
  type SpeechUtteranceLike,
  type SpeechVoiceLike,
} from '@/lib/voice/speech-synthesis';
import type { VoiceError, VoiceSynthesisState } from '@/lib/voice/types';

function makeMockSynth(voices: SpeechVoiceLike[] = []): SpeechSynthesisLike & {
  spoken: SpeechUtteranceLike[];
  cancelCalls: number;
  listeners: Set<() => void>;
  triggerVoicesChanged: () => void;
} {
  const spoken: SpeechUtteranceLike[] = [];
  const listeners = new Set<() => void>();
  return {
    spoken,
    cancelCalls: 0,
    listeners,
    speaking: false,
    pending: false,
    getVoices: () => voices,
    speak: (utterance) => {
      spoken.push(utterance);
    },
    cancel() {
      this.cancelCalls += 1;
    },
    addEventListener: (_type, listener) => {
      listeners.add(listener);
    },
    removeEventListener: (_type, listener) => {
      listeners.delete(listener);
    },
    triggerVoicesChanged: () => {
      for (const listener of listeners) listener();
    },
  };
}

function makeUtterance(text: string): SpeechUtteranceLike {
  return {
    text,
    lang: '',
    voice: null,
    rate: 1,
    pitch: 1,
    onstart: null,
    onend: null,
    onerror: null,
  };
}

const SAMPLE_VOICES: SpeechVoiceLike[] = [
  { voiceURI: 'us-en', name: 'US English', lang: 'en-US', default: true },
  { voiceURI: 'in-en', name: 'Indian English', lang: 'en-IN' },
  { voiceURI: 'in-hi', name: 'Hindi India', lang: 'hi-IN' },
];

describe('WP-7C Stage 1 Speech Synthesis & Voice Selection', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('detects support safely and handles async voiceschanged listeners', () => {
    expect(isSpeechSynthesisSupported(null)).toBe(false);
    const synth = makeMockSynth(SAMPLE_VOICES);
    expect(isSpeechSynthesisSupported(synth)).toBe(true);
    expect(getAvailableSpeechVoices(synth)).toHaveLength(3);

    const onVoices = vi.fn();
    const unsubscribe = subscribeSpeechVoicesChanged(onVoices, synth);
    synth.triggerVoicesChanged();
    expect(onVoices).toHaveBeenCalledTimes(1);

    unsubscribe();
    synth.triggerVoicesChanged();
    expect(onVoices).toHaveBeenCalledTimes(1);
  });

  it('sanitizes markdown/code noise and selects best matching voice by script, preference, or explicit URI', () => {
    expect(
      sanitizeTextForSpeech('**Added** `Buy milk` — see [task](http://x) ```json {}```!'),
    ).toBe('Added Buy milk — see task !');

    expect(inferSpeechLocale('Task added for tomorrow.', 'en-IN')).toBe('en-IN');
    expect(inferSpeechLocale('आज के बचे हुए काम दिखाओ', 'en-IN')).toBe('hi-IN');

    expect(selectBestSpeechVoice(SAMPLE_VOICES, 'en-IN', 'Created task')?.voiceURI).toBe('in-en');
    expect(selectBestSpeechVoice(SAMPLE_VOICES, 'en-IN', 'कार्य जोड़ा गया')?.voiceURI).toBe('in-hi');
    expect(selectBestSpeechVoice(SAMPLE_VOICES, 'en-IN', 'Created task', 'us-en')?.voiceURI).toBe(
      'us-en',
    );
    expect(
      selectBestSpeechVoice([{ voiceURI: 'en-gb', name: 'UK', lang: 'en-GB' }], 'en-IN', 'Hi')
        ?.voiceURI,
    ).toBe('en-gb');
    expect(selectBestSpeechVoice([], 'hi-IN', 'Hi')).toBeNull();
  });

  it('prevents duplicate playback, ignores benign cancel errors, reports real errors, and cleans up on dispose', () => {
    const synth = makeMockSynth(SAMPLE_VOICES);
    const states: Array<[VoiceSynthesisState, string | null]> = [];
    const errors: Array<VoiceError | null> = [];

    const controller = createSpeechSynthesisController({
      synthesisOverride: synth,
      utteranceFactory: makeUtterance,
      onStateChange: (s, id) => states.push([s, id]),
      onError: (e) => errors.push(e),
    });

    expect(controller.speak('msg-1', 'Added task Buy milk.', 'en-IN')).toBe(true);
    expect(synth.spoken).toHaveLength(1);
    expect(synth.spoken[0]?.lang).toBe('en-IN');
    expect(controller.getActiveMessageId()).toBe('msg-1');

    // Speaking msg-2 immediately cancels msg-1 cleanly before queueing msg-2
    expect(controller.speak('msg-2', 'कार्य पूरा हुआ', 'en-IN')).toBe(true);
    expect(synth.cancelCalls).toBeGreaterThanOrEqual(1);
    expect(synth.spoken).toHaveLength(2);
    expect(synth.spoken[1]?.lang).toBe('hi-IN');

    // Manual stop cancels cleanly without surfacing an error
    controller.stop();
    expect(controller.getState()).toBe('idle');
    expect(controller.getActiveMessageId()).toBeNull();

    // Non-cancel synthesis error updates state cleanly
    expect(controller.speak('msg-3', 'Hello', 'en-IN')).toBe(true);
    synth.spoken[2]?.onerror?.({ error: 'synthesis-failed' });
    expect(controller.getState()).toBe('error');
    expect(errors.at(-1)?.code).toBe('SYNTHESIS_FAILED');

    // Dispose stops active playback cleanly and blocks further speak calls
    expect(controller.speak('msg-4', 'Will abort on unmount', 'en-IN')).toBe(true);
    controller.dispose();
    expect(controller.speak('msg-5', 'Blocked after dispose', 'en-IN')).toBe(false);
  });

  it('handles unsupported browsers safely on speak', () => {
    const errors: Array<VoiceError | null> = [];
    const states: VoiceSynthesisState[] = [];
    const controller = createSpeechSynthesisController({
      synthesisOverride: null,
      utteranceFactory: makeUtterance,
      onStateChange: (s) => states.push(s),
      onError: (e) => errors.push(e),
    });

    expect(controller.speak('msg-1', 'Hello', 'en-IN')).toBe(false);
    expect(states).toEqual(['unsupported']);
    expect(errors[0]?.code).toBe('UNSUPPORTED_BROWSER');
  });
});
