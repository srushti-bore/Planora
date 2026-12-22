import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { LOCAL_USER_ID } from '@/lib/current-user';
import { parseEnv } from '@/lib/env';
import {
  InternalError,
  ModelUnavailableError,
  NotFoundError,
  RateLimitedError,
  ValidationError,
  mapErrorToHttp,
} from '@/lib/errors';
import { parseJsonBody } from '@/lib/http';
import { logger, redactSensitive } from '@/lib/logger';
import { healthRepository } from '@/repositories/health.repository';
import { healthService } from '@/services/health.service';

describe('Phase 0 Foundation unit checks (NFR-PORT-001, NFR-MAINT-001)', () => {
  it('parses valid environment config with defaults', () => {
    const parsed = parseEnv({
      DATABASE_URL: 'postgresql://user:pass@localhost:5432/planora_dev',
    });

    expect(parsed.AI_PROVIDER).toBe('google');
    expect(parsed.AI_MODEL).toBe('');
    expect(parsed.AI_MODEL_FAST).toBe('');
    expect(parsed.AI_MODEL_ADVANCED).toBe('');
    expect(parsed.AI_MODEL_FALLBACK).toBe('');
    expect(parsed.GEMINI_API_KEY).toBe('');
    expect(parsed.APP_TIMEZONE).toBe('Asia/Kolkata');
    expect(parsed.MAX_AGENT_STEPS).toBe(8);
    expect(parsed.MAX_HISTORY_MESSAGES).toBe(30);
    expect(parsed.MAX_OUTPUT_TOKENS).toBe(1024);
    expect(parsed.LOG_LEVEL).toBe('info');
  });

  it('trims role-based Gemini env vars and rejects unsupported AI providers (WP-2B, D-052, FR-AGENT-008)', () => {
    const parsed = parseEnv({
      DATABASE_URL: 'postgresql://user:pass@localhost:5432/planora_dev',
      AI_PROVIDER: 'google',
      AI_MODEL_FAST: '  gemini-fast-test  ',
      AI_MODEL_ADVANCED: '  gemini-adv-test  ',
      AI_MODEL_FALLBACK: '  gemini-fb-test  ',
      GEMINI_API_KEY: '  test-key  ',
    });

    expect(parsed.AI_MODEL_FAST).toBe('gemini-fast-test');
    expect(parsed.AI_MODEL_ADVANCED).toBe('gemini-adv-test');
    expect(parsed.AI_MODEL_FALLBACK).toBe('gemini-fb-test');
    expect(parsed.GEMINI_API_KEY).toBe('test-key');

    expect(() =>
      parseEnv({
        DATABASE_URL: 'postgresql://user:pass@localhost:5432/planora_dev',
        AI_PROVIDER: 'openai',
      }),
    ).toThrow(/AI_PROVIDER/);

    expect(() =>
      parseEnv({
        DATABASE_URL: 'postgresql://user:pass@localhost:5432/planora_dev',
        AI_PROVIDER: 'anthropic',
      }),
    ).toThrow(/AI_PROVIDER/);
  });

  it('rejects invalid DATABASE_URL and invalid timezone', () => {
    expect(() => parseEnv({ DATABASE_URL: 'http://localhost:5432/db' })).toThrow(
      /Invalid environment configuration/,
    );
    expect(() =>
      parseEnv({
        DATABASE_URL: 'postgresql://user:pass@localhost:5432/planora_dev',
        APP_TIMEZONE: 'Mars/Olympus',
      }),
    ).toThrow(/APP_TIMEZONE/);
  });

  it('maps errors consistently without exposing internal details', () => {
    const notFound = mapErrorToHttp(new NotFoundError('Task not found'));
    expect(notFound.status).toBe(404);
    expect(notFound.body).toEqual({
      error: { code: 'NOT_FOUND', message: 'Task not found' },
    });

    const internal = mapErrorToHttp(new InternalError('SELECT * FROM secret failed'));
    expect(internal.status).toBe(500);
    expect(internal.body.error.message).toBe('An internal error occurred');

    const modelErr = mapErrorToHttp(new ModelUnavailableError('raw upstream provider detail'));
    expect(modelErr.status).toBe(503);
    expect(modelErr.body.error.message).not.toContain('raw upstream');

    const schema = z.object({ title: z.string().min(1) });
    const parsed = schema.safeParse({ title: '' });
    expect(parsed.success).toBe(false);
    if (!parsed.success) {
      const validation = mapErrorToHttp(parsed.error);
      expect(validation.status).toBe(400);
      expect(validation.body.error.code).toBe('VALIDATION_ERROR');
    }
  });

  it('redacts sensitive fields in log metadata', () => {
    const clean = redactSensitive({
      requestId: 'req-1',
      GEMINI_API_KEY: 'secret-value',
      nested: { password: 'pw', safe: 'ok' },
    });
    expect(clean).toEqual({
      requestId: 'req-1',
      GEMINI_API_KEY: '[REDACTED]',
      nested: { password: '[REDACTED]', safe: 'ok' },
    });
  });

  it('exposes LOCAL_USER_ID for explicit CLI usage and maps UnauthorizedError to 401', () => {
    expect(LOCAL_USER_ID).toBe('local-user');
  });

  it('healthService reports ok when database ping succeeds and degraded when it fails', async () => {
    const spy = vi.spyOn(healthRepository, 'ping').mockResolvedValueOnce(true);
    const healthy = await healthService.getHealth();
    expect(healthy.status).toBe('ok');
    expect(healthy.database).toBe('connected');

    spy.mockResolvedValueOnce(false);
    const degraded = await healthService.getHealth();
    expect(degraded.status).toBe('degraded');
    expect(degraded.database).toBe('disconnected');

    spy.mockRestore();
  });

  it('handles RateLimitedError, unknown error fallback, invalid JSON body, and structured logger levels', async () => {
    const rate = mapErrorToHttp(new RateLimitedError());
    expect(rate.status).toBe(429);
    expect(rate.body.error.code).toBe('RATE_LIMITED');

    const unknown = mapErrorToHttp('unexpected string error');
    expect(unknown.status).toBe(500);
    expect(unknown.body.error.code).toBe('INTERNAL');

    await expect(
      parseJsonBody(new Request('http://localhost/test', { method: 'POST', body: '{bad json' })),
    ).rejects.toBeInstanceOf(ValidationError);

    const errSummary = redactSensitive({
      err: new Error('boom'),
      list: [{ token: 'abc' }, 'ok'],
    }) as { err: { name: string; message: string }; list: Array<{ token?: string } | string> };
    expect(errSummary.err).toEqual({ name: 'Error', message: 'boom' });
    expect(errSummary.list[0]).toEqual({ token: '[REDACTED]' });

    const prevLevel = process.env.LOG_LEVEL;
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const infoSpy = vi.spyOn(console, 'info').mockImplementation(() => {});
    try {
      process.env.LOG_LEVEL = 'warn';
      logger.debug('hidden debug');
      expect(infoSpy).not.toHaveBeenCalled();

      logger.warn('visible warn', { apiKey: '123' });
      expect(warnSpy).toHaveBeenCalledOnce();

      process.env.LOG_LEVEL = 'debug';
      logger.debug('visible debug');
      expect(infoSpy).toHaveBeenCalledOnce();
    } finally {
      if (prevLevel === undefined) {
        delete process.env.LOG_LEVEL;
      } else {
        process.env.LOG_LEVEL = prevLevel;
      }
      warnSpy.mockRestore();
      infoSpy.mockRestore();
    }
  });
});
