import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type {
  SpeechSynthesisLike,
  SpeechUtteranceLike,
  SpeechVoiceLike,
} from '@/lib/voice/speech-synthesis';
import { useSpeechPlayback } from '@/lib/voice/use-speech-playback';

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

function createDynamicSynth(initialVoices: SpeechVoiceLike[]) {
  let voices = initialVoices;
  const spoken: SpeechUtteranceLike[] = [];
  let cancelCount = 0;
  const listeners = new Set<() => void>();

  const synth: SpeechSynthesisLike = {
    getVoices: () => voices,
    speak: (u) => {
      spoken.push(u);
    },
    cancel: () => {
      cancelCount += 1;
    },
    addEventListener: (_t, l) => listeners.add(l),
    removeEventListener: (_t, l) => listeners.delete(l),
  };

  return {
    synth,
    spoken,
    getCancelCount: () => cancelCount,
    emitVoices: (next: SpeechVoiceLike[]) => {
      voices = next;
      for (const l of listeners) l();
    },
  };
}

function PlaybackProbe({ synth }: { synth: SpeechSynthesisLike | null }) {
  const {
    isSupported,
    voices,
    selectedVoiceURI,
    setSelectedVoiceURI,
    synthesisState,
    activeMessageId,
    speakMessage,
    stopSpeaking,
  } = useSpeechPlayback({ synthesisOverride: synth, utteranceFactory: makeUtterance });

  return (
    <div>
      <span data-testid="tts-supported">{String(isSupported)}</span>
      <span data-testid="tts-voice-count">{voices.length}</span>
      <span data-testid="tts-selected-uri">{selectedVoiceURI ?? 'auto'}</span>
      <span data-testid="tts-state">{synthesisState}</span>
      <span data-testid="tts-active-id">{activeMessageId ?? 'none'}</span>
      <button type="button" onClick={() => setSelectedVoiceURI('hi-voice')}>
        Select Hindi Voice
      </button>
      <button
        type="button"
        onClick={() => speakMessage('msg-a', 'Your task has been created.', 'en-IN')}
      >
        Play A
      </button>
      <button type="button" onClick={stopSpeaking}>
        Stop TTS
      </button>
    </div>
  );
}

describe('WP-7C Stage 2-3 useSpeechPlayback Hook Tests', () => {
  afterEach(() => {
    window.localStorage.clear();
  });

  it('reacts to async voiceschanged, persists explicit voice selection, plays/stops, and cancels on unmount', () => {
    const mock = createDynamicSynth([]);
    const { unmount } = render(<PlaybackProbe synth={mock.synth} />);

    expect(screen.getByTestId('tts-supported')).toHaveTextContent('true');
    expect(screen.getByTestId('tts-voice-count')).toHaveTextContent('0');

    act(() => {
      mock.emitVoices([
        { voiceURI: 'en-voice', name: 'Indian English', lang: 'en-IN' },
        { voiceURI: 'hi-voice', name: 'Hindi', lang: 'hi-IN' },
      ]);
    });
    expect(screen.getByTestId('tts-voice-count')).toHaveTextContent('2');

    fireEvent.click(screen.getByRole('button', { name: 'Select Hindi Voice' }));
    expect(screen.getByTestId('tts-selected-uri')).toHaveTextContent('hi-voice');

    fireEvent.click(screen.getByRole('button', { name: 'Play A' }));
    expect(screen.getByTestId('tts-state')).toHaveTextContent('speaking');
    expect(screen.getByTestId('tts-active-id')).toHaveTextContent('msg-a');
    expect(mock.spoken[0]?.voice?.voiceURI).toBe('hi-voice');

    act(() => {
      mock.spoken[0]?.onend?.();
    });
    expect(screen.getByTestId('tts-state')).toHaveTextContent('idle');
    expect(screen.getByTestId('tts-active-id')).toHaveTextContent('none');

    // Start playing and unmount -> automatically cancels speech cleanly
    fireEvent.click(screen.getByRole('button', { name: 'Play A' }));
    const cancelsBeforeUnmount = mock.getCancelCount();
    unmount();
    expect(mock.getCancelCount()).toBeGreaterThan(cancelsBeforeUnmount);
  });

  it('degrades gracefully when speechSynthesis is unsupported', () => {
    render(<PlaybackProbe synth={null} />);
    expect(screen.getByTestId('tts-supported')).toHaveTextContent('false');
    fireEvent.click(screen.getByRole('button', { name: 'Play A' }));
    expect(screen.getByTestId('tts-state')).toHaveTextContent('unsupported');
  });
});
