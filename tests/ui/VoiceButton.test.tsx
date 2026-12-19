import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { VoiceButton } from '@/components/chat/VoiceButton';
import type {
  SpeechRecognitionConstructorLike,
  SpeechRecognitionErrorEventLike,
  SpeechRecognitionInstanceLike,
  SpeechRecognitionResultEventLike,
  VoiceCapabilities,
} from '@/lib/voice/types';

class DomMockRecognition implements SpeechRecognitionInstanceLike {
  static instances: DomMockRecognition[] = [];
  lang = '';
  continuous = false;
  interimResults = false;
  maxAlternatives = 1;
  onstart: (() => void) | null = null;
  onend: (() => void) | null = null;
  onresult: ((event: SpeechRecognitionResultEventLike) => void) | null = null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null = null;
  startCount = 0;
  stopCount = 0;
  abortCount = 0;

  constructor() {
    DomMockRecognition.instances.push(this);
  }
  start() {
    this.startCount += 1;
  }
  stop() {
    this.stopCount += 1;
  }
  abort() {
    this.abortCount += 1;
  }
}

const SUPPORTED_CAPS: VoiceCapabilities = {
  speechRecognitionSupported: true,
  speechSynthesisSupported: true,
  isSecureContext: true,
  microphonePermission: 'prompt',
};

const UNSUPPORTED_CAPS: VoiceCapabilities = {
  speechRecognitionSupported: false,
  speechSynthesisSupported: false,
  isSecureContext: true,
  microphonePermission: 'unknown',
};

function makeResultEvent(text: string, isFinal: boolean): SpeechRecognitionResultEventLike {
  const alt = { transcript: text, confidence: 0.9 };
  const row = { isFinal, length: 1, item: () => alt, 0: alt };
  const list = Object.assign([], [row], { item: () => row });
  return { resultIndex: 0, results: list };
}

describe('WP-7B VoiceButton UI & Accessibility Tests', () => {
  afterEach(() => {
    DomMockRecognition.instances = [];
    vi.restoreAllMocks();
  });

  it('renders clear fallback explanation and disables mic when browser speech recognition is unsupported', () => {
    render(
      <VoiceButton
        language="en-IN"
        listeningMode="push-to-talk"
        capabilitiesOverride={UNSUPPORTED_CAPS}
        onFinalTranscript={vi.fn()}
      />,
    );

    const micBtn = screen.getByRole('button', { name: 'Voice input unsupported in this browser' });
    expect(micBtn).toBeDisabled();
    expect(screen.getByTestId('voice-unsupported-notice')).toHaveTextContent(/Chrome or Edge/i);
  });

  it('handles Push-to-Talk start, interim hearing, final transcript delivery, and duplicate-start guard', () => {
    const onFinal = vi.fn();
    const onBeforeStart = vi.fn();

    render(
      <VoiceButton
        language="en-IN"
        listeningMode="push-to-talk"
        capabilitiesOverride={SUPPORTED_CAPS}
        recognitionConstructorOverride={
          DomMockRecognition as unknown as SpeechRecognitionConstructorLike
        }
        onBeforeStartListening={onBeforeStart}
        onFinalTranscript={onFinal}
      />,
    );

    const speakBtn = screen.getByRole('button', { name: 'Speak task (EN / Hinglish)' });
    expect(speakBtn).toHaveAttribute('aria-pressed', 'false');

    fireEvent.click(speakBtn);
    expect(onBeforeStart).toHaveBeenCalledTimes(1);
    expect(DomMockRecognition.instances).toHaveLength(1);
    const inst = DomMockRecognition.instances[0]!;
    expect(inst.lang).toBe('en-IN');
    expect(inst.continuous).toBe(false);

    act(() => {
      inst.onstart?.();
    });
    expect(
      screen.getByRole('button', { name: 'Stop voice input (EN / Hinglish)' }),
    ).toHaveAttribute('aria-pressed', 'true');

    act(() => {
      inst.onresult?.(makeResultEvent('Kal milk', false));
    });
    expect(screen.getByTestId('voice-interim-preview')).toHaveTextContent('Kal milk');

    act(() => {
      inst.onresult?.(makeResultEvent('Kal milk lana add karo', true));
    });
    expect(onFinal).toHaveBeenCalledWith('Kal milk lana add karo', 'en-IN');

    // Second click stops active recognition rather than spawning duplicate session
    fireEvent.click(screen.getByRole('button', { name: 'Stop voice input (EN / Hinglish)' }));
    expect(inst.stopCount).toBe(1);
    expect(DomMockRecognition.instances).toHaveLength(1);

    act(() => {
      inst.onend?.();
    });
    expect(screen.getByTestId('voice-status-text')).toHaveTextContent(
      'Transcript added to input box for review.',
    );
  });

  it('supports Continuous Listening activation, Escape abort, language toggle, error recovery, and unmount cleanup', () => {
    const onLangChange = vi.fn();
    const { rerender, unmount } = render(
      <VoiceButton
        language="en-IN"
        listeningMode="continuous"
        capabilitiesOverride={SUPPORTED_CAPS}
        recognitionConstructorOverride={
          DomMockRecognition as unknown as SpeechRecognitionConstructorLike
        }
        onLanguageChange={onLangChange}
        onFinalTranscript={vi.fn()}
      />,
    );

    const switchBtn = screen.getByRole('button', {
      name: /Switch voice language to Hindi/i,
    });
    fireEvent.click(switchBtn);
    expect(onLangChange).toHaveBeenCalledWith('hi-IN');

    rerender(
      <VoiceButton
        language="hi-IN"
        listeningMode="continuous"
        capabilitiesOverride={SUPPORTED_CAPS}
        recognitionConstructorOverride={
          DomMockRecognition as unknown as SpeechRecognitionConstructorLike
        }
        onLanguageChange={onLangChange}
        onFinalTranscript={vi.fn()}
      />,
    );

    const startBtn = screen.getByRole('button', {
      name: 'Start continuous voice input (हिन्दी)',
    });
    fireEvent.click(startBtn);
    const inst1 = DomMockRecognition.instances[0]!;
    expect(inst1.lang).toBe('hi-IN');
    expect(inst1.continuous).toBe(true);

    // Permission error renders alert banner cleanly and allows dismiss
    act(() => {
      inst1.onerror?.({ error: 'not-allowed' });
      inst1.onend?.();
    });
    expect(screen.getByTestId('voice-error-banner')).toHaveTextContent(/permission was denied/i);
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(screen.queryByTestId('voice-error-banner')).toBeNull();

    // Restart and abort via Escape
    fireEvent.click(startBtn);
    const inst2 = DomMockRecognition.instances[1]!;
    act(() => {
      inst2.onstart?.();
    });
    const stopBtn = screen.getByRole('button', {
      name: 'Stop continuous voice input (हिन्दी)',
    });
    fireEvent.keyDown(stopBtn, { key: 'Escape' });
    expect(inst2.abortCount).toBe(1);

    // Start again then unmount cleanly -> ensures abort cleanup on unmount
    fireEvent.click(startBtn);
    const inst3 = DomMockRecognition.instances[2]!;
    act(() => {
      inst3.onstart?.();
    });
    unmount();
    expect(inst3.abortCount).toBe(1);
  });

  it('FIND-7-01: supports quick pointer tap (<250ms), long hold (>=250ms), second tap stop, pointercancel, lostpointercapture, duplicate guards, and active stop when disabled', () => {
    vi.useFakeTimers();
    try {
      const { rerender } = render(
        <VoiceButton
          language="en-IN"
          listeningMode="push-to-talk"
          capabilitiesOverride={SUPPORTED_CAPS}
          recognitionConstructorOverride={
            DomMockRecognition as unknown as SpeechRecognitionConstructorLike
          }
          onFinalTranscript={vi.fn()}
        />,
      );

      const getMicBtn = () => screen.getByRole('button', { name: /Stop voice input|Speak task/i });

      // 1. Quick pointer tap: pointerDown -> pointerUp (<250ms) -> trailing click must NOT self-cancel
      fireEvent.pointerDown(getMicBtn(), { pointerId: 1, pointerType: 'mouse', button: 0 });
      expect(DomMockRecognition.instances).toHaveLength(1);
      const inst1 = DomMockRecognition.instances[0]!;
      act(() => {
        inst1.onstart?.();
        vi.advanceTimersByTime(60);
      });
      // Duplicate pointerDown while already active must be ignored
      fireEvent.pointerDown(getMicBtn(), { pointerId: 1, pointerType: 'mouse', button: 0 });
      expect(DomMockRecognition.instances).toHaveLength(1);

      fireEvent.pointerUp(getMicBtn(), { pointerId: 1, pointerType: 'mouse', button: 0 });
      fireEvent.click(getMicBtn());
      expect(inst1.stopCount).toBe(0);
      expect(getMicBtn()).toHaveAttribute('aria-pressed', 'true');

      // 2. Second explicit tap stops cleanly
      fireEvent.pointerDown(getMicBtn(), { pointerId: 2, pointerType: 'touch' });
      vi.advanceTimersByTime(40);
      fireEvent.pointerUp(getMicBtn(), { pointerId: 2, pointerType: 'touch' });
      fireEvent.click(getMicBtn());
      expect(inst1.stopCount).toBe(1);
      act(() => {
        inst1.onend?.();
      });

      // 3. Long press (>=250ms): pointerDown -> hold -> pointerUp stops on release, trailing click ignored
      fireEvent.pointerDown(getMicBtn(), { pointerId: 3, pointerType: 'touch' });
      expect(DomMockRecognition.instances).toHaveLength(2);
      const inst2 = DomMockRecognition.instances[1]!;
      act(() => {
        inst2.onstart?.();
        vi.advanceTimersByTime(320);
      });
      fireEvent.pointerUp(getMicBtn(), { pointerId: 3, pointerType: 'touch' });
      fireEvent.click(getMicBtn());
      expect(inst2.stopCount).toBe(1);
      expect(DomMockRecognition.instances).toHaveLength(2);
      act(() => {
        inst2.onend?.();
      });

      // 4. Pointer cancellation before 250ms aborts interrupted touch cleanly
      fireEvent.pointerDown(getMicBtn(), { pointerId: 4, pointerType: 'touch' });
      const inst3 = DomMockRecognition.instances[2]!;
      act(() => {
        inst3.onstart?.();
        vi.advanceTimersByTime(50);
      });
      fireEvent.pointerCancel(getMicBtn(), { pointerId: 4 });
      expect(inst3.abortCount).toBe(1);
      expect(getMicBtn()).toHaveAttribute('aria-pressed', 'false');

      // 5. Lost pointer capture during long hold (>=250ms) stops capture gracefully
      fireEvent.pointerDown(getMicBtn(), { pointerId: 5, pointerType: 'mouse', button: 0 });
      const inst4 = DomMockRecognition.instances[3]!;
      act(() => {
        inst4.onstart?.();
        vi.advanceTimersByTime(300);
      });
      fireEvent.lostPointerCapture(getMicBtn(), { pointerId: 5 });
      expect(inst4.stopCount).toBe(1);
      act(() => {
        inst4.onend?.();
      });

      // 6. Active Stop remains enabled when `disabled` flips true mid-listening (FIND-7-02)
      fireEvent.pointerDown(getMicBtn(), { pointerId: 6, pointerType: 'mouse', button: 0 });
      const inst5 = DomMockRecognition.instances[4]!;
      act(() => {
        inst5.onstart?.();
      });
      rerender(
        <VoiceButton
          language="en-IN"
          listeningMode="push-to-talk"
          disabled={true}
          capabilitiesOverride={SUPPORTED_CAPS}
          recognitionConstructorOverride={
            DomMockRecognition as unknown as SpeechRecognitionConstructorLike
          }
          onFinalTranscript={vi.fn()}
        />,
      );
      expect(getMicBtn()).not.toBeDisabled();
      fireEvent.click(getMicBtn());
      expect(inst5.stopCount).toBe(1);
      act(() => {
        inst5.onend?.();
      });
      expect(getMicBtn()).toBeDisabled();

      // 7. Keyboard activation (click without pointerDown) still toggles start/stop cleanly
      rerender(
        <VoiceButton
          language="en-IN"
          listeningMode="push-to-talk"
          disabled={false}
          capabilitiesOverride={SUPPORTED_CAPS}
          recognitionConstructorOverride={
            DomMockRecognition as unknown as SpeechRecognitionConstructorLike
          }
          onFinalTranscript={vi.fn()}
        />,
      );
      fireEvent.click(getMicBtn());
      const inst6 = DomMockRecognition.instances[5]!;
      act(() => {
        inst6.onstart?.();
      });
      expect(getMicBtn()).toHaveAttribute('aria-pressed', 'true');
      fireEvent.click(getMicBtn());
      expect(inst6.stopCount).toBe(1);
    } finally {
      vi.useRealTimers();
    }
  });
});
