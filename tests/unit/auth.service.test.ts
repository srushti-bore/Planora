import { describe, expect, it, vi } from 'vitest';
import {
  generateSessionToken,
  hashPassword,
  hashSessionToken,
  SCRYPT_N,
  verifyDummyPassword,
  verifyPassword,
} from '@/lib/auth-crypto';
import { resetEnvCache } from '@/lib/env';
import { UnauthorizedError } from '@/lib/errors';
import type { AuthRepository } from '@/repositories/auth.repository';
import { AuthService } from '@/services/auth.service';
import { loginSchema, registerSchema } from '@/validation/auth.schema';

describe('WP-8B Auth Crypto, Schemas & AuthService Unit Tests', () => {
  it('hashes passwords with scrypt N=16384 and verifies with constant-time comparison', () => {
    const h1 = hashPassword('CorrectHorseBattery99');
    const h2 = hashPassword('CorrectHorseBattery99');
    expect(h1).toMatch(new RegExp(`^scrypt\\$${SCRYPT_N}\\$8\\$1\\$[0-9a-f]{32}\\$[0-9a-f]{128}$`));
    expect(h1).not.toBe(h2);
    expect(verifyPassword('CorrectHorseBattery99', h1)).toBe(true);
    expect(verifyPassword('WrongPassword99', h1)).toBe(false);
    expect(verifyPassword('x', 'invalid-format')).toBe(false);
    expect(() => verifyDummyPassword('anything')).not.toThrow();
  });

  it('generates opaque 32-byte base64url tokens and deterministic SHA-256 hashes', () => {
    const t1 = generateSessionToken();
    const t2 = generateSessionToken();
    expect(t1).not.toBe(t2);
    expect(t1.length).toBeGreaterThanOrEqual(40);
    const digest = hashSessionToken(t1);
    expect(digest).toMatch(/^[0-9a-f]{64}$/);
    expect(digest).not.toBe(t1);
  });

  it('validates and normalizes register/login payloads strictly', () => {
    const reg = registerSchema.parse({
      email: '  Alice@Example.COM ',
      name: '  Alice  ',
      password: 'Password123',
    });
    expect(reg.email).toBe('alice@example.com');
    expect(reg.name).toBe('Alice');

    expect(() =>
      registerSchema.parse({ email: 'a@b.com', name: 'A', password: 'short' }),
    ).toThrow();
    expect(() =>
      loginSchema.parse({ email: 'a@b.com', password: 'Password123', extra: true }),
    ).toThrow();
  });

  it('registers, logs in, slides session expiry <50% TTL, and revokes on logout', async () => {
    process.env.DATABASE_URL = 'postgresql://user:pass@localhost:5432/planora_test';
    resetEnvCache();
    const now = new Date('2026-12-21T10:00:00.000Z');
    const createdUsers = new Map<
      string,
      { id: string; email: string; name: string; passwordHash: string }
    >();
    const createdSessions = new Map<
      string,
      { id: string; userId: string; tokenHash: string; expiresAt: Date; revokedAt: Date | null }
    >();

    const mockRepo = {
      createUser: vi.fn(async (input: { email: string; name: string; passwordHash: string }) => {
        const user = { id: 'user-1', ...input };
        createdUsers.set(input.email, user);
        return user;
      }),
      findUserByEmail: vi.fn(async (email: string) => createdUsers.get(email) ?? null),
      createSession: vi.fn(
        async (input: { userId: string; tokenHash: string; expiresAt: Date }) => {
          const session = { id: 'sess-1', ...input, revokedAt: null };
          createdSessions.set(input.tokenHash, session);
          return session;
        },
      ),
      findActiveSessionWithUser: vi.fn(async (tokenHash: string, at: Date) => {
        const session = createdSessions.get(tokenHash);
        if (!session || session.revokedAt || session.expiresAt <= at) return null;
        const user = [...createdUsers.values()].find((u) => u.id === session.userId);
        return user ? { session, user } : null;
      }),
      refreshSessionExpiry: vi.fn(async (sessionId: string, newExpires: Date) => {
        for (const s of createdSessions.values()) {
          if (s.id === sessionId) s.expiresAt = newExpires;
        }
      }),
      revokeSessionByTokenHash: vi.fn(async (tokenHash: string, revokedAt: Date) => {
        const s = createdSessions.get(tokenHash);
        if (s) s.revokedAt = revokedAt;
      }),
      revokeAllUserSessions: vi.fn(async (userId: string, revokedAt: Date) => {
        for (const s of createdSessions.values()) {
          if (s.userId === userId) s.revokedAt = revokedAt;
        }
      }),
    } as unknown as AuthRepository;

    const svc = new AuthService(mockRepo);
    const reg = await svc.register(
      { email: 'alice@example.com', name: 'Alice', password: 'Password123' },
      now,
    );
    expect(reg.user.id).toBe('user-1');
    expect(createdSessions.has(reg.sessionToken)).toBe(false);
    expect(createdSessions.has(hashSessionToken(reg.sessionToken))).toBe(true);

    // Wrong password & unknown email both throw UnauthorizedError
    await expect(
      svc.login({ email: 'alice@example.com', password: 'WrongPassword' }, now),
    ).rejects.toBeInstanceOf(UnauthorizedError);
    await expect(
      svc.login({ email: 'nobody@example.com', password: 'Password123' }, now),
    ).rejects.toBeInstanceOf(UnauthorizedError);

    // Sliding refresh triggers when remaining TTL < 50% (after 4 days of 7-day TTL)
    const after4Days = new Date(now.getTime() + 4 * 86_400_000);
    const authed = await svc.authenticateSessionToken(reg.sessionToken, after4Days);
    expect(authed.user.id).toBe('user-1');
    expect(mockRepo.refreshSessionExpiry).toHaveBeenCalledTimes(1);

    // Logout revokes token
    await svc.logout(reg.sessionToken, after4Days);
    await expect(svc.authenticateSessionToken(reg.sessionToken, after4Days)).rejects.toBeInstanceOf(
      UnauthorizedError,
    );

    // Missing token throws UnauthorizedError
    await expect(svc.authenticateSessionToken(undefined, now)).rejects.toBeInstanceOf(
      UnauthorizedError,
    );
  });
});
