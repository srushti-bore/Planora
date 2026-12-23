import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getSecurityHeaders } from '../../next.config';
import ChatTestPage from '@/app/chat-test/page';
import { ForbiddenError, RateLimitedError } from '@/lib/errors';
import { validateSameOriginMutation } from '@/lib/origin-guard';
import {
  checkRateLimit,
  enforceRateLimit,
  extractClientIp,
  resetRateLimiterForTesting,
} from '@/lib/rate-limit';

const mockNotFound = vi.fn(() => {
  throw new Error('NEXT_NOT_FOUND');
});

vi.mock('next/navigation', () => ({
  notFound: () => mockNotFound(),
}));

describe('WP-8C Security Headers, Rate Limiting, Origin Guard & Prod Gating', () => {
  const ORIGINAL_NODE_ENV = process.env.NODE_ENV;

  beforeEach(() => {
    resetRateLimiterForTesting();
    mockNotFound.mockClear();
  });

  afterEach(() => {
    vi.stubEnv('NODE_ENV', ORIGINAL_NODE_ENV);
  });

  it('enforces sliding-window rate limits and extracts client IP safely', () => {
    const t0 = 1_700_000_000_000;
    const r1 = checkRateLimit({ key: 'k1', limit: 2, windowMs: 60_000, now: t0 });
    const r2 = checkRateLimit({ key: 'k1', limit: 2, windowMs: 60_000, now: t0 + 100 });
    expect(r1.allowed).toBe(true);
    expect(r2.allowed).toBe(true);
    expect(r2.remaining).toBe(0);

    expect(() =>
      enforceRateLimit({ key: 'k1', limit: 2, windowMs: 60_000, now: t0 + 200 }),
    ).toThrow(RateLimitedError);

    // Window expires
    const r3 = checkRateLimit({ key: 'k1', limit: 2, windowMs: 60_000, now: t0 + 60_500 });
    expect(r3.allowed).toBe(true);

    const ipReq = new Request('http://localhost:3000/api/auth/login', {
      headers: { 'x-forwarded-for': '203.0.113.10, 10.0.0.1' },
    });
    expect(extractClientIp(ipReq)).toBe('203.0.113.10');
  });

  it('validates Origin/Host on mutating requests and rejects cross-origin requests with 403', () => {
    // Safe GET even with Origin
    expect(() =>
      validateSameOriginMutation(
        new Request('http://localhost:3000/api/tasks', {
          method: 'GET',
          headers: { origin: 'https://evil.example' },
        }),
      ),
    ).not.toThrow();

    // Same-origin POST succeeds
    expect(() =>
      validateSameOriginMutation(
        new Request('http://localhost:3000/api/tasks', {
          method: 'POST',
          headers: { host: 'localhost:3000', origin: 'http://localhost:3000' },
        }),
      ),
    ).not.toThrow();

    // Forwarded host matches Origin
    expect(() =>
      validateSameOriginMutation(
        new Request('http://internal:3000/api/tasks', {
          method: 'PATCH',
          headers: {
            'x-forwarded-host': 'planora.example.com',
            origin: 'https://planora.example.com',
          },
        }),
      ),
    ).not.toThrow();

    // Cross-origin POST rejected
    expect(() =>
      validateSameOriginMutation(
        new Request('http://localhost:3000/api/tasks', {
          method: 'POST',
          headers: { host: 'localhost:3000', origin: 'https://attacker.example' },
        }),
      ),
    ).toThrow(ForbiddenError);

    // Null/malformed origin rejected
    expect(() =>
      validateSameOriginMutation(
        new Request('http://localhost:3000/api/tasks', {
          method: 'DELETE',
          headers: { host: 'localhost:3000', origin: 'null' },
        }),
      ),
    ).toThrow(ForbiddenError);
  });

  it('configures approved security headers including HSTS in production', () => {
    const devHeaders = getSecurityHeaders(false);
    const prodHeaders = getSecurityHeaders(true);

    const map = new Map(prodHeaders.map((h) => [h.key, h.value]));
    expect(map.get('X-Content-Type-Options')).toBe('nosniff');
    expect(map.get('X-Frame-Options')).toBe('DENY');
    expect(map.get('Referrer-Policy')).toBe('strict-origin-when-cross-origin');
    expect(map.get('Permissions-Policy')).toContain('microphone=(self)');
    expect(map.get('Content-Security-Policy')).toContain("frame-ancestors 'none'");
    expect(map.get('Strict-Transport-Security')).toContain('max-age=31536000');
    expect(devHeaders.some((h) => h.key === 'Strict-Transport-Security')).toBe(false);
  });

  it('gates /chat-test to 404 in production (FIND-4-04)', () => {
    vi.stubEnv('NODE_ENV', 'production');
    expect(() => ChatTestPage()).toThrow('NEXT_NOT_FOUND');
    expect(mockNotFound).toHaveBeenCalledTimes(1);
  });
});
