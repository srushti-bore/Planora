import { and, eq, gt, isNull, sql } from 'drizzle-orm';
import { getDb, type PlanoraDatabase } from '@/db/client';
import { sessions, users, type SessionRow, type UserRow } from '@/db/schema';
import { ConflictError } from '@/lib/errors';

export interface ActiveSessionWithUser {
  session: SessionRow;
  user: UserRow;
}

function isUniqueViolation(error: unknown): boolean {
  if (!error || typeof error !== 'object') {
    return false;
  }
  const err = error as { code?: unknown; cause?: { code?: unknown } };
  return err.code === '23505' || err.cause?.code === '23505';
}

export class AuthRepository {
  private readonly dbOverride?: PlanoraDatabase;

  constructor(dbOverride?: PlanoraDatabase) {
    this.dbOverride = dbOverride;
  }

  private get db(): PlanoraDatabase {
    return this.dbOverride ?? getDb();
  }

  async createUser(input: { email: string; name: string; passwordHash: string }): Promise<UserRow> {
    try {
      const [created] = await this.db
        .insert(users)
        .values({
          email: input.email.trim().toLowerCase(),
          name: input.name.trim(),
          passwordHash: input.passwordHash,
        })
        .returning();

      if (!created) {
        throw new Error('Failed to create user');
      }
      return created;
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictError('An account with this email already exists');
      }
      throw error;
    }
  }

  async findUserByEmail(email: string): Promise<UserRow | null> {
    const normalized = email.trim().toLowerCase();
    const [row] = await this.db
      .select()
      .from(users)
      .where(sql`lower(${users.email}) = ${normalized}`)
      .limit(1);
    return row ?? null;
  }

  async findUserById(userId: string): Promise<UserRow | null> {
    const [row] = await this.db.select().from(users).where(eq(users.id, userId)).limit(1);
    return row ?? null;
  }

  async createSession(input: {
    userId: string;
    tokenHash: string;
    expiresAt: Date;
  }): Promise<SessionRow> {
    const [created] = await this.db
      .insert(sessions)
      .values({
        userId: input.userId,
        tokenHash: input.tokenHash,
        expiresAt: input.expiresAt,
      })
      .returning();

    if (!created) {
      throw new Error('Failed to create session');
    }
    return created;
  }

  async findActiveSessionWithUser(
    tokenHash: string,
    now: Date = new Date(),
  ): Promise<ActiveSessionWithUser | null> {
    const [row] = await this.db
      .select({
        session: sessions,
        user: users,
      })
      .from(sessions)
      .innerJoin(users, eq(sessions.userId, users.id))
      .where(
        and(
          eq(sessions.tokenHash, tokenHash),
          isNull(sessions.revokedAt),
          gt(sessions.expiresAt, now),
        ),
      )
      .limit(1);

    return row ?? null;
  }

  async refreshSessionExpiry(
    sessionId: string,
    expiresAt: Date,
    lastSeenAt: Date = new Date(),
  ): Promise<void> {
    await this.db.update(sessions).set({ expiresAt, lastSeenAt }).where(eq(sessions.id, sessionId));
  }

  async revokeSessionByTokenHash(tokenHash: string, revokedAt: Date = new Date()): Promise<void> {
    await this.db
      .update(sessions)
      .set({ revokedAt })
      .where(and(eq(sessions.tokenHash, tokenHash), isNull(sessions.revokedAt)));
  }

  async revokeAllUserSessions(userId: string, revokedAt: Date = new Date()): Promise<void> {
    await this.db
      .update(sessions)
      .set({ revokedAt })
      .where(and(eq(sessions.userId, userId), isNull(sessions.revokedAt)));
  }
}

export const authRepository = new AuthRepository();
