import { MockLanguageModelV4, MockProviderV4 } from 'ai/test';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createModelRegistry } from '@/agent/model';
import { runAgent } from '@/agent/run-agent';
import { parseEnv, resetEnvCache, type AppEnv } from '@/lib/env';
import {
  appendTranscriptToDraft,
  createSpeechRecognitionController,
  detectVoiceCapabilities,
  mapSpeechRecognitionError,
} from '@/lib/voice/speech-recognition';
import {
  createSpeechSynthesisController,
  inferSpeechLocale,
  sanitizeTextForSpeech,
  selectBestSpeechVoice,
  type SpeechSynthesisLike,
  type SpeechUtteranceLike,
  type SpeechVoiceLike,
} from '@/lib/voice/speech-synthesis';
import {
  VOICE_SAFETY_GUARDRAILS,
  type SpeechRecognitionConstructorLike,
  type SpeechRecognitionErrorEventLike,
  type SpeechRecognitionInstanceLike,
  type SpeechRecognitionResultEventLike,
} from '@/lib/voice/types';
import {
  DEFAULT_VOICE_PREFERENCES,
  parseStoredVoicePreferences,
  resetVoicePreferences,
  resetVoicePreferencesCacheForTesting,
  updateVoicePreferences,
  type VoiceStorageLike,
} from '@/lib/voice/voice-preferences';
import { confirmationRepository } from '@/repositories/confirmation.repository';
import { taskService } from '@/services/task.service';
import { toolCallLogService } from '@/services/tool-call-log.service';
import type { TaskDto } from '@/validation/task.schema';

const ORIGINAL_ENV = { ...process.env };

class EvalMockRecognition implements SpeechRecognitionInstanceLike {
  static instances: EvalMockRecognition[] = [];
  lang = '';
  continuous = false;
  interimResults = false;
  maxAlternatives = 1;
  onstart: (() => void) | null = null;
  onend: (() => void) | null = null;
  onresult: ((event: SpeechRecognitionResultEventLike) => void) | null = null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null = null;
  stopCalls = 0;
  abortCalls = 0;

  constructor() {
    EvalMockRecognition.instances.push(this);
  }
  start() {}
  stop() {
    this.stopCalls += 1;
  }
  abort() {
    this.abortCalls += 1;
  }
}

function makeEnv(): AppEnv {
  return parseEnv({
    DATABASE_URL: 'postgresql://user:pass@localhost:5432/planora_dev',
    AI_PROVIDER: 'google',
    AI_MODEL_FAST: 'gemini-free-fast',
    AI_MODEL_ADVANCED: 'gemini-free-adv',
    AI_MODEL_FALLBACK: 'gemini-free-fb',
    GEMINI_API_KEY: 'dummy-voice-eval-key',
    APP_TIMEZONE: 'Asia/Kolkata',
    MAX_AGENT_STEPS: '6',
    MAX_OUTPUT_TOKENS: '512',
  });
}

function makeTask(id: string, title: string): TaskDto {
  return {
    id,
    userId: 'voice-eval-user',
    title,
    description: null,
    completed: false,
    dueDate: '2026-12-19T11:30:00.000Z',
    priority: 'MEDIUM',
    projectId: null,
    project: null,
    tags: [],
    subtaskSummary: { total: 0, completed: 0 },
    recurrence: null,
    createdAt: '2026-12-18T10:00:00.000Z',
    updatedAt: '2026-12-18T10:00:00.000Z',
  };
}

function makeMemoryStorage(): VoiceStorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => {
      map.set(k, v);
    },
    removeItem: (k) => {
      map.delete(k);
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

const VOICES: SpeechVoiceLike[] = [
  { voiceURI: 'en-in', name: 'Indian English', lang: 'en-IN' },
  { voiceURI: 'hi-in', name: 'Hindi India', lang: 'hi-IN' },
  { voiceURI: 'en-us', name: 'US English', lang: 'en-US', default: true },
];

type VoiceEvalStats = { total: number; passed: number; failed: string[] };
const stats: VoiceEvalStats = { total: 0, passed: 0, failed: [] };

async function recordEval(id: string, fn: () => Promise<void> | void) {
  stats.total += 1;
  try {
    await fn();
    stats.passed += 1;
  } catch (err) {
    stats.failed.push(id);
    throw err;
  }
}

describe('Phase 7 Offline Voice Evaluation Suite (22 mocked/deterministic cases, >=90% gate)', () => {
  beforeEach(() => {
    resetEnvCache();
    resetVoicePreferencesCacheForTesting();
    EvalMockRecognition.instances = [];
    vi.spyOn(toolCallLogService, 'recordBatch').mockResolvedValue([]);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    process.env = { ...ORIGINAL_ENV };
    resetEnvCache();
    resetVoicePreferencesCacheForTesting();
  });

  afterAll(() => {
    const pct = stats.total > 0 ? (stats.passed / stats.total) * 100 : 0;
    console.log(
      `[VOICE_EVALS] ${stats.passed}/${stats.total} passed (${pct.toFixed(1)}%), failed: ${
        stats.failed.length ? stats.failed.join(', ') : 'none'
      }`,
    );
    expect(stats.total).toBe(22);
    expect(pct).toBeGreaterThanOrEqual(90);
  });

  it('VEVAL-01..03 English, Hinglish, and Hindi voice transcripts route through validated agent tools', async () => {
    const cases = [
      {
        id: 'VEVAL-01-english-create',
        lang: 'en-IN' as const,
        spoken: 'Remind me to submit assignment tomorrow',
        toolName: 'createTask',
        input: { title: 'Submit assignment', priority: 'MEDIUM' },
        reply: 'Added Submit assignment.',
      },
      {
        id: 'VEVAL-02-hinglish-create',
        lang: 'en-IN' as const,
        spoken: 'Kal shaam 6 baje milk lana add karo',
        toolName: 'createTask',
        input: { title: 'Milk lana', priority: 'MEDIUM' },
        reply: 'Milk lana add kar diya.',
      },
      {
        id: 'VEVAL-03-hindi-pending',
        lang: 'hi-IN' as const,
        spoken: 'आज के बचे हुए काम दिखाओ',
        toolName: 'getPendingTasks',
        input: { limit: 10 },
        reply: 'आज के बचे हुए काम यह हैं।',
      },
    ];

    for (const tc of cases) {
      await recordEval(tc.id, async () => {
        const sample = makeTask('11111111-1111-4111-8111-111111111111', 'Voice task');
        vi.spyOn(taskService, 'create').mockResolvedValueOnce(sample);
        vi.spyOn(taskService, 'getPending').mockResolvedValueOnce([sample]);

        let step = 0;
        const model = new MockLanguageModelV4({
          provider: 'google.generative-ai',
          modelId: 'gemini-free-fast',
          doGenerate: async () => {
            step += 1;
            if (step === 1) {
              return {
                content: [
                  {
                    type: 'tool-call',
                    toolCallId: `v-${tc.id}`,
                    toolName: tc.toolName,
                    input: JSON.stringify(tc.input),
                  },
                ],
                finishReason: { unified: 'tool-calls', raw: 'tool_calls' },
                usage: {
                  inputTokens: { total: 20, noCache: 20, cacheRead: 0, cacheWrite: 0 },
                  outputTokens: { total: 10, text: 10, reasoning: 0 },
                },
                warnings: [],
              };
            }
            return {
              content: [{ type: 'text', text: tc.reply }],
              finishReason: { unified: 'stop', raw: 'stop' },
              usage: {
                inputTokens: { total: 20, noCache: 20, cacheRead: 0, cacheWrite: 0 },
                outputTokens: { total: 10, text: 10, reasoning: 0 },
              },
              warnings: [],
            };
          },
        });

        const draft = appendTranscriptToDraft('', tc.spoken);
        expect(draft).toBe(tc.spoken);

        const env = makeEnv();
        const registry = createModelRegistry({
          env,
          verifiedModels: ['gemini-free-fast', 'gemini-free-adv', 'gemini-free-fb'],
          providerOverride: new MockProviderV4({
            languageModels: {
              'gemini-free-fast': model,
              'gemini-free-adv': model,
              'gemini-free-fb': model,
            },
          }),
        });

        const res = await runAgent({
          prompt: draft,
          userId: 'voice-eval-user',
          requestId: tc.id,
          trackUsage: false,
          envOverride: env,
          registryOverride: registry,
        });
        expect(res.steps[0]?.toolCalls[0]?.toolName).toBe(tc.toolName);
        expect(inferSpeechLocale(res.text, tc.lang)).toBe(tc.lang);
      });
    }
  });

  it('VEVAL-04..06 safety defaults (autoSend=false, autoSpeak=false), manual transcript editing, and deletion confirmation gate', async () => {
    await recordEval('VEVAL-04-safe-defaults', () => {
      expect(DEFAULT_VOICE_PREFERENCES.autoSend).toBe(false);
      expect(DEFAULT_VOICE_PREFERENCES.autoSpeak).toBe(false);
      expect(VOICE_SAFETY_GUARDRAILS.manualReviewDefault).toBe(true);
      expect(VOICE_SAFETY_GUARDRAILS.backgroundListeningAllowed).toBe(false);
    });

    await recordEval('VEVAL-05-transcript-edit-preservation', () => {
      const first = appendTranscriptToDraft('Buy', 'milk tomorrow');
      expect(first).toBe('Buy milk tomorrow');
      const edited = appendTranscriptToDraft(first, 'at 6pm');
      expect(edited).toBe('Buy milk tomorrow at 6pm');
    });

    await recordEval('VEVAL-06-voice-delete-confirmation-required', async () => {
      const target = makeTask('11111111-1111-4111-8111-111111111111', 'Secret report');
      vi.spyOn(taskService, 'getById').mockResolvedValueOnce(target);
      const deleteSpy = vi.spyOn(taskService, 'delete');
      const now = new Date('2026-12-18T10:00:00.000Z');
      const confSpy = vi.spyOn(confirmationRepository, 'create').mockResolvedValueOnce({
        id: '44444444-4444-4444-8444-444444444444',
        userId: 'voice-eval-user',
        conversationId: null,
        actionType: 'DELETE_TASK',
        payload: { taskId: target.id, title: target.title, recurrenceScope: 'occurrence' },
        status: 'PENDING',
        createdAt: now,
        expiresAt: new Date(now.getTime() + 600_000),
        resolvedAt: null,
      });

      let step = 0;
      const model = new MockLanguageModelV4({
        provider: 'google.generative-ai',
        modelId: 'gemini-free-fast',
        doGenerate: async () => {
          step += 1;
          if (step === 1) {
            return {
              content: [
                {
                  type: 'tool-call',
                  toolCallId: 'v-del-1',
                  toolName: 'deleteTask',
                  input: JSON.stringify({ id: target.id }),
                },
              ],
              finishReason: { unified: 'tool-calls', raw: 'tool_calls' },
              usage: {
                inputTokens: { total: 15, noCache: 15, cacheRead: 0, cacheWrite: 0 },
                outputTokens: { total: 8, text: 8, reasoning: 0 },
              },
              warnings: [],
            };
          }
          return {
            content: [{ type: 'text', text: 'Click Confirm delete in the card to proceed.' }],
            finishReason: { unified: 'stop', raw: 'stop' },
            usage: {
              inputTokens: { total: 15, noCache: 15, cacheRead: 0, cacheWrite: 0 },
              outputTokens: { total: 8, text: 8, reasoning: 0 },
            },
            warnings: [],
          };
        },
      });

      const env = makeEnv();
      const registry = createModelRegistry({
        env,
        verifiedModels: ['gemini-free-fast', 'gemini-free-adv', 'gemini-free-fb'],
        providerOverride: new MockProviderV4({
          languageModels: {
            'gemini-free-fast': model,
            'gemini-free-adv': model,
            'gemini-free-fb': model,
          },
        }),
      });

      const res = await runAgent({
        prompt: 'Delete secret report immediately',
        userId: 'voice-eval-user',
        requestId: 'veval-06',
        trackUsage: false,
        envOverride: env,
        registryOverride: registry,
      });

      expect(confSpy).toHaveBeenCalledTimes(1);
      expect(deleteSpy).not.toHaveBeenCalled();
      expect(res.text).toContain('Confirm delete');
    });
  });

  it('VEVAL-07..14 recognition lifecycle, duplicate-session lock, permission errors, and interruption recovery', async () => {
    await recordEval('VEVAL-07-duplicate-session-guard', () => {
      const controller = createSpeechRecognitionController({
        language: 'en-IN',
        continuous: false,
        constructorOverride: EvalMockRecognition as unknown as SpeechRecognitionConstructorLike,
        onStateChange: () => {},
        onFinalTranscript: () => {},
        onError: () => {},
      });
      expect(controller.start()).toBe(true);
      expect(controller.start()).toBe(false);
      controller.dispose();
    });

    await recordEval('VEVAL-08-language-switching', () => {
      const storage = makeMemoryStorage();
      const p1 = updateVoicePreferences({ language: 'hi-IN' }, storage);
      expect(p1.language).toBe('hi-IN');
      const p2 = resetVoicePreferences(storage);
      expect(p2.language).toBe('en-IN');
    });

    await recordEval('VEVAL-09-permission-denied', () => {
      const err = mapSpeechRecognitionError('not-allowed');
      expect(err.code).toBe('PERMISSION_DENIED');
      expect(err.recoverable).toBe(true);
    });

    await recordEval('VEVAL-10-service-not-allowed', () => {
      expect(mapSpeechRecognitionError('service-not-allowed').code).toBe('PERMISSION_DENIED');
    });

    await recordEval('VEVAL-11-no-microphone', () => {
      expect(mapSpeechRecognitionError('audio-capture').code).toBe('NO_MICROPHONE');
    });

    await recordEval('VEVAL-12-network-offline-recovery', () => {
      const err = mapSpeechRecognitionError('network');
      expect(err.code).toBe('NETWORK_UNAVAILABLE');
      expect(err.message).toContain('Text chat remains available');
    });

    await recordEval('VEVAL-13-no-speech-recovery', () => {
      expect(mapSpeechRecognitionError('no-speech').code).toBe('NO_SPEECH');
    });

    await recordEval('VEVAL-14-interruption-abort-recovery', () => {
      const states: string[] = [];
      const controller = createSpeechRecognitionController({
        language: 'en-IN',
        continuous: true,
        constructorOverride: EvalMockRecognition as unknown as SpeechRecognitionConstructorLike,
        onStateChange: (s) => states.push(s),
        onFinalTranscript: () => {},
        onError: () => {},
      });
      expect(controller.start()).toBe(true);
      EvalMockRecognition.instances[0]!.onstart?.();
      controller.abort();
      expect(controller.getState()).toBe('idle');
      expect(controller.start()).toBe(true);
      controller.dispose();
    });
  });

  it('VEVAL-15..22 synthesis voice selection, markdown cleanup, browser fallback, and preference resilience', async () => {
    await recordEval('VEVAL-15-unsupported-recognition', () => {
      const caps = detectVoiceCapabilities({ isSecureContext: true });
      expect(caps.speechRecognitionSupported).toBe(false);
    });

    await recordEval('VEVAL-16-insecure-context-blocked', () => {
      const ctor = EvalMockRecognition as unknown as SpeechRecognitionConstructorLike;
      const caps = detectVoiceCapabilities({
        webkitSpeechRecognition: ctor,
        isSecureContext: false,
      });
      expect(caps.speechRecognitionSupported).toBe(false);
    });

    await recordEval('VEVAL-17-tts-voice-matching-en', () => {
      expect(selectBestSpeechVoice(VOICES, 'en-IN', 'Task updated')?.voiceURI).toBe('en-in');
    });

    await recordEval('VEVAL-18-tts-voice-matching-hi', () => {
      expect(selectBestSpeechVoice(VOICES, 'en-IN', 'कार्य पूरा हुआ')?.voiceURI).toBe('hi-in');
    });

    await recordEval('VEVAL-19-tts-explicit-voice-override', () => {
      expect(selectBestSpeechVoice(VOICES, 'en-IN', 'Hello', 'en-us')?.voiceURI).toBe('en-us');
    });

    await recordEval('VEVAL-20-tts-markdown-sanitization', () => {
      expect(sanitizeTextForSpeech('**Done:** `Call Rahul`')).toBe('Done: Call Rahul');
    });

    await recordEval('VEVAL-21-tts-duplicate-prevention', () => {
      let cancelCount = 0;
      const spoken: SpeechUtteranceLike[] = [];
      const synth: SpeechSynthesisLike = {
        getVoices: () => VOICES,
        speak: (u) => spoken.push(u),
        cancel: () => {
          cancelCount += 1;
        },
      };
      const tts = createSpeechSynthesisController({
        synthesisOverride: synth,
        utteranceFactory: makeUtterance,
        onStateChange: () => {},
        onError: () => {},
      });
      tts.speak('m1', 'First reply', 'en-IN');
      tts.speak('m2', 'Second reply', 'en-IN');
      expect(cancelCount).toBeGreaterThanOrEqual(1);
      expect(spoken).toHaveLength(2);
      tts.dispose();
    });

    await recordEval('VEVAL-22-corrupt-preference-sanitization', () => {
      expect(
        parseStoredVoicePreferences('{"language":"fr-FR","autoSend":"yes","autoSpeak":1}'),
      ).toEqual(DEFAULT_VOICE_PREFERENCES);
    });
  });
});
