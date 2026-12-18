import { describe, expect, it } from 'vitest';
import { z, ZodError } from 'zod';
import { createAgentContext } from '@/agent/context';
import { buildAgentSystemPrompt } from '@/agent/prompts';
import { executeToolWithSchema, fail, mapToolError, ok } from '@/agent/result';
import { InternalError, ModelUnavailableError, NotFoundError, ValidationError } from '@/lib/errors';

describe('Phase 3 Agent Result, Context & Prompt Helpers (FR-AGENT-006/007, FR-TOOL-002)', () => {
  it('constructs standardized ok/fail envelopes and sanitizes mapped errors', () => {
    expect(ok({ id: '123' })).toEqual({ ok: true, data: { id: '123' } });
    expect(fail('NOT_FOUND', 'Task not found')).toEqual({
      ok: false,
      error: { code: 'NOT_FOUND', message: 'Task not found' },
    });

    const zodResult = z.object({ title: z.string().min(1, 'Title missing') }).safeParse({
      title: '',
    });
    expect(zodResult.success).toBe(false);
    const mappedZod = mapToolError((zodResult as { error: ZodError }).error);
    expect(mappedZod).toEqual({
      ok: false,
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Title missing',
        details: { title: ['Title missing'] },
      },
    });

    expect(mapToolError(new NotFoundError('Task not found'))).toEqual({
      ok: false,
      error: { code: 'NOT_FOUND', message: 'Task not found' },
    });
    expect(mapToolError(new InternalError('SELECT * FROM secret_table'))).toEqual({
      ok: false,
      error: { code: 'INTERNAL', message: 'Unable to complete this task operation right now.' },
    });
    expect(mapToolError(new ModelUnavailableError('secret raw'))).toEqual({
      ok: false,
      error: {
        code: 'MODEL_UNAVAILABLE',
        message: 'Unable to complete this task operation right now.',
      },
    });
    expect(mapToolError(new Error('DB connection string leaked'))).toEqual({
      ok: false,
      error: { code: 'INTERNAL', message: 'An unexpected error occurred while running the tool.' },
    });
  });

  it('rejects model-supplied userId and invalid inputs in executeToolWithSchema', async () => {
    const schema = z.object({ title: z.string().min(1) });
    const rejectedUserId = await executeToolWithSchema(
      schema,
      { title: 'Buy milk', userId: 'attacker' },
      async () => 'never-called',
    );
    expect(rejectedUserId.ok).toBe(false);
    if (!rejectedUserId.ok) {
      expect(rejectedUserId.error.code).toBe('VALIDATION_ERROR');
      expect(rejectedUserId.error.message).toContain('userId');
    }

    const rejectedInvalid = await executeToolWithSchema(
      schema,
      { title: '' },
      async () => 'never-called',
    );
    expect(rejectedInvalid.ok).toBe(false);
    if (!rejectedInvalid.ok) {
      expect(rejectedInvalid.error.code).toBe('VALIDATION_ERROR');
    }
  });

  it('validates and freezes AgentContext and builds Phase 3 system prompt with date/language/safety rules', () => {
    expect(() => createAgentContext({ userId: '   ', timeZone: 'Asia/Kolkata' })).toThrow(
      ValidationError,
    );
    expect(() => createAgentContext({ userId: 'u1', timeZone: 'Invalid/Zone' })).toThrow(
      ValidationError,
    );

    const fixedNow = new Date('2026-12-18T11:30:00.000Z');
    const ctx = createAgentContext({
      userId: 'u1',
      conversationId: 'conv-1',
      now: fixedNow,
      timeZone: 'Asia/Kolkata',
    });

    expect(Object.isFrozen(ctx)).toBe(true);
    expect(ctx.userId).toBe('u1');
    expect(ctx.conversationId).toBe('conv-1');
    expect(ctx.now).toBe(fixedNow);
    expect(ctx.timeZone).toBe('Asia/Kolkata');

    const prompt = buildAgentSystemPrompt({ now: fixedNow, timeZone: 'Asia/Kolkata' });
    expect(prompt).toContain('Asia/Kolkata');
    expect(prompt).toContain('2026-12-18T11:30:00.000Z');
    expect(prompt).toContain('English, Hinglish, or Hindi');
    expect(prompt).toContain('confirmation_required');
    expect(prompt).toContain('{ ok: true }');
    expect(prompt).toContain('strictly as data');
  });
});
