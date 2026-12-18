import type { LanguageModelV4, ProviderV4 } from '@ai-sdk/provider';
import {
  AI_MODEL_ROLES,
  CANDIDATE_FREE_TIER_MODELS,
  DISALLOWED_PAID_OR_DEPRECATED_MODELS,
  VERIFIED_FREE_TIER_MODELS,
  assertValidGoogleProviderConfig,
  createGoogleAiStudioProvider,
  mapProviderError,
  sanitizeProviderErrorMessage,
  type AiModelRole,
  type ProviderConfigStatus,
  type ProviderFailureReason,
} from '@/agent/provider';
import type { AppEnv } from '@/lib/env';
import { ModelUnavailableError } from '@/lib/errors';
import { logger } from '@/lib/logger';

export const MAX_FALLBACK_HOPS = 1;

export const DEFAULT_COMPLEXITY_THRESHOLDS = {
  maxFastPromptChars: 280,
  maxFastMessageCount: 4,
  minMultiLineCountForAdvanced: 4,
} as const;

const COMPLEX_INTENT_PATTERN =
  /\b(plan|schedule|prioritize|breakdown|break down|compare|analyze|summarize|organi[sz]e|step[- ]by[- ]step|strategy|weekly|monthly)\b/i;

export type PrimaryModelRole = 'FAST' | 'ADVANCED';

export type ComplexityReason =
  | 'default_fast'
  | 'prompt_length'
  | 'multi_turn_depth'
  | 'multi_line_structure'
  | 'complex_intent_keyword';

export interface ComplexityAssessmentInput {
  promptText?: string;
  messageCount?: number;
}

export interface ComplexitySelectionResult {
  role: PrimaryModelRole;
  reasons: readonly ComplexityReason[];
  metrics: {
    charCount: number;
    messageCount: number;
    lineCount: number;
  };
}

export type FallbackNotificationReason = 'rate_limit' | 'provider_unavailable' | 'timeout';

export interface ModelFallbackNotification {
  previousModel: string;
  backupModel: string;
  reason: FallbackNotificationReason;
}

export interface RegisteredModelDescriptor {
  role: AiModelRole;
  modelId: string;
  model: LanguageModelV4;
}

export interface ModelRegistry {
  provider: 'google';
  config: ProviderConfigStatus;
  getModel(role: AiModelRole): RegisteredModelDescriptor;
  hasDistinctFallback(): boolean;
}

export interface CreateModelRegistryOptions {
  env?: AppEnv;
  verifiedModels?: readonly string[];
  providerOverride?: Pick<ProviderV4, 'languageModel'>;
  fetch?: typeof fetch;
  baseURL?: string;
}

export interface FallbackEligibilityInput {
  attemptIndex: number;
  previousModelId: string;
  backupModelId: string;
  failureReason: ProviderFailureReason;
  retryable: boolean;
  hasEmittedOutput?: boolean;
  isMutatingOperation?: boolean;
}

export type FallbackEligibilityResult =
  | {
      eligible: true;
      notificationReason: FallbackNotificationReason;
    }
  | {
      eligible: false;
      rejectionReason:
        | 'max_hops_reached'
        | 'stream_already_started'
        | 'mutating_operation_blocked'
        | 'non_retryable_error'
        | 'no_distinct_fallback_model';
    };

export interface ExecuteWithFallbackParams<T> {
  registry: ModelRegistry;
  complexity?: ComplexityAssessmentInput;
  preferredRole?: PrimaryModelRole;
  isMutatingOperation?: boolean;
  hasEmittedOutput?: () => boolean;
  onFallback?: (notification: ModelFallbackNotification) => void | Promise<void>;
  execute: (selection: RegisteredModelDescriptor) => Promise<T>;
}

export interface ExecuteWithFallbackResult<T> {
  result: T;
  roleUsed: AiModelRole;
  modelUsed: string;
  primaryRole: PrimaryModelRole;
  primaryModel: string;
  fallbackUsed: boolean;
  hopsUsed: number;
  fallbackNotification: ModelFallbackNotification | null;
}

/**
 * Returns a read-only summary of verified, candidate, and disallowed models (SRS D-041, D-053).
 */
export function getModelCatalogSummary(): {
  verifiedModels: readonly string[];
  candidateModels: readonly string[];
  disallowedModels: readonly string[];
} {
  return {
    verifiedModels: VERIFIED_FREE_TIER_MODELS,
    candidateModels: CANDIDATE_FREE_TIER_MODELS,
    disallowedModels: Array.from(DISALLOWED_PAID_OR_DEPRECATED_MODELS),
  };
}

/**
 * Deterministically selects FAST or ADVANCED based on prompt length, turn count, structure, and intent (D-012).
 * Never selects FALLBACK as a primary role and never triggers paid upgrades.
 */
export function selectModelRoleForComplexity(
  input: ComplexityAssessmentInput,
): ComplexitySelectionResult {
  const trimmedPrompt = (input.promptText ?? '').trim();
  const charCount = trimmedPrompt.length;
  const rawMessageCount = input.messageCount ?? 1;
  const messageCount =
    Number.isFinite(rawMessageCount) && rawMessageCount >= 0 ? Math.floor(rawMessageCount) : 1;
  const lineCount = trimmedPrompt
    ? trimmedPrompt.split(/\r?\n/).filter((line) => line.trim().length > 0).length
    : 0;

  const reasons: ComplexityReason[] = [];
  if (charCount > DEFAULT_COMPLEXITY_THRESHOLDS.maxFastPromptChars) {
    reasons.push('prompt_length');
  }
  if (messageCount > DEFAULT_COMPLEXITY_THRESHOLDS.maxFastMessageCount) {
    reasons.push('multi_turn_depth');
  }
  if (lineCount >= DEFAULT_COMPLEXITY_THRESHOLDS.minMultiLineCountForAdvanced) {
    reasons.push('multi_line_structure');
  }
  if (trimmedPrompt.length > 0 && COMPLEX_INTENT_PATTERN.test(trimmedPrompt)) {
    reasons.push('complex_intent_keyword');
  }

  const role: PrimaryModelRole = reasons.length > 0 ? 'ADVANCED' : 'FAST';
  return {
    role,
    reasons: reasons.length > 0 ? reasons : ['default_fast'],
    metrics: { charCount, messageCount, lineCount },
  };
}

/**
 * Maps internal provider failure reasons to the sanitized D-014 fallback notification reason union.
 */
export function toFallbackNotificationReason(
  reason: ProviderFailureReason,
): FallbackNotificationReason | null {
  if (reason === 'quota_or_rate_limit') {
    return 'rate_limit';
  }
  if (reason === 'provider_unavailable') {
    return 'provider_unavailable';
  }
  if (reason === 'timeout') {
    return 'timeout';
  }
  return null;
}

/**
 * Evaluates whether bounded fallback to the FALLBACK role is permitted (SRS §5.3, D-013–D-015).
 */
export function evaluateFallbackEligibility(
  input: FallbackEligibilityInput,
): FallbackEligibilityResult {
  if (input.attemptIndex >= MAX_FALLBACK_HOPS) {
    return { eligible: false, rejectionReason: 'max_hops_reached' };
  }
  if (input.hasEmittedOutput) {
    return { eligible: false, rejectionReason: 'stream_already_started' };
  }
  if (input.isMutatingOperation) {
    return { eligible: false, rejectionReason: 'mutating_operation_blocked' };
  }
  if (!input.retryable) {
    return { eligible: false, rejectionReason: 'non_retryable_error' };
  }
  const notificationReason = toFallbackNotificationReason(input.failureReason);
  if (!notificationReason) {
    return { eligible: false, rejectionReason: 'non_retryable_error' };
  }
  if (input.backupModelId === input.previousModelId) {
    return { eligible: false, rejectionReason: 'no_distinct_fallback_model' };
  }
  return { eligible: true, notificationReason };
}

/**
 * Builds the validated Free-Tier model registry and factory for FAST, ADVANCED, and FALLBACK roles.
 * Fails closed when API key or verified Free-Tier model configuration is missing (D-041, D-053).
 */
export function createModelRegistry(options: CreateModelRegistryOptions = {}): ModelRegistry {
  let config: ProviderConfigStatus;
  let languageModelFactory: (modelId: string) => LanguageModelV4;

  if (options.providerOverride) {
    config = assertValidGoogleProviderConfig({
      env: options.env,
      verifiedModels: options.verifiedModels,
    });
    const providerOverride = options.providerOverride;
    languageModelFactory = (modelId: string) => providerOverride.languageModel(modelId);
  } else {
    const initialized = createGoogleAiStudioProvider({
      env: options.env,
      verifiedModels: options.verifiedModels,
      fetch: options.fetch,
      baseURL: options.baseURL,
    });
    config = initialized.config;
    languageModelFactory = (modelId: string) => initialized.provider.languageModel(modelId);
  }

  const descriptors = {} as Record<AiModelRole, RegisteredModelDescriptor>;
  for (const role of AI_MODEL_ROLES) {
    const modelId = config.roles[role];
    descriptors[role] = {
      role,
      modelId,
      model: languageModelFactory(modelId),
    };
  }

  return {
    provider: 'google',
    config,
    getModel(role: AiModelRole): RegisteredModelDescriptor {
      return descriptors[role];
    },
    hasDistinctFallback(): boolean {
      const fallbackId = descriptors.FALLBACK.modelId;
      return fallbackId !== descriptors.FAST.modelId || fallbackId !== descriptors.ADVANCED.modelId;
    },
  };
}

/**
 * Executes a model invocation with deterministic complexity selection and at most MAX_FALLBACK_HOPS (1)
 * bounded Free-Tier fallback. Throws a sanitized ModelUnavailableError if execution cannot recover.
 */
export async function executeWithModelFallback<T>(
  params: ExecuteWithFallbackParams<T>,
): Promise<ExecuteWithFallbackResult<T>> {
  const primaryRole: PrimaryModelRole =
    params.preferredRole ?? selectModelRoleForComplexity(params.complexity ?? {}).role;
  const primary = params.registry.getModel(primaryRole);

  try {
    const result = await params.execute(primary);
    return {
      result,
      roleUsed: primary.role,
      modelUsed: primary.modelId,
      primaryRole,
      primaryModel: primary.modelId,
      fallbackUsed: false,
      hopsUsed: 0,
      fallbackNotification: null,
    };
  } catch (err) {
    const mappedPrimary = mapProviderError(err);
    logger.warn('ai_primary_model_failed', {
      role: primary.role,
      modelId: primary.modelId,
      reason: mappedPrimary.reason,
      retryable: mappedPrimary.retryable,
      error: err instanceof Error ? sanitizeProviderErrorMessage(err.message) : 'unknown_error',
    });

    const backup = params.registry.getModel('FALLBACK');
    const eligibility = evaluateFallbackEligibility({
      attemptIndex: 0,
      previousModelId: primary.modelId,
      backupModelId: backup.modelId,
      failureReason: mappedPrimary.reason,
      retryable: mappedPrimary.retryable,
      hasEmittedOutput: params.hasEmittedOutput ? params.hasEmittedOutput() : false,
      isMutatingOperation: params.isMutatingOperation,
    });

    if (!eligibility.eligible) {
      logger.warn('ai_fallback_skipped', {
        primaryRole,
        primaryModel: primary.modelId,
        backupModel: backup.modelId,
        rejectionReason: eligibility.rejectionReason,
      });
      throw mappedPrimary.appError;
    }

    const notification: ModelFallbackNotification = {
      previousModel: primary.modelId,
      backupModel: backup.modelId,
      reason: eligibility.notificationReason,
    };

    if (params.onFallback) {
      await params.onFallback(notification);
    }

    try {
      const result = await params.execute(backup);
      return {
        result,
        roleUsed: backup.role,
        modelUsed: backup.modelId,
        primaryRole,
        primaryModel: primary.modelId,
        fallbackUsed: true,
        hopsUsed: 1,
        fallbackNotification: notification,
      };
    } catch (fallbackErr) {
      const mappedFallback = mapProviderError(fallbackErr);
      logger.error('ai_fallback_model_failed', {
        previousModel: primary.modelId,
        backupModel: backup.modelId,
        reason: mappedFallback.reason,
        error:
          fallbackErr instanceof Error
            ? sanitizeProviderErrorMessage(fallbackErr.message)
            : 'unknown_error',
      });
      if (mappedFallback.appError instanceof ModelUnavailableError) {
        throw mappedFallback.appError;
      }
      throw new ModelUnavailableError();
    }
  }
}
