import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { SWRConfig } from 'swr';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ChatPanel } from '@/components/chat/ChatPanel';
import { SettingsView } from '@/components/tasks/SettingsView';
import { ThemeProvider } from '@/components/ui/ThemeProvider';
import type {
  SpeechSynthesisLike,
  SpeechUtteranceLike,
  SpeechVoiceLike,
} from '@/lib/voice/speech-synthesis';
import type {
  SpeechRecognitionConstructorLike,
  SpeechRecognitionErrorEventLike,
  SpeechRecognitionInstanceLike,
  SpeechRecognitionResultEventLike,
  VoiceCapabilities,
} from '@/lib/voice/types';
import {
  resetVoicePreferencesCacheForTesting,
  updateVoicePreferences,
} from '@/lib/voice/voice-preferences';
import type { PlanoraChatUIMessage } from '@/validation/chat.schema';
import type { UsageHistoryResponseDto } from '@/validation/usage.schema';

const mockUseChat = vi.fn();

vi.mock('@ai-sdk/react', () => ({
  useChat: (opts: unknown) => mockUseChat(opts),
}));

class IntegratedMockRecognition implements SpeechRecognitionInstanceLike {
  static instances: IntegratedMockRecognition[] = [];
  lang = '';
  continuous = false;
  interimResults = false;
  maxAlternatives = 1;
  onstart: (() => void) | null = null;
  onend: (() => void) | null = null;
  onresult: ((event: SpeechRecognitionResultEventLike) => void) | null = null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null = null;

  constructor() {
    IntegratedMockRecognition.instances.push(this);
  }
  start() {}
  stop() {}
  abort() {}
}

function makeFinalEvent(text: string): SpeechRecognitionResultEventLike {
  const alt = { transcript: text, confidence: 0.94 };
  const row = { isFinal: true, length: 1, item: () => alt, 0: alt };
  const list = Object.assign([], [row], { item: () => row });
  return { resultIndex: 0, results: list };
}

function makeSynthStub(voices: SpeechVoiceLike[] = []): SpeechSynthesisLike & {
  spoken: SpeechUtteranceLike[];
  cancelCount: number;
} {
  const spoken: SpeechUtteranceLike[] = [];
  return {
    spoken,
    cancelCount: 0,
    getVoices: () => voices,
    speak: (u) => {
      spoken.push(u);
    },
    cancel() {
      this.cancelCount += 1;
    },
    addEventListener: () => {},
    removeEventListener: () => {},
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

function makeUsagePayload(status: 'OK' | 'BLOCKED' = 'OK'): UsageHistoryResponseDto {
  return {
    summary: {
      timeZone: 'Asia/Kolkata',
      monthKey: '2026-12',
      resetsAt: '2026-12-31T18:30:00.000Z',
      budgetInr: 25,
      warningThresholdInr: 20,
      warningThresholdPct: 80,
      spentInr: status === 'BLOCKED' ? 25 : 0.5,
      remainingInr: status === 'BLOCKED' ? 0 : 24.5,
      percentUsed: status === 'BLOCKED' ? 100 : 2,
      status,
      disclaimer: 'Application estimate.',
    },
    records: [],
  };
}

const SUPPORTED_CAPS: VoiceCapabilities = {
  speechRecognitionSupported: true,
  speechSynthesisSupported: true,
  isSecureContext: true,
  microphonePermission: 'granted',
};

describe('WP-7D ChatPanel & SettingsView Voice Integration Tests', () => {
  beforeEach(() => {
    window.localStorage.clear();
    resetVoicePreferencesCacheForTesting();
    IntegratedMockRecognition.instances = [];
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    window.localStorage.clear();
    resetVoicePreferencesCacheForTesting();
  });

  it('inserts speech transcript into composer without auto-sending (autoSend=false), supports editing before send, and supports Play/Stop & barge-in', async () => {
    const sendMessage = vi.fn(async () => {});
    const synth = makeSynthStub([{ voiceURI: 'in-en', name: 'Indian English', lang: 'en-IN' }]);

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = typeof input === 'string' ? input : input.toString();
        if (url === '/api/conversations' && init?.method === 'POST') {
          return new Response(
            JSON.stringify({
              conversation: {
                id: '33333333-3333-4333-8333-333333333333',
                userId: 'local-user',
                title: null,
                createdAt: '2026-12-18T10:00:00.000Z',
                updatedAt: '2026-12-18T10:00:00.000Z',
              },
            }),
            { status: 201 },
          );
        }
        if (url === '/api/conversations') {
          return new Response(JSON.stringify({ conversations: [] }), { status: 200 });
        }
        if (url.startsWith('/api/confirmations')) {
          return new Response(JSON.stringify({ actions: [] }), { status: 200 });
        }
        return new Response(JSON.stringify(makeUsagePayload('OK')), { status: 200 });
      }),
    );

    const assistantMsg: PlanoraChatUIMessage = {
      id: 'ast-tts-1',
      role: 'assistant',
      parts: [{ type: 'text', text: 'Created Buy milk for tomorrow.' }],
    };

    mockUseChat.mockReturnValue({
      messages: [assistantMsg],
      status: 'ready',
      error: undefined,
      sendMessage,
      setMessages: vi.fn(),
      stop: vi.fn(),
      regenerate: vi.fn(),
      clearError: vi.fn(),
    });

    render(
      <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
        <ChatPanel
          voiceCapabilitiesOverride={SUPPORTED_CAPS}
          recognitionConstructorOverride={
            IntegratedMockRecognition as unknown as SpeechRecognitionConstructorLike
          }
          synthesisOverride={synth}
          utteranceFactory={makeUtterance}
        />
      </SWRConfig>,
    );

    // Manual Listen button has >=44px mobile touch target (FIND-7-03), speaks reply, and stops on barge-in
    const listenBtn = screen.getByRole('button', { name: 'Listen to assistant reply' });
    expect(listenBtn.className).toContain('min-h-[44px]');
    expect(listenBtn.className).toContain('min-w-[44px]');
    fireEvent.click(listenBtn);
    expect(synth.spoken).toHaveLength(1);
    expect(synth.spoken[0]?.text).toBe('Created Buy milk for tomorrow.');
    const stopAudioBtn = screen.getByRole('button', { name: 'Stop speaking assistant reply' });
    expect(stopAudioBtn.className).toContain('min-h-[44px]');
    expect(stopAudioBtn.className).toContain('min-w-[44px]');

    // Starting voice recognition triggers TTS barge-in cancellation automatically
    const speakBtn = screen.getByRole('button', { name: 'Speak task (EN / Hinglish)' });
    fireEvent.click(speakBtn);
    expect(synth.cancelCount).toBeGreaterThanOrEqual(1);

    const inst = IntegratedMockRecognition.instances[0]!;
    act(() => {
      inst.onstart?.();
      inst.onresult?.(makeFinalEvent('Kal milk lana'));
      inst.onend?.();
    });

    // Must NOT auto-send; transcript stays in #workspace-chat-input for manual review & editing
    expect(sendMessage).not.toHaveBeenCalled();
    const input = screen.getByLabelText('Message AI task assistant') as HTMLTextAreaElement;
    expect(input.value).toBe('Kal milk lana');

    fireEvent.change(input, { target: { value: 'Kal shaam 6 baje milk lana add karo' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));

    await waitFor(() => {
      expect(sendMessage).toHaveBeenCalledTimes(1);
    });
    expect(sendMessage).toHaveBeenCalledWith(
      { text: 'Kal shaam 6 baje milk lana add karo' },
      { body: { conversationId: '33333333-3333-4333-8333-333333333333' } },
    );
  });

  it('supports optional autoSend and autoSpeak when enabled and disables voice when ₹25 budget is blocked', async () => {
    const sendMessage = vi.fn(async () => {});
    const synth = makeSynthStub([{ voiceURI: 'in-en', name: 'Indian English', lang: 'en-IN' }]);
    let capturedOnFinish: ((payload: { message: PlanoraChatUIMessage }) => void) | undefined;

    updateVoicePreferences({ autoSend: true, autoSpeak: true, language: 'en-IN' });

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = typeof input === 'string' ? input : input.toString();
        if (url === '/api/conversations' && init?.method === 'POST') {
          return new Response(
            JSON.stringify({
              conversation: {
                id: '33333333-3333-4333-8333-333333333333',
                userId: 'local-user',
                title: null,
                createdAt: '2026-12-18T10:00:00.000Z',
                updatedAt: '2026-12-18T10:00:00.000Z',
              },
            }),
            { status: 201 },
          );
        }
        if (url === '/api/conversations') {
          return new Response(JSON.stringify({ conversations: [] }), { status: 200 });
        }
        if (url.startsWith('/api/confirmations')) {
          return new Response(JSON.stringify({ actions: [] }), { status: 200 });
        }
        return new Response(JSON.stringify(makeUsagePayload('OK')), { status: 200 });
      }),
    );

    mockUseChat.mockImplementation((opts: { onFinish?: typeof capturedOnFinish }) => {
      capturedOnFinish = opts.onFinish;
      return {
        messages: [],
        status: 'ready',
        error: undefined,
        sendMessage,
        setMessages: vi.fn(),
        stop: vi.fn(),
        regenerate: vi.fn(),
        clearError: vi.fn(),
      };
    });

    const { unmount } = render(
      <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
        <ChatPanel
          voiceCapabilitiesOverride={SUPPORTED_CAPS}
          recognitionConstructorOverride={
            IntegratedMockRecognition as unknown as SpeechRecognitionConstructorLike
          }
          synthesisOverride={synth}
          utteranceFactory={makeUtterance}
        />
      </SWRConfig>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Speak task (EN / Hinglish)' }));
    const inst = IntegratedMockRecognition.instances[0]!;
    act(() => {
      inst.onstart?.();
      inst.onresult?.(makeFinalEvent('Show my pending tasks'));
      inst.onend?.();
    });

    await waitFor(() => {
      expect(sendMessage).toHaveBeenCalledWith(
        { text: 'Show my pending tasks' },
        { body: { conversationId: '33333333-3333-4333-8333-333333333333' } },
      );
    });

    // Auto-speak triggers when stream finishes and autoSpeak=true
    act(() => {
      capturedOnFinish?.({
        message: {
          id: 'ast-auto-1',
          role: 'assistant',
          parts: [{ type: 'text', text: 'You have 2 pending tasks.' }],
        },
      });
    });
    expect(synth.spoken).toHaveLength(1);
    expect(synth.spoken[0]?.text).toBe('You have 2 pending tasks.');

    // Verify ₹25 budget ceiling disables VoiceButton cleanly
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = typeof input === 'string' ? input : input.toString();
        if (url === '/api/usage') {
          return new Response(JSON.stringify(makeUsagePayload('BLOCKED')), { status: 200 });
        }
        if (url.startsWith('/api/confirmations')) {
          return new Response(JSON.stringify({ actions: [] }), { status: 200 });
        }
        return new Response(JSON.stringify({ conversations: [] }), { status: 200 });
      }),
    );

    unmount();
    render(
      <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
        <ChatPanel
          voiceCapabilitiesOverride={SUPPORTED_CAPS}
          recognitionConstructorOverride={
            IntegratedMockRecognition as unknown as SpeechRecognitionConstructorLike
          }
          synthesisOverride={synth}
          utteranceFactory={makeUtterance}
        />
      </SWRConfig>,
    );

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Speak task (EN / Hinglish)' })).toBeDisabled();
    });
  });

  it('persists Voice Assistant language, listening mode, autoSend, and autoSpeak toggles in SettingsView', () => {
    const { unmount } = render(
      <ThemeProvider>
        <SettingsView timeZone="Asia/Kolkata" activePeriod="night" />
      </ThemeProvider>,
    );

    expect(screen.getByTestId('voice-settings-section')).toBeInTheDocument();
    const autoSendBox = screen.getByLabelText(/Auto-send transcript/i) as HTMLInputElement;
    const autoSpeakBox = screen.getByLabelText(/Auto-speak assistant replies/i) as HTMLInputElement;
    expect(autoSendBox.checked).toBe(false);
    expect(autoSpeakBox.checked).toBe(false);

    fireEvent.click(screen.getByRole('button', { name: /Hindi \(हिन्दी\)/i }));
    fireEvent.click(screen.getByRole('button', { name: /Continuous Listening/i }));
    fireEvent.click(autoSendBox);
    fireEvent.click(autoSpeakBox);

    expect(autoSendBox.checked).toBe(true);
    expect(autoSpeakBox.checked).toBe(true);
    unmount();

    // Simulate reload by clearing only memory cache while keeping localStorage
    resetVoicePreferencesCacheForTesting();
    render(
      <ThemeProvider>
        <SettingsView timeZone="Asia/Kolkata" activePeriod="night" />
      </ThemeProvider>,
    );

    expect((screen.getByLabelText(/Auto-send transcript/i) as HTMLInputElement).checked).toBe(true);
    expect(
      (screen.getByLabelText(/Auto-speak assistant replies/i) as HTMLInputElement).checked,
    ).toBe(true);
    expect(screen.getByRole('button', { name: /Hindi \(हिन्दी\)/i })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByRole('button', { name: /Continuous Listening/i })).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    fireEvent.click(screen.getByRole('button', { name: 'Reset voice defaults' }));
    expect((screen.getByLabelText(/Auto-send transcript/i) as HTMLInputElement).checked).toBe(
      false,
    );
    expect(
      (screen.getByLabelText(/Auto-speak assistant replies/i) as HTMLInputElement).checked,
    ).toBe(false);
    // FIND-7-04: Theme Mode grid avoids 1024px 3-col crowding
    const themeGrid = screen.getByText('Theme Mode').parentElement?.querySelector('div.grid');
    expect(themeGrid?.className).toContain('xl:grid-cols-3');
  });

  it('FIND-7-02: prevents duplicate createConversation/sendMessage races during rapid continuous autoSend and releases guard after failure/retry', async () => {
    const sendMessage = vi.fn(async () => {});
    const synth = makeSynthStub([]);
    updateVoicePreferences({
      autoSend: true,
      listeningMode: 'continuous',
      language: 'en-IN',
    });

    let resolveConv!: (value: Response) => void;
    let createCalls = 0;
    let failFirstCreate = true;

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = typeof input === 'string' ? input : input.toString();
        if (url === '/api/conversations' && init?.method === 'POST') {
          createCalls += 1;
          if (failFirstCreate) {
            failFirstCreate = false;
            return new Response(JSON.stringify({ error: { message: 'Temporary DB error' } }), {
              status: 500,
            });
          }
          return new Promise<Response>((resolve) => {
            resolveConv = resolve;
          });
        }
        if (url === '/api/conversations') {
          return new Response(JSON.stringify({ conversations: [] }), { status: 200 });
        }
        if (url.startsWith('/api/confirmations')) {
          return new Response(JSON.stringify({ actions: [] }), { status: 200 });
        }
        return new Response(JSON.stringify(makeUsagePayload('OK')), { status: 200 });
      }),
    );

    mockUseChat.mockReturnValue({
      messages: [],
      status: 'ready',
      error: undefined,
      sendMessage,
      setMessages: vi.fn(),
      stop: vi.fn(),
      regenerate: vi.fn(),
      clearError: vi.fn(),
    });

    render(
      <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
        <ChatPanel
          voiceCapabilitiesOverride={SUPPORTED_CAPS}
          recognitionConstructorOverride={
            IntegratedMockRecognition as unknown as SpeechRecognitionConstructorLike
          }
          synthesisOverride={synth}
          utteranceFactory={makeUtterance}
        />
      </SWRConfig>,
    );

    fireEvent.click(
      screen.getByRole('button', { name: 'Start continuous voice input (EN / Hinglish)' }),
    );
    const inst = IntegratedMockRecognition.instances[0]!;
    act(() => {
      inst.onstart?.();
    });

    // 1. First createConversation fails -> guard releases AND spoken draft is preserved for retry
    act(() => {
      inst.onresult?.(makeFinalEvent('First spoken prompt'));
    });

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('Temporary DB error');
    });
    expect(createCalls).toBe(1);
    expect(sendMessage).not.toHaveBeenCalled();
    const composer = screen.getByLabelText('Message AI task assistant') as HTMLTextAreaElement;
    expect(composer.value).toBe('First spoken prompt');

    // 2. Retry succeeds asynchronously; a second rapid final chunk while pending MUST NOT create a duplicate conversation/send
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    act(() => {
      inst.onresult?.(makeFinalEvent('Second chunk during pending create'));
    });

    await waitFor(() => {
      expect(createCalls).toBe(2);
    });

    await act(async () => {
      resolveConv(
        new Response(
          JSON.stringify({
            conversation: {
              id: '33333333-3333-4333-8333-333333333333',
              userId: 'local-user',
              title: null,
              createdAt: '2026-12-18T10:00:00.000Z',
              updatedAt: '2026-12-18T10:00:00.000Z',
            },
          }),
          { status: 201 },
        ),
      );
    });

    await waitFor(() => {
      expect(sendMessage).toHaveBeenCalledTimes(1);
    });
    expect(sendMessage).toHaveBeenCalledWith(
      { text: 'First spoken prompt' },
      { body: { conversationId: '33333333-3333-4333-8333-333333333333' } },
    );
    // FIND-7-07: Second chunk appended while createConversation() was pending is preserved in composer
    expect(composer.value).toBe('Second chunk during pending create');

    // 3. Subsequent manual message after completion still submits normally (guard released)
    fireEvent.change(composer, { target: { value: 'Follow-up after completion' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    await waitFor(() => {
      expect(sendMessage).toHaveBeenCalledTimes(2);
    });
  });
});
