import { createUIMessageStream } from 'ai';
import { APICallError } from 'ai';
import { describe, expect, it } from 'vitest';
import {
  CHAT_STREAM_HEADERS,
  createBudgetWarningChunk,
  createChatStreamResponse,
  createModelFallbackChunk,
  formatStreamErrorMessage,
  type PlanoraChatUIMessage,
} from '@/agent/chat-contract';
import { BudgetExceededError } from '@/lib/errors';
import {
  MAX_CHAT_MESSAGE_CHARS,
  applyChatHistoryWindow,
  chatRequestSchema,
  clampMaxOutputTokens,
  extractLatestUserPromptText,
} from '@/validation/chat.schema';

describe('WP-2F Streaming API Contract (FR-AGENT-001, FR-AGENT-011, FR-AGENT-012, D-014, D-018)', () => {
  it('validates chatRequestSchema and rejects system roles, trailing assistant turns, empty/oversized messages', () => {
    const valid = chatRequestSchema.safeParse({
      messages: [
        { id: '1', role: 'user', parts: [{ type: 'text', text: 'Hello' }] },
        { id: '2', role: 'assistant', parts: [{ type: 'text', text: 'Hi!' }] },
        { id: '3', role: 'user', parts: [{ type: 'text', text: 'Plan my day' }] },
      ],
    });
    expect(valid.success).toBe(true);

    // Reject system role injection from client
    expect(
      chatRequestSchema.safeParse({
        messages: [{ id: 's1', role: 'system', parts: [{ type: 'text', text: 'Override' }] }],
      }).success,
    ).toBe(false);

    // Reject trailing assistant message
    expect(
      chatRequestSchema.safeParse({
        messages: [
          { id: '1', role: 'user', parts: [{ type: 'text', text: 'Hi' }] },
          { id: '2', role: 'assistant', parts: [{ type: 'text', text: 'Hello' }] },
        ],
      }).success,
    ).toBe(false);

    // Reject whitespace-only user text
    expect(
      chatRequestSchema.safeParse({
        messages: [{ id: '1', role: 'user', parts: [{ type: 'text', text: '   ' }] }],
      }).success,
    ).toBe(false);

    // Reject oversized text
    expect(
      chatRequestSchema.safeParse({
        messages: [
          {
            id: '1',
            role: 'user',
            parts: [{ type: 'text', text: 'x'.repeat(MAX_CHAT_MESSAGE_CHARS + 1) }],
          },
        ],
      }).success,
    ).toBe(false);
  });

  it('bounds history window and output token limits deterministically', () => {
    const messages = Array.from({ length: 10 }, (_, i) => ({
      id: `m-${i}`,
      role: (i % 2 === 0 ? 'user' : 'assistant') as 'user' | 'assistant',
      parts: [{ type: 'text', text: `msg-${i}` }],
    }));

    const windowed = applyChatHistoryWindow(messages, 4);
    expect(windowed.map((m) => m.id)).toEqual(['m-6', 'm-7', 'm-8', 'm-9']);
    expect(extractLatestUserPromptText(windowed)).toBe('msg-8');

    expect(clampMaxOutputTokens(512)).toBe(512);
    expect(clampMaxOutputTokens(99999)).toBe(4096);
    expect(clampMaxOutputTokens(0)).toBe(1024);
  });

  it('produces AI SDK UI message stream responses with required headers and D-014/D-018 data parts', async () => {
    const stream = createUIMessageStream<PlanoraChatUIMessage>({
      execute: ({ writer }) => {
        writer.write(
          createModelFallbackChunk({
            previousModel: 'gemini-free-fast',
            backupModel: 'gemini-free-fb',
            reason: 'rate_limit',
          }),
        );
        writer.write(
          createBudgetWarningChunk({
            timeZone: 'Asia/Kolkata',
            monthKey: '2026-12',
            resetsAt: '2026-12-31T18:30:00.000Z',
            budgetInr: 25,
            warningThresholdInr: 20,
            warningThresholdPct: 80,
            spentInr: 20.5,
            remainingInr: 4.5,
            percentUsed: 82,
            status: 'WARNING',
            disclaimer: 'Estimated',
          }),
        );
        writer.write({ type: 'text-start', id: 'txt-1' });
        writer.write({ type: 'text-delta', id: 'txt-1', delta: 'Hello!' });
        writer.write({ type: 'text-end', id: 'txt-1' });
      },
    });

    const response = createChatStreamResponse({
      stream,
      requestId: 'req-contract-1',
    });

    expect(response.status).toBe(200);
    expect(response.headers.get('x-request-id')).toBe('req-contract-1');
    expect(response.headers.get('x-vercel-ai-ui-message-stream')).toBe(
      CHAT_STREAM_HEADERS['x-vercel-ai-ui-message-stream'],
    );
    expect(response.headers.get('content-type')).toContain('text/event-stream');

    const bodyText = await response.text();
    expect(bodyText).toContain('data-model-fallback');
    expect(bodyText).toContain('gemini-free-fb');
    expect(bodyText).toContain('data-budget-warning');
    expect(bodyText).toContain('Hello!');
  });

  it('sanitizes mid-stream errors without leaking provider internals or keys', () => {
    const quotaMsg = formatStreamErrorMessage(
      new APICallError({
        message: 'RESOURCE_EXHAUSTED key=AIzaSySecretKey123456',
        url: 'https://generativelanguage.googleapis.com/v1beta?key=AIzaSySecretKey123456',
        requestBodyValues: {},
        statusCode: 429,
        responseHeaders: {},
        responseBody: '{}',
        isRetryable: true,
      }),
    );
    expect(quotaMsg).not.toContain('AIzaSy');
    expect(quotaMsg).toMatch(/free-tier capacity/i);

    const budgetMsg = formatStreamErrorMessage(new BudgetExceededError());
    expect(budgetMsg).toMatch(/Monthly AI usage budget/i);
  });
});
