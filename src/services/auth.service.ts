import {
  generateSessionToken,
  hashPassword,
  hashSessionToken,
  verifyDummyPassword,
  verifyPassword,
} from '@/lib/auth-crypto';
import { getEnv } from '@/lib/env';
import { UnauthorizedError } from '@/lib/errors';
import { authRepository, type AuthRepository } from '@/repositories/auth.repository';
import {
  loginSchema,
  registerSchema,
  type AuthUserDto,
  type LoginInput,
  type RegisterInput,
} from '@/validation/auth.schema';

const MS_PER_DAY = 86_400_000;

export interface AuthSessionResult {
  user: AuthUserDto;
  sessionToken: string;
  expiresAt: Date;
}

export interface AuthenticatedSession {
  user: AuthUserDto;
  sessionId: string;
  expiresAt: Date;
}

function toUserDto(row: { id: string; email: string; name: string }): AuthUserDto {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
  };
}

function getSessionTtlMs(): number {
  const { SESSION_TTL_DAYS } = getEnv();
  return SESSION_TTL_DAYS * MS_PER_DAY;
}

export class AuthService {
  private readonly repo: AuthRepository;

  constructor(repo: AuthRepository = authRepository) {
    this.repo = repo;
  }

  async register(rawInput: RegisterInput, now: Date = new Date()): Promise<AuthSessionResult> {
    const input = registerSchema.parse(rawInput);
    const passwordHash = hashPassword(input.password);
    const user = await this.repo.createUser({
      email: input.email,
      name: input.name,
      passwordHash,
    });

    const sessionToken = generateSessionToken();
    const tokenHash = hashSessionToken(sessionToken);
    const expiresAt = new Date(now.getTime() + getSessionTtlMs());

    await this.repo.createSession({
      userId: user.id,
      tokenHash,
      expiresAt,
    });

    return {
      user: toUserDto(user),
      sessionToken,
      expiresAt,
    };
  }

  async login(rawInput: LoginInput, now: Date = new Date()): Promise<AuthSessionResult> {
    const input = loginSchema.parse(rawInput);
    const user = await this.repo.findUserByEmail(input.email);

    if (!user) {
      verifyDummyPassword(input.password);
      throw new UnauthorizedError('Invalid email or password');
    }

    if (!verifyPassword(input.password, user.passwordHash)) {
      throw new UnauthorizedError('Invalid email or password');
    }

    const sessionToken = generateSessionToken();
    const tokenHash = hashSessionToken(sessionToken);
    const expiresAt = new Date(now.getTime() + getSessionTtlMs());

    await this.repo.createSession({
      userId: user.id,
      tokenHash,
      expiresAt,
    });

    return {
      user: toUserDto(user),
      sessionToken,
      expiresAt,
    };
  }

  async authenticateSessionToken(
    rawToken: string | null | undefined,
    now: Date = new Date(),
  ): Promise<AuthenticatedSession> {
    if (!rawToken || rawToken.trim().length === 0) {
      throw new UnauthorizedError('Authentication required');
    }

    const tokenHash = hashSessionToken(rawToken);
    const found = await this.repo.findActiveSessionWithUser(tokenHash, now);

    if (!found) {
      throw new UnauthorizedError('Session is missing, expired, or revoked');
    }

    const ttlMs = getSessionTtlMs();
    const remainingMs = found.session.expiresAt.getTime() - now.getTime();
    let effectiveExpiresAt = found.session.expiresAt;

    if (remainingMs < ttlMs / 2) {
      effectiveExpiresAt = new Date(now.getTime() + ttlMs);
      await this.repo.refreshSessionExpiry(found.session.id, effectiveExpiresAt, now);
    }

    return {
      user: toUserDto(found.user),
      sessionId: found.session.id,
      expiresAt: effectiveExpiresAt,
    };
  }

  async logout(rawToken: string | null | undefined, now: Date = new Date()): Promise<void> {
    if (!rawToken || rawToken.trim().length === 0) {
      return;
    }
    const tokenHash = hashSessionToken(rawToken);
    await this.repo.revokeSessionByTokenHash(tokenHash, now);
  }

  async logoutAll(userId: string, now: Date = new Date()): Promise<void> {
    await this.repo.revokeAllUserSessions(userId, now);
  }
}

export const authService = new AuthService();
