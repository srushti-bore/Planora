import { randomUUID } from 'node:crypto';
import { config as loadDotEnv } from 'dotenv';
import { MockLanguageModelV4, MockProviderV4 } from 'ai/test';
import { createModelRegistry, type ModelRegistry } from '@/agent/model';
import { runAgent } from '@/agent/run-agent';
import { closeDb } from '@/db/client';
import { getCurrentUserId } from '@/lib/current-user';
import { getEnv, parseEnv, resetEnvCache } from '@/lib/env';
import { ModelUnavailableError } from '@/lib/errors';

interface CliOptions {
  prompt: string;
  mock: boolean;
  noUsage: boolean;
}

function parseCliArgs(argv: string[]): CliOptions {
  let mock = false;
  let noUsage = false;
  const promptParts: string[] = [];

  for (const arg of argv) {
    if (arg === '--mock') {
      mock = true;
    } else if (arg === '--no-usage') {
      noUsage = true;
    } else {
      promptParts.push(arg);
    }
  }

  return {
    prompt: promptParts.join(' ').trim() || 'add task buy milk tomorrow 5pm',
    mock,
    noUsage,
  };
}

function makeMockStepFinishUsage() {
  return {
    inputTokens: { total: 40, noCache: 40, cacheRead: 0, cacheWrite: 0 },
    outputTokens: { total: 20, text: 20, reasoning: 0 },
  };
}

function buildMockAgentRegistry(prompt: string): {
  env: ReturnType<typeof parseEnv>;
  registry: ModelRegistry;
} {
  const baseEnv = parseEnv({
    DATABASE_URL: process.env.DATABASE_URL || 'postgresql://user:pass@localhost:5432/planora_dev',
    AI_PROVIDER: 'google',
    AI_MODEL_FAST: 'gemini-mock-fast',
    AI_MODEL_ADVANCED: 'gemini-mock-advanced',
    AI_MODEL_FALLBACK: 'gemini-mock-fallback',
    GEMINI_API_KEY: 'mock-cli-key',
    APP_TIMEZONE: process.env.APP_TIMEZONE || 'Asia/Kolkata',
  });

  let stepCounter = 0;
  let capturedTaskId = '';
  const lower = prompt.toLowerCase();

  const mockModel = new MockLanguageModelV4({
    provider: 'google.generative-ai',
    modelId: 'gemini-mock-fast',
    doGenerate: async (options) => {
      stepCounter += 1;

      // Extract tool output IDs from previous tool-result step when completing/updating tasks.
      for (const msg of options.prompt) {
        if (msg.role === 'tool') {
          for (const part of msg.content) {
            if (part.type === 'tool-result' && typeof part.output === 'object' && part.output) {
              const out = part.output as {
                value?: { ok?: boolean; data?: Array<{ id?: string; title?: string }> };
              };
              const firstTask = out.value?.data?.[0];
              if (firstTask?.id) {
                capturedTaskId = firstTask.id;
              }
            }
          }
        }
      }

      if (lower.includes('complete') && lower.includes('milk')) {
        if (stepCounter === 1) {
          return {
            content: [
              {
                type: 'tool-call',
                toolCallId: 'cli-tc-1',
                toolName: 'getAllTasks',
                input: JSON.stringify({ search: 'milk', status: 'pending' }),
              },
            ],
            finishReason: { unified: 'tool-calls', raw: 'tool_calls' },
            usage: makeMockStepFinishUsage(),
            warnings: [],
          };
        }
        if (stepCounter === 2 && capturedTaskId) {
          return {
            content: [
              {
                type: 'tool-call',
                toolCallId: 'cli-tc-2',
                toolName: 'completeTask',
                input: JSON.stringify({ id: capturedTaskId }),
              },
            ],
            finishReason: { unified: 'tool-calls', raw: 'tool_calls' },
            usage: makeMockStepFinishUsage(),
            warnings: [],
          };
        }
        return {
          content: [
            {
              type: 'text',
              text: capturedTaskId
                ? `Completed task "${capturedTaskId}" (buy milk).`
                : 'No pending milk task was found.',
            },
          ],
          finishReason: { unified: 'stop', raw: 'stop' },
          usage: makeMockStepFinishUsage(),
          warnings: [],
        };
      }

      // Default offline mock scenario: "add task buy milk tomorrow 5pm"
      if (stepCounter === 1) {
        const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000);
        tomorrow.setHours(17, 0, 0, 0);
        return {
          content: [
            {
              type: 'tool-call',
              toolCallId: 'cli-tc-create',
              toolName: 'createTask',
              input: JSON.stringify({
                title: 'buy milk',
                dueDate: tomorrow.toISOString(),
                priority: 'MEDIUM',
              }),
            },
          ],
          finishReason: { unified: 'tool-calls', raw: 'tool_calls' },
          usage: makeMockStepFinishUsage(),
          warnings: [],
        };
      }

      return {
        content: [
          {
            type: 'text',
            text: 'Created task "buy milk" for tomorrow at 5:00 PM.',
          },
        ],
        finishReason: { unified: 'stop', raw: 'stop' },
        usage: makeMockStepFinishUsage(),
        warnings: [],
      };
    },
  });

  const registry = createModelRegistry({
    env: baseEnv,
    verifiedModels: ['gemini-mock-fast', 'gemini-mock-advanced', 'gemini-mock-fallback'],
    providerOverride: new MockProviderV4({
      languageModels: {
        'gemini-mock-fast': mockModel,
        'gemini-mock-advanced': mockModel,
        'gemini-mock-fallback': mockModel,
      },
    }),
  });

  return { env: baseEnv, registry };
}

async function main(): Promise<void> {
  loadDotEnv({ path: '.env.local', quiet: true });
  loadDotEnv({ quiet: true });
  resetEnvCache();

  const options = parseCliArgs(process.argv.slice(2));
  const userId = getCurrentUserId();

  console.log(`\n=== Planora Agent CLI (Phase 3) ===`);
  console.log(
    `Mode: ${options.mock ? 'OFFLINE MOCK (--mock)' : 'LIVE (D-041 fail-closed guarded)'}`,
  );
  console.log(`Prompt: ${options.prompt}\n`);

  const mockConfig = options.mock ? buildMockAgentRegistry(options.prompt) : null;
  const result = await runAgent({
    prompt: options.prompt,
    userId,
    requestId: randomUUID(),
    trackUsage: !options.noUsage && !options.mock,
    envOverride: mockConfig ? mockConfig.env : getEnv(),
    registryOverride: mockConfig ? mockConfig.registry : undefined,
  });

  for (const step of result.steps) {
    console.log(`--- Step ${step.stepIndex} (finish: ${step.finishReason}) ---`);
    if (step.text.trim()) {
      console.log(`Model text: ${step.text}`);
    }
    for (const call of step.toolCalls) {
      console.log(`Tool call: ${call.toolName}`);
      console.log(`Arguments: ${JSON.stringify(call.input)}`);
      console.log(`Result: ${JSON.stringify(call.result)}`);
    }
  }

  console.log(`\n--- Final Answer (${result.roleUsed} / ${result.modelUsed}) ---`);
  console.log(result.text);
}

main()
  .catch((err) => {
    if (err instanceof ModelUnavailableError) {
      console.error(`\n[Agent CLI Blocked] ${err.message}`);
      console.error(
        'Note: Live Gemini models remain fail-closed while D-041 VERIFIED_FREE_TIER_MODELS = []. Run with "--mock" for offline step tracing.',
      );
      process.exitCode = 1;
      return;
    }
    console.error('\n[Agent CLI Error]', err instanceof Error ? err.message : 'Unexpected error');
    process.exitCode = 1;
  })
  .finally(async () => {
    await closeDb().catch(() => {});
  });
