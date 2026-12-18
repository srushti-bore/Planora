import { generateText } from 'ai';
import { describe, expect, it } from 'vitest';
import {
  VERIFIED_FREE_TIER_MODELS,
  assertValidGoogleProviderConfig,
  createGoogleAiStudioProvider,
} from '@/agent/provider';
import { getEnv } from '@/lib/env';
import { ModelUnavailableError } from '@/lib/errors';

/**
 * Manual Free-Tier-only live Gemini smoke verification (npm run test:live).
 * Never executes paid models or unverified model IDs (D-041, D-053).
 */
describe('WP-2I Live Gemini Free-Tier Smoke Guard', () => {
  it('fails closed when D-041 VERIFIED_FREE_TIER_MODELS is empty or key is absent, and only calls verified Free-Tier models when enabled', async () => {
    const env = getEnv();
    expect(env.AI_PROVIDER).toBe('google');

    const hasKey = env.GEMINI_API_KEY.trim().length > 0;
    const hasVerifiedModels = VERIFIED_FREE_TIER_MODELS.length > 0;
    const liveAuthorized = process.env.RUN_LIVE_GEMINI_SMOKE === 'true';

    if (!hasVerifiedModels || !hasKey || !liveAuthorized) {
      if (!hasVerifiedModels || !hasKey) {
        expect(() => assertValidGoogleProviderConfig({ env })).toThrow(ModelUnavailableError);
      }
      return;
    }

    const { provider, config } = createGoogleAiStudioProvider({ env });
    expect(VERIFIED_FREE_TIER_MODELS).toContain(config.roles.FAST);

    const result = await generateText({
      model: provider(config.roles.FAST),
      prompt: 'Reply with OK only.',
      maxOutputTokens: 16,
      maxRetries: 0,
    });

    expect(result.text.trim().length).toBeGreaterThan(0);
  });
});
