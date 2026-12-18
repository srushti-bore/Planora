import { createGoogleGenerativeAI, type GoogleGenerativeAIProvider } from '@ai-sdk/google';
import type { FetchFunction } from '@ai-sdk/provider-utils';
import { APICallError, LoadAPIKeyError, NoSuchModelError, RetryError } from 'ai';
import { getEnv, type AppEnv } from '@/lib/env';
import { ModelUnavailableError, type AppError } from '@/lib/errors';
import { logger } from '@/lib/logger';

export type AiModelRole = 'FAST' | 'ADVANCED' | 'FALLBACK';

export const AI_MODEL_ROLES: readonly AiModelRole[] = ['FAST', 'ADVANCED', 'FALLBACK'];

/**
 * Gemini models documented as paid-only or discontinued/unsuitable for Free-Tier chat.
 * Configuring any of these is always rejected to enforce zero paid API calls (SRS D-053).
 */
export const DISALLOWED_PAID_OR_DEPRECATED_MODELS: ReadonlySet<string> = new Set([
  'gemini-4-carbon',
  'gemini-4-neon',
  'gemini-4-argon',
  'gemini-3.1-pro-preview',
  'gemini-3-pro-preview',
  'gemini-3-pro-image-preview',
  'gemini-3.1-flash-image-preview',
  'gemini-2.5-pro',
  'gemini-2.0-flash',
  'gemini-nano-banana-3',
  'gemini-nano-banana-2.1',
  'deep-research-max-preview-04-2026',
  'aqa',
]);

/**
 * Candidate Free-Tier Gemini model families observed in Google AI Studio documentation.
 * Listed for traceability only; presence here does NOT authorize live calls without
 * Google AI Studio Free-Tier quota verification (SRS D-041).
 */
export const CANDIDATE_FREE_TIER_MODELS: readonly string[] = [
  'gemini-4-hydrogen',
  'gemini-3.8-flash',
  'gemini-3.6-flash',
  'gemini-3.1-flash-lite-preview',
  'gemini-3.5-flash-lite',
  'gemini-3-flash-preview',
  'gemini-2.5-flash',
  'gemini-2.5-flash-lite',
];

/**
 * Models verified as active and Free-Tier-eligible for this project in Google AI Studio (D-041).
 * Remains empty until live Free-Tier quota eligibility is verified in Google AI Studio.
 */
export const VERIFIED_FREE_TIER_MODELS: readonly string[] = [];

export interface ResolvedModelRoles {
  FAST: string;
  ADVANCED: string;
  FALLBACK: string;
}

export interface ProviderConfigStatus {
  provider: 'google';
  hasApiKey: boolean;
  roles: ResolvedModelRoles;
  distinctModelIds: readonly string[];
}

export type FreeTierValidationResult =
  | { eligible: true; modelId: string }
  | {
      eligible: false;
      modelId: string;
      reason: 'EMPTY_MODEL_ID' | 'DISALLOWED_PAID_OR_DEPRECATED' | 'UNVERIFIED_FREE_TIER';
    };

export interface ValidateModelOptions {
  verifiedModels?: readonly string[];
}

export interface CreateGeminiProviderOptions {
  env?: AppEnv;
  fetch?: FetchFunction;
  baseURL?: string;
  verifiedModels?: readonly string[];
}

export type ProviderFailureReason =
  | 'missing_or_invalid_key'
  | 'unconfigured_model'
  | 'unverified_or_disallowed_model'
  | 'quota_or_rate_limit'
  | 'timeout'
  | 'model_unavailable'
  | 'provider_unavailable';

export interface MappedProviderError {
  appError: AppError;
  reason: ProviderFailureReason;
  retryable: boolean;
}

/**
 * Validates whether a candidate Gemini model ID is permitted under the Free-Tier-only policy.
 * Rejects empty IDs, known paid-only/deprecated models, and models without verified Free-Tier evidence.
 */
export function validateFreeTierModelId(
  modelId: string,
  options: ValidateModelOptions = {},
): FreeTierValidationResult {
  const normalized = modelId.trim();
  if (!normalized) {
    return { eligible: false, modelId: normalized, reason: 'EMPTY_MODEL_ID' };
  }
  if (DISALLOWED_PAID_OR_DEPRECATED_MODELS.has(normalized)) {
    return { eligible: false, modelId: normalized, reason: 'DISALLOWED_PAID_OR_DEPRECATED' };
  }
  const allowlist = options.verifiedModels ?? VERIFIED_FREE_TIER_MODELS;
  if (!allowlist.includes(normalized)) {
    return { eligible: false, modelId: normalized, reason: 'UNVERIFIED_FREE_TIER' };
  }
  return { eligible: true, modelId: normalized };
}

/**
 * Resolves the three approved model roles (FAST, ADVANCED, FALLBACK) from environment variables.
 * Supports sharing a single configured Free-Tier model ID across roles without assuming 3 distinct IDs.
 */
export function resolveModelRoleConfig(env: AppEnv = getEnv()): ResolvedModelRoles {
  const fast = env.AI_MODEL_FAST.trim() || env.AI_MODEL.trim();
  const advanced = env.AI_MODEL_ADVANCED.trim() || fast;
  const fallback = env.AI_MODEL_FALLBACK.trim() || fast;
  return {
    FAST: fast,
    ADVANCED: advanced,
    FALLBACK: fallback,
  };
}

/**
 * Resolves and validates Google AI Studio provider configuration against the Free-Tier-only policy.
 * Throws a sanitized ModelUnavailableError if API key or verified Free-Tier role config is incomplete.
 */
export function assertValidGoogleProviderConfig(
  options: Pick<CreateGeminiProviderOptions, 'env' | 'verifiedModels'> = {},
): ProviderConfigStatus {
  const env = options.env ?? getEnv();
  if (env.AI_PROVIDER !== 'google') {
    logger.error('ai_provider_unsupported', { provider: env.AI_PROVIDER });
    throw new ModelUnavailableError();
  }

  const hasApiKey = env.GEMINI_API_KEY.trim().length > 0;
  if (!hasApiKey) {
    logger.warn('ai_provider_missing_key', { provider: env.AI_PROVIDER });
    throw new ModelUnavailableError();
  }

  const roles = resolveModelRoleConfig(env);
  for (const role of AI_MODEL_ROLES) {
    const check = validateFreeTierModelId(roles[role], {
      verifiedModels: options.verifiedModels,
    });
    if (!check.eligible) {
      logger.warn('ai_model_role_invalid', {
        provider: env.AI_PROVIDER,
        role,
        modelId: check.modelId || '(empty)',
        reason: check.reason,
      });
      throw new ModelUnavailableError();
    }
  }

  const distinctModelIds = Array.from(new Set(AI_MODEL_ROLES.map((role) => roles[role])));
  return {
    provider: 'google',
    hasApiKey: true,
    roles,
    distinctModelIds,
  };
}

/**
 * Bootstraps the Google AI Studio provider instance using @ai-sdk/google.
 * Validates API key presence and Free-Tier eligibility for all three roles before returning.
 */
export function createGoogleAiStudioProvider(options: CreateGeminiProviderOptions = {}): {
  provider: GoogleGenerativeAIProvider;
  config: ProviderConfigStatus;
} {
  const env = options.env ?? getEnv();
  const config = assertValidGoogleProviderConfig({
    env,
    verifiedModels: options.verifiedModels,
  });

  const provider = createGoogleGenerativeAI({
    apiKey: env.GEMINI_API_KEY.trim(),
    ...(options.baseURL ? { baseURL: options.baseURL } : {}),
    ...(options.fetch ? { fetch: options.fetch } : {}),
  });

  return { provider, config };
}

/**
 * Strips inline API key query parameters or bearer tokens from upstream error messages before logging.
 */
export function sanitizeProviderErrorMessage(message: string): string {
  return message
    .replace(/([?&](?:key|api_key|token)=)[^&\s]+/gi, '$1[REDACTED]')
    .replace(/(Bearer\s+)[A-Za-z0-9._-]+/gi, '$1[REDACTED]')
    .replace(/AIza[0-9A-Za-z_-]{20,}/g, '[REDACTED]');
}

/**
 * Maps AI SDK and Google AI Studio provider errors into sanitized application errors.
 * Exhausted Free-Tier quotas map to a friendly ModelUnavailableError with zero paid upgrades.
 */
export function mapProviderError(err: unknown): MappedProviderError {
  if (err instanceof ModelUnavailableError) {
    return {
      appError: err,
      reason: 'provider_unavailable',
      retryable: false,
    };
  }

  if (LoadAPIKeyError.isInstance(err)) {
    return {
      appError: new ModelUnavailableError(),
      reason: 'missing_or_invalid_key',
      retryable: false,
    };
  }

  if (NoSuchModelError.isInstance(err)) {
    return {
      appError: new ModelUnavailableError(),
      reason: 'model_unavailable',
      retryable: false,
    };
  }

  if (RetryError.isInstance(err)) {
    const inner = mapProviderError(err.lastError);
    return {
      appError: new ModelUnavailableError(
        inner.reason === 'quota_or_rate_limit'
          ? 'The AI assistant is temporarily unavailable because free-tier capacity has been reached. Please try again shortly.'
          : undefined,
      ),
      reason: inner.reason,
      retryable: false,
    };
  }

  if (APICallError.isInstance(err)) {
    const status = err.statusCode;
    const msg = err.message.toLowerCase();
    const isQuota =
      status === 429 ||
      msg.includes('resource_exhausted') ||
      msg.includes('quota') ||
      msg.includes('rate limit');

    if (isQuota) {
      return {
        appError: new ModelUnavailableError(
          'The AI assistant is temporarily unavailable because free-tier capacity has been reached. Please try again shortly.',
        ),
        reason: 'quota_or_rate_limit',
        retryable: true,
      };
    }

    if (status === 401 || status === 403) {
      return {
        appError: new ModelUnavailableError(),
        reason: 'missing_or_invalid_key',
        retryable: false,
      };
    }

    if (status === 400 || status === 404) {
      return {
        appError: new ModelUnavailableError(),
        reason: 'model_unavailable',
        retryable: false,
      };
    }

    return {
      appError: new ModelUnavailableError(),
      reason: 'provider_unavailable',
      retryable: status === undefined || status >= 500,
    };
  }

  if (err instanceof Error) {
    const name = err.name.toLowerCase();
    const msg = err.message.toLowerCase();
    if (name === 'timeouterror' || name === 'aborterror' || msg.includes('timeout')) {
      return {
        appError: new ModelUnavailableError(),
        reason: 'timeout',
        retryable: true,
      };
    }
  }

  return {
    appError: new ModelUnavailableError(),
    reason: 'provider_unavailable',
    retryable: false,
  };
}
