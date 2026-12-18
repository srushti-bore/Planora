import { and, asc, desc, eq } from 'drizzle-orm';
import { getDb, type PlanoraDatabase } from '@/db/client';
import {
  conversations,
  messages,
  type ConversationRole,
  type ConversationRow,
  type MessageRow,
} from '@/db/schema';

export type ConversationDbExecutor =
  PlanoraDatabase | Parameters<Parameters<PlanoraDatabase['transaction']>[0]>[0];

export interface AppendConversationMessageInput {
  userId: string;
  conversationId: string;
  role: ConversationRole;
  parts: Array<Record<string, unknown>>;
  autoTitleIfNull?: string | null;
  createdAt?: Date;
}

export interface AppendConversationMessageResult {
  conversation: ConversationRow;
  message: MessageRow;
}

export const conversationRepository = {
  async listByUser(userId: string): Promise<ConversationRow[]> {
    const db = getDb();
    return db
      .select()
      .from(conversations)
      .where(eq(conversations.userId, userId))
      .orderBy(
        desc(conversations.updatedAt),
        desc(conversations.createdAt),
        desc(conversations.id),
      );
  },

  async findById(
    userId: string,
    id: string,
    executor: ConversationDbExecutor = getDb(),
  ): Promise<ConversationRow | null> {
    const rows = await executor
      .select()
      .from(conversations)
      .where(and(eq(conversations.id, id), eq(conversations.userId, userId)));
    return rows[0] ?? null;
  },

  async create(
    userId: string,
    title?: string | null,
    now: Date = new Date(),
  ): Promise<ConversationRow> {
    const db = getDb();
    const [created] = await db
      .insert(conversations)
      .values({
        userId,
        title: title ?? null,
        createdAt: now,
        updatedAt: now,
      })
      .returning();

    if (!created) {
      throw new Error('Failed to create conversation record');
    }
    return created;
  },

  async rename(
    userId: string,
    id: string,
    title: string,
    now: Date = new Date(),
  ): Promise<ConversationRow | null> {
    const db = getDb();
    const [updated] = await db
      .update(conversations)
      .set({
        title,
        updatedAt: now,
      })
      .where(and(eq(conversations.id, id), eq(conversations.userId, userId)))
      .returning();

    return updated ?? null;
  },

  async deleteById(userId: string, id: string): Promise<boolean> {
    const db = getDb();
    const deleted = await db
      .delete(conversations)
      .where(and(eq(conversations.id, id), eq(conversations.userId, userId)))
      .returning({ id: conversations.id });
    return deleted.length > 0;
  },

  async listMessages(userId: string, conversationId: string): Promise<MessageRow[]> {
    const db = getDb();
    const rows = await db
      .select({
        id: messages.id,
        conversationId: messages.conversationId,
        role: messages.role,
        parts: messages.parts,
        createdAt: messages.createdAt,
      })
      .from(messages)
      .innerJoin(conversations, eq(messages.conversationId, conversations.id))
      .where(and(eq(messages.conversationId, conversationId), eq(conversations.userId, userId)))
      .orderBy(asc(messages.createdAt), asc(messages.id));

    return rows;
  },

  async appendMessage(
    input: AppendConversationMessageInput,
  ): Promise<AppendConversationMessageResult | null> {
    const db = getDb();
    const timestamp = input.createdAt ?? new Date();

    return db.transaction(async (tx) => {
      const existing = await tx
        .select()
        .from(conversations)
        .where(
          and(eq(conversations.id, input.conversationId), eq(conversations.userId, input.userId)),
        )
        .for('update');

      const conv = existing[0];
      if (!conv) {
        return null;
      }

      const [insertedMessage] = await tx
        .insert(messages)
        .values({
          conversationId: conv.id,
          role: input.role,
          parts: input.parts,
          createdAt: timestamp,
        })
        .returning();

      if (!insertedMessage) {
        throw new Error('Failed to append conversation message');
      }

      const nextTitle =
        conv.title === null && input.autoTitleIfNull ? input.autoTitleIfNull : conv.title;

      const [updatedConversation] = await tx
        .update(conversations)
        .set({
          title: nextTitle,
          updatedAt: timestamp,
        })
        .where(and(eq(conversations.id, conv.id), eq(conversations.userId, input.userId)))
        .returning();

      return {
        conversation: updatedConversation ?? conv,
        message: insertedMessage,
      };
    });
  },
};
