import { APICallError, LoadAPIKeyError, generateText } from 'ai';
import { MockLanguageModelV4, MockProviderV4 } from 'ai/test';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_COMPLEXITY_THRESHOLDS,
  MAX_FALLBACK_HOPS,
  createModelRegistry,
  evaluateFallbackEligibility,
  executeWithModelFallback,
  getModelCatalogSummary,
  selectModelRoleForComplexity,
  type ModelFallbackNotification,
} from '@/agent/model';
import { parseEnv, type AppEnv } from '@/lib/env';
import { ModelUnavailableError } from '@/lib/errors';

function makeEnv(overrides: Partial<Record<string, string>> = {}): AppEnv {
  return parseEnv({
    DATABASE_URL: 'postgresql://user:pass@localhost:5432/planora_dev',
    AI_PROVIDER: 'google',
    ...overrides,
  });
}

function makeMockLanguageModel(modelId: string, text: string): MockLanguageModelV4 {
  return new MockLanguageModelV4({
    provider: 'google.generative-ai',
    modelId,
    doGenerate: async () => ({
      content: [{ type: 'text', text }],
      finishReason: { unified: 'stop', raw: 'stop' },
      usage: {
        inputTokens: { total: 4, noCache: 4, cacheRead: 0, cacheWrite: 0 },
        outputTokens: { total: 3, text: 3, reasoning: 0 },
      },
      warnings: [],
    }),
  });
}

describe('WP-2C Model Registry & Factory (D-011–D-015, D-041, D-053, SRS §§5.2–5.3)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('clearly separates verified, candidate, and disallowed models while failing closed by default (D-041)', () => {
    const summary = getModelCatalogSummary();
    expect(summary.verifiedModels).toEqual([]);
    expect(summary.candidateModels).toContain('gemini-3.8-flash');
    expect(summary.disallowedModels).toContain('gemini-4-carbon');
    expect(summary.disallowedModels).toContain('gemini-4-neon');

    expect(() =>
      createModelRegistry({
        env: makeEnv({
          AI_MODEL_FAST: 'gemini-3.8-flash',
          GEMINI_API_KEY: 'dummy-test-key',
        }),
      }),
    ).toThrow(ModelUnavailableError);

    expect(() =>
      createModelRegistry({
        env: makeEnv({
          AI_MODEL_FAST: 'gemini-4-carbon',
          GEMINI_API_KEY: 'dummy-test-key',
        }),
        verifiedModels: ['gemini-4-carbon'],
      }),
    ).toThrow(ModelUnavailableError);

    expect(() =>
      createModelRegistry({
        env: makeEnv({
          AI_MODEL_FAST: 'gemini-free-a',
          GEMINI_API_KEY: '',
        }),
        verifiedModels: ['gemini-free-a'],
      }),
    ).toThrow(ModelUnavailableError);
  });

  it('resolves 1-model and 3-model Free-Tier registries cleanly using MockProviderV4', async () => {
    const sharedProvider = new MockProviderV4({
      languageModels: {
        'gemini-free-shared': makeMockLanguageModel('gemini-free-shared', 'Shared reply'),
      },
    });

    const sharedRegistry = createModelRegistry({
      env: makeEnv({
        AI_MODEL: 'gemini-free-shared',
        GEMINI_API_KEY: 'dummy-test-key',
      }),
      verifiedModels: ['gemini-free-shared'],
      providerOverride: sharedProvider,
    });

    expect(sharedRegistry.getModel('FAST').modelId).toBe('gemini-free-shared');
    expect(sharedRegistry.getModel('ADVANCED').modelId).toBe('gemini-free-shared');
    expect(sharedRegistry.getModel('FALLBACK').modelId).toBe('gemini-free-shared');
    expect(sharedRegistry.hasDistinctFallback()).toBe(false);

    const multiProvider = new MockProviderV4({
      languageModels: {
        'gemini-free-fast': makeMockLanguageModel('gemini-free-fast', 'Fast reply'),
        'gemini-free-adv': makeMockLanguageModel('gemini-free-adv', 'Advanced reply'),
        'gemini-free-fb': makeMockLanguageModel('gemini-free-fb', 'Fallback reply'),
      },
    });

    const multiRegistry = createModelRegistry({
      env: makeEnv({
        AI_MODEL_FAST: 'gemini-free-fast',
        AI_MODEL_ADVANCED: 'gemini-free-adv',
        AI_MODEL_FALLBACK: 'gemini-free-fb',
        GEMINI_API_KEY: 'dummy-test-key',
      }),
      verifiedModels: ['gemini-free-fast', 'gemini-free-adv', 'gemini-free-fb'],
      providerOverride: multiProvider,
    });

    expect(multiRegistry.hasDistinctFallback()).toBe(true);
    const fastOutput = await generateText({
      model: multiRegistry.getModel('FAST').model,
      prompt: 'Hi',
    });
    expect(fastOutput.text).toBe('Fast reply');
  });

  it('selects FAST vs ADVANCED deterministically across all complexity boundaries (D-012)', () => {
    // Simple greeting -> FAST
    expect(selectModelRoleForComplexity({ promptText: 'Hello there', messageCount: 1 })).toEqual({
      role: 'FAST',
      reasons: ['default_fast'],
      metrics: { charCount: 11, messageCount: 1, lineCount: 1 },
    });

    // Prompt length boundary: 280 -> FAST, 281 -> ADVANCED
    const atLimit = 'a'.repeat(DEFAULT_COMPLEXITY_THRESHOLDS.maxFastPromptChars);
    const overLimit = 'a'.repeat(DEFAULT_COMPLEXITY_THRESHOLDS.maxFastPromptChars + 1);
    expect(selectModelRoleForComplexity({ promptText: atLimit, messageCount: 1 }).role).toBe(
      'FAST',
    );
    expect(selectModelRoleForComplexity({ promptText: overLimit, messageCount: 1 })).toMatchObject({
      role: 'ADVANCED',
      reasons: ['prompt_length'],
    });

    // Multi-turn depth boundary: 4 -> FAST, 5 -> ADVANCED
    expect(
      selectModelRoleForComplexity({
        promptText: 'ok',
        messageCount: DEFAULT_COMPLEXITY_THRESHOLDS.maxFastMessageCount,
      }).role,
    ).toBe('FAST');
    expect(
      selectModelRoleForComplexity({
        promptText: 'ok',
        messageCount: DEFAULT_COMPLEXITY_THRESHOLDS.maxFastMessageCount + 1,
      }),
    ).toMatchObject({
      role: 'ADVANCED',
      reasons: ['multi_turn_depth'],
    });

    // Multi-line structure boundary: 3 non-empty lines -> FAST, 4 -> ADVANCED
    expect(
      selectModelRoleForComplexity({
        promptText: 'line 1\nline 2\nline 3',
        messageCount: 1,
      }).role,
    ).toBe('FAST');
    expect(
      selectModelRoleForComplexity({
        promptText: 'line 1\nline 2\nline 3\nline 4',
        messageCount: 1,
      }),
    ).toMatchObject({
      role: 'ADVANCED',
      reasons: ['multi_line_structure'],
    });

    // Complex intent keyword -> ADVANCED
    expect(
      selectModelRoleForComplexity({
        promptText: 'Please prioritize my tasks for tomorrow',
        messageCount: 1,
      }),
    ).toMatchObject({
      role: 'ADVANCED',
      reasons: ['complex_intent_keyword'],
    });
  });

  it('enforces fallback eligibility, hop limits, stream-start guard, and D-015 mutation guard', () => {
    expect(MAX_FALLBACK_HOPS).toBe(1);

    expect(
      evaluateFallbackEligibility({
        attemptIndex: 0,
        previousModelId: 'gemini-free-fast',
        backupModelId: 'gemini-free-fb',
        failureReason: 'quota_or_rate_limit',
        retryable: true,
      }),
    ).toEqual({ eligible: true, notificationReason: 'rate_limit' });

    expect(
      evaluateFallbackEligibility({
        attemptIndex: 1,
        previousModelId: 'gemini-free-fast',
        backupModelId: 'gemini-free-fb',
        failureReason: 'quota_or_rate_limit',
        retryable: true,
      }),
    ).toEqual({ eligible: false, rejectionReason: 'max_hops_reached' });

    expect(
      evaluateFallbackEligibility({
        attemptIndex: 0,
        previousModelId: 'gemini-free-fast',
        backupModelId: 'gemini-free-fb',
        failureReason: 'provider_unavailable',
        retryable: true,
        hasEmittedOutput: true,
      }),
    ).toEqual({ eligible: false, rejectionReason: 'stream_already_started' });

    expect(
      evaluateFallbackEligibility({
        attemptIndex: 0,
        previousModelId: 'gemini-free-fast',
        backupModelId: 'gemini-free-fb',
        failureReason: 'timeout',
        retryable: true,
        isMutatingOperation: true,
      }),
    ).toEqual({ eligible: false, rejectionReason: 'mutating_operation_blocked' });

    expect(
      evaluateFallbackEligibility({
        attemptIndex: 0,
        previousModelId: 'gemini-free-fast',
        backupModelId: 'gemini-free-fb',
        failureReason: 'missing_or_invalid_key',
        retryable: false,
      }),
    ).toEqual({ eligible: false, rejectionReason: 'non_retryable_error' });

    expect(
      evaluateFallbackEligibility({
        attemptIndex: 0,
        previousModelId: 'gemini-free-shared',
        backupModelId: 'gemini-free-shared',
        failureReason: 'provider_unavailable',
        retryable: true,
      }),
    ).toEqual({ eligible: false, rejectionReason: 'no_distinct_fallback_model' });
  });

  it('executes bounded 1-hop fallback with D-014 notification metadata and stops without recursion if fallback fails', async () => {
    const secretKey = 'AIzaSySecretTestToken000111222333';
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    const registry = createModelRegistry({
      env: makeEnv({
        AI_MODEL_FAST: 'gemini-free-fast',
        AI_MODEL_ADVANCED: 'gemini-free-adv',
        AI_MODEL_FALLBACK: 'gemini-free-fb',
        GEMINI_API_KEY: secretKey,
      }),
      verifiedModels: ['gemini-free-fast', 'gemini-free-adv', 'gemini-free-fb'],
      providerOverride: new MockProviderV4({
        languageModels: {
          'gemini-free-fast': makeMockLanguageModel('gemini-free-fast', 'Primary'),
          'gemini-free-adv': makeMockLanguageModel('gemini-free-adv', 'Advanced'),
          'gemini-free-fb': makeMockLanguageModel('gemini-free-fb', 'Backup'),
        },
      }),
    });

    // 1. Primary succeeds -> 0 hops, no notification
    const okRun = await executeWithModelFallback({
      registry,
      complexity: { promptText: 'Hi', messageCount: 1 },
      execute: async (sel) => `${sel.role}:${sel.modelId}`,
    });
    expect(okRun).toEqual({
      result: 'FAST:gemini-free-fast',
      roleUsed: 'FAST',
      modelUsed: 'gemini-free-fast',
      primaryRole: 'FAST',
      primaryModel: 'gemini-free-fast',
      fallbackUsed: false,
      hopsUsed: 0,
      fallbackNotification: null,
    });

    // 2. Primary hits 429 Free-Tier quota -> 1 hop to FALLBACK with D-014 metadata
    const notifications: ModelFallbackNotification[] = [];
    const fallbackExecSpy = vi.fn(async (sel: { role: string; modelId: string }) => {
      if (sel.role === 'ADVANCED') {
        throw new APICallError({
          message: `RESOURCE_EXHAUSTED at https://generativelanguage.googleapis.com/v1beta?key=${secretKey}`,
          url: `https://generativelanguage.googleapis.com/v1beta?key=${secretKey}`,
          requestBodyValues: {},
          statusCode: 429,
          responseHeaders: {},
          responseBody: '{}',
          isRetryable: true,
        });
      }
      return `recovered:${sel.modelId}`;
    });

    const fallbackRun = await executeWithModelFallback({
      registry,
      complexity: { promptText: 'Plan my weekly work', messageCount: 1 },
      onFallback: (n) => {
        notifications.push(n);
      },
      execute: fallbackExecSpy,
    });

    expect(fallbackExecSpy).toHaveBeenCalledTimes(2);
    expect(notifications).toEqual([
      {
        previousModel: 'gemini-free-adv',
        backupModel: 'gemini-free-fb',
        reason: 'rate_limit',
      },
    ]);
    expect(fallbackRun).toMatchObject({
      result: 'recovered:gemini-free-fb',
      roleUsed: 'FALLBACK',
      modelUsed: 'gemini-free-fb',
      primaryRole: 'ADVANCED',
      primaryModel: 'gemini-free-adv',
      fallbackUsed: true,
      hopsUsed: 1,
      fallbackNotification: {
        previousModel: 'gemini-free-adv',
        backupModel: 'gemini-free-fb',
        reason: 'rate_limit',
      },
    });

    // 3. Both primary & FALLBACK fail -> max 2 calls total (no recursion) + friendly ModelUnavailableError
    const bothFailSpy = vi.fn(async () => {
      throw new APICallError({
        message: 'Service temporarily unavailable',
        url: 'https://generativelanguage.googleapis.com/v1beta',
        requestBodyValues: {},
        statusCode: 503,
        responseHeaders: {},
        responseBody: '{}',
        isRetryable: true,
      });
    });

    await expect(
      executeWithModelFallback({
        registry,
        complexity: { promptText: 'Hi' },
        execute: bothFailSpy,
      }),
    ).rejects.toThrow(ModelUnavailableError);
    expect(bothFailSpy).toHaveBeenCalledTimes(2);

    // 4. Non-retryable auth error -> 1 call only, no fallback
    const authFailSpy = vi.fn(async () => {
      throw new LoadAPIKeyError({ message: 'Missing key' });
    });
    await expect(
      executeWithModelFallback({
        registry,
        complexity: { promptText: 'Hi' },
        execute: authFailSpy,
      }),
    ).rejects.toThrow(ModelUnavailableError);
    expect(authFailSpy).toHaveBeenCalledTimes(1);

    // 5. Verify zero secret leakage in logs
    for (const call of [...warnSpy.mock.calls, ...errorSpy.mock.calls]) {
      expect(JSON.stringify(call)).not.toContain(secretKey);
    }
  });

  it('does not trigger duplicate fallback calls when all roles share one Free-Tier model ID', async () => {
    const sharedRegistry = createModelRegistry({
      env: makeEnv({
        AI_MODEL: 'gemini-free-shared',
        GEMINI_API_KEY: 'dummy-test-key',
      }),
      verifiedModels: ['gemini-free-shared'],
      providerOverride: new MockProviderV4({
        languageModels: {
          'gemini-free-shared': makeMockLanguageModel('gemini-free-shared', 'Shared'),
        },
      }),
    });

    const execSpy = vi.fn(async () => {
      throw new APICallError({
        message: 'Quota exceeded',
        url: 'https://generativelanguage.googleapis.com/v1beta',
        requestBodyValues: {},
        statusCode: 429,
        responseHeaders: {},
        responseBody: '{}',
        isRetryable: true,
      });
    });

    await expect(
      executeWithModelFallback({
        registry: sharedRegistry,
        complexity: { promptText: 'Hi' },
        execute: execSpy,
      }),
    ).rejects.toThrow(ModelUnavailableError);
    expect(execSpy).toHaveBeenCalledTimes(1);
  });

  it('blocks fallback after stream output begins and on mutating operations inside executeWithModelFallback', async () => {
    const registry = createModelRegistry({
      env: makeEnv({
        AI_MODEL_FAST: 'gemini-free-fast',
        AI_MODEL_FALLBACK: 'gemini-free-fb',
        GEMINI_API_KEY: 'dummy-test-key',
      }),
      verifiedModels: ['gemini-free-fast', 'gemini-free-fb'],
      providerOverride: new MockProviderV4({
        languageModels: {
          'gemini-free-fast': makeMockLanguageModel('gemini-free-fast', 'Fast'),
          'gemini-free-fb': makeMockLanguageModel('gemini-free-fb', 'Fallback'),
        },
      }),
    });

    const onFallback = vi.fn();
    let emitted = false;
    const midStreamFailSpy = vi.fn(async () => {
      emitted = true;
      throw new APICallError({
        message: 'Stream reset mid-flight',
        url: 'https://generativelanguage.googleapis.com/v1beta',
        requestBodyValues: {},
        statusCode: 503,
        responseHeaders: {},
        responseBody: '{}',
        isRetryable: true,
      });
    });

    await expect(
      executeWithModelFallback({
        registry,
        complexity: { promptText: 'Hi' },
        hasEmittedOutput: () => emitted,
        onFallback,
        execute: midStreamFailSpy,
      }),
    ).rejects.toThrow(ModelUnavailableError);
    expect(midStreamFailSpy).toHaveBeenCalledTimes(1);
    expect(onFallback).not.toHaveBeenCalled();

    const mutatingFailSpy = vi.fn(async () => {
      throw new APICallError({
        message: 'Temporary error',
        url: 'https://generativelanguage.googleapis.com/v1beta',
        requestBodyValues: {},
        statusCode: 503,
        responseHeaders: {},
        responseBody: '{}',
        isRetryable: true,
      });
    });

    await expect(
      executeWithModelFallback({
        registry,
        complexity: { promptText: 'Hi' },
        isMutatingOperation: true,
        onFallback,
        execute: mutatingFailSpy,
      }),
    ).rejects.toThrow(ModelUnavailableError);
    expect(mutatingFailSpy).toHaveBeenCalledTimes(1);
    expect(onFallback).not.toHaveBeenCalled();
  });
});
