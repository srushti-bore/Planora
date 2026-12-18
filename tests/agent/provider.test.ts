import { APICallError, LoadAPIKeyError, NoSuchModelError, RetryError, generateText } from 'ai';
import { MockLanguageModelV4 } from 'ai/test';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  AI_MODEL_ROLES,
  CANDIDATE_FREE_TIER_MODELS,
  DISALLOWED_PAID_OR_DEPRECATED_MODELS,
  VERIFIED_FREE_TIER_MODELS,
  assertValidGoogleProviderConfig,
  createGoogleAiStudioProvider,
  mapProviderError,
  resolveModelRoleConfig,
  sanitizeProviderErrorMessage,
  validateFreeTierModelId,
} from '@/agent/provider';
import { parseEnv, type AppEnv } from '@/lib/env';
import { ModelUnavailableError, mapErrorToHttp } from '@/lib/errors';

function makeEnv(overrides: Partial<Record<string, string>> = {}): AppEnv {
  return parseEnv({
    DATABASE_URL: 'postgresql://user:pass@localhost:5432/planora_dev',
    AI_PROVIDER: 'google',
    ...overrides,
  });
}

describe('WP-2B Google AI Studio provider foundation (D-004, D-010, D-052, D-053, FR-AGENT-008)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('keeps verified Free-Tier allowlist empty until D-041 validation and documents candidates without paid models', () => {
    expect(VERIFIED_FREE_TIER_MODELS).toEqual([]);
    expect(CANDIDATE_FREE_TIER_MODELS.length).toBeGreaterThan(0);
    for (const candidate of CANDIDATE_FREE_TIER_MODELS) {
      expect(DISALLOWED_PAID_OR_DEPRECATED_MODELS.has(candidate)).toBe(false);
    }
    expect(AI_MODEL_ROLES).toEqual(['FAST', 'ADVANCED', 'FALLBACK']);
  });

  it('rejects unverified, empty, and paid/deprecated Gemini model IDs by default', () => {
    expect(validateFreeTierModelId('')).toEqual({
      eligible: false,
      modelId: '',
      reason: 'EMPTY_MODEL_ID',
    });

    expect(
      validateFreeTierModelId('gemini-4-carbon', { verifiedModels: ['gemini-4-carbon'] }),
    ).toEqual({
      eligible: false,
      modelId: 'gemini-4-carbon',
      reason: 'DISALLOWED_PAID_OR_DEPRECATED',
    });

    expect(
      validateFreeTierModelId('gemini-2.0-flash', { verifiedModels: ['gemini-2.0-flash'] }),
    ).toEqual({
      eligible: false,
      modelId: 'gemini-2.0-flash',
      reason: 'DISALLOWED_PAID_OR_DEPRECATED',
    });

    // Unverified candidate must be rejected until D-041 Free-Tier verification is recorded
    expect(validateFreeTierModelId('gemini-3.8-flash')).toEqual({
      eligible: false,
      modelId: 'gemini-3.8-flash',
      reason: 'UNVERIFIED_FREE_TIER',
    });

    expect(
      validateFreeTierModelId('gemini-3.8-flash', { verifiedModels: ['gemini-3.8-flash'] }),
    ).toEqual({
      eligible: true,
      modelId: 'gemini-3.8-flash',
    });
  });

  it('resolves FAST, ADVANCED, and FALLBACK roles without requiring three distinct model IDs', () => {
    const singleRoleEnv = makeEnv({
      AI_MODEL: 'gemini-free-a',
      GEMINI_API_KEY: 'dummy-test-key',
    });

    expect(resolveModelRoleConfig(singleRoleEnv)).toEqual({
      FAST: 'gemini-free-a',
      ADVANCED: 'gemini-free-a',
      FALLBACK: 'gemini-free-a',
    });

    const singleConfig = assertValidGoogleProviderConfig({
      env: singleRoleEnv,
      verifiedModels: ['gemini-free-a'],
    });
    expect(singleConfig.distinctModelIds).toEqual(['gemini-free-a']);

    const multiRoleEnv = makeEnv({
      AI_MODEL_FAST: 'gemini-free-fast',
      AI_MODEL_ADVANCED: 'gemini-free-adv',
      AI_MODEL_FALLBACK: 'gemini-free-fb',
      GEMINI_API_KEY: 'dummy-test-key',
    });
    const multiConfig = assertValidGoogleProviderConfig({
      env: multiRoleEnv,
      verifiedModels: ['gemini-free-fast', 'gemini-free-adv', 'gemini-free-fb'],
    });
    expect(multiConfig.roles).toEqual({
      FAST: 'gemini-free-fast',
      ADVANCED: 'gemini-free-adv',
      FALLBACK: 'gemini-free-fb',
    });
    expect(multiConfig.distinctModelIds).toEqual([
      'gemini-free-fast',
      'gemini-free-adv',
      'gemini-free-fb',
    ]);
  });

  it('throws ModelUnavailableError when API key is missing or any role uses a paid/unverified model without leaking secrets', () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const secretKey = 'AIzaSyTestSecretKeyValue1234567890';

    expect(() =>
      assertValidGoogleProviderConfig({
        env: makeEnv({ AI_MODEL_FAST: 'gemini-free-a', GEMINI_API_KEY: '' }),
        verifiedModels: ['gemini-free-a'],
      }),
    ).toThrow(ModelUnavailableError);

    expect(() =>
      assertValidGoogleProviderConfig({
        env: makeEnv({
          AI_MODEL_FAST: 'gemini-free-a',
          AI_MODEL_FALLBACK: 'gemini-4-neon',
          GEMINI_API_KEY: secretKey,
        }),
        verifiedModels: ['gemini-free-a', 'gemini-4-neon'],
      }),
    ).toThrow(ModelUnavailableError);

    for (const call of warnSpy.mock.calls) {
      expect(JSON.stringify(call)).not.toContain(secretKey);
    }
  });

  it('initializes @ai-sdk/google provider cleanly with injected fetch and executes AI SDK MockLanguageModelV4 offline', async () => {
    const fetchMock = vi.fn(async () => {
      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: { parts: [{ text: 'Mocked Gemini reply' }], role: 'model' },
              finishReason: 'STOP',
            },
          ],
          usageMetadata: { promptTokenCount: 4, candidatesTokenCount: 3, totalTokenCount: 7 },
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    });

    const env = makeEnv({
      AI_MODEL_FAST: 'gemini-free-fast',
      GEMINI_API_KEY: 'dummy-local-key',
    });

    const { provider, config } = createGoogleAiStudioProvider({
      env,
      fetch: fetchMock as unknown as typeof fetch,
      verifiedModels: ['gemini-free-fast'],
    });

    expect(config.provider).toBe('google');
    const googleModel = provider.languageModel(config.roles.FAST);
    expect(googleModel.provider).toContain('google');
    expect(googleModel.modelId).toBe('gemini-free-fast');

    const { text } = await generateText({
      model: googleModel,
      prompt: 'Ping',
    });
    expect(text).toBe('Mocked Gemini reply');
    expect(fetchMock).toHaveBeenCalledOnce();

    // Verify AI SDK v7 MockLanguageModelV4 test harness works offline
    const mockModel = new MockLanguageModelV4({
      doGenerate: async () => ({
        content: [{ type: 'text', text: 'Deterministic AI SDK test' }],
        finishReason: { unified: 'stop', raw: 'stop' },
        usage: {
          inputTokens: { total: 5, noCache: 5, cacheRead: 0, cacheWrite: 0 },
          outputTokens: { total: 4, text: 4, reasoning: 0 },
        },
        warnings: [],
      }),
    });
    const mockRes = await generateText({ model: mockModel, prompt: 'Hello' });
    expect(mockRes.text).toBe('Deterministic AI SDK test');
  });

  it('maps quota exhaustion, auth failures, timeouts, and model errors to friendly sanitized errors', () => {
    const quotaErr = new APICallError({
      message: 'Quota exceeded for quota metric: RESOURCE_EXHAUSTED',
      url: 'https://generativelanguage.googleapis.com/v1beta/models/test?key=AIzaSecret123',
      requestBodyValues: {},
      statusCode: 429,
      responseHeaders: {},
      responseBody: '{"error":{"status":"RESOURCE_EXHAUSTED"}}',
      isRetryable: true,
    });

    const mappedQuota = mapProviderError(quotaErr);
    expect(mappedQuota.reason).toBe('quota_or_rate_limit');
    expect(mappedQuota.retryable).toBe(true);
    expect(mappedQuota.appError).toBeInstanceOf(ModelUnavailableError);
    expect(mappedQuota.appError.message).toMatch(/free-tier capacity/i);
    expect(mapErrorToHttp(mappedQuota.appError)).toEqual({
      status: 503,
      body: {
        error: {
          code: 'MODEL_UNAVAILABLE',
          message: 'The AI model is currently unavailable. Please try again later.',
        },
      },
    });

    const keyErr = new LoadAPIKeyError({ message: 'API key missing' });
    expect(mapProviderError(keyErr)).toMatchObject({
      reason: 'missing_or_invalid_key',
      retryable: false,
    });

    const missingModelErr = new NoSuchModelError({
      modelId: 'missing-model',
      modelType: 'languageModel',
    });
    expect(mapProviderError(missingModelErr)).toMatchObject({
      reason: 'model_unavailable',
      retryable: false,
    });

    const retryErr = new RetryError({
      message: 'Failed after 2 retries',
      reason: 'maxRetriesExceeded',
      errors: [quotaErr],
    });
    expect(mapProviderError(retryErr)).toMatchObject({
      reason: 'quota_or_rate_limit',
      retryable: false,
    });

    const timeoutErr = new Error('Request timeout exceeded');
    timeoutErr.name = 'TimeoutError';
    expect(mapProviderError(timeoutErr)).toMatchObject({
      reason: 'timeout',
      retryable: true,
    });

    const sanitized = sanitizeProviderErrorMessage(
      'GET https://generativelanguage.googleapis.com/v1beta?key=AIzaSyAbcdefghijklmnopqrstuv123456&alt=json Bearer tok_abc123',
    );
    expect(sanitized).not.toContain('AIzaSy');
    expect(sanitized).not.toContain('tok_abc123');
    expect(sanitized).toContain('[REDACTED]');
  });
});
