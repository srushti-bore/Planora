import { and, asc, eq, isNull, ne, sql } from 'drizzle-orm';
import { getDb } from '@/db/client';
import { tags, tasks, taskTags, type TagRow } from '@/db/schema';
import type { CreateTagInput, UpdateTagInput } from '@/validation/tag.schema';

export interface TagWithCountRow {
  tag: TagRow;
  taskCount: number;
}

export const tagRepository = {
  async create(userId: string, input: CreateTagInput): Promise<TagWithCountRow> {
    const db = getDb();
    const [created] = await db
      .insert(tags)
      .values({
        userId,
        name: input.name,
        colorKey: input.colorKey,
      })
      .returning();

    if (!created) {
      throw new Error('Tag insert did not return a row');
    }

    return { tag: created, taskCount: 0 };
  },

  async findByNameCaseInsensitive(
    userId: string,
    name: string,
    excludeId?: string,
  ): Promise<TagRow | null> {
    const db = getDb();
    const conditions = [eq(tags.userId, userId), sql`lower(${tags.name}) = lower(${name})`];
    if (excludeId) {
      conditions.push(ne(tags.id, excludeId));
    }

    const [row] = await db
      .select()
      .from(tags)
      .where(and(...conditions))
      .limit(1);

    return row ?? null;
  },

  async list(userId: string): Promise<TagWithCountRow[]> {
    const db = getDb();
    const rows = await db
      .select({
        tag: tags,
        taskCount: sql<number>`count(${tasks.id})::int`,
      })
      .from(tags)
      .leftJoin(taskTags, eq(taskTags.tagId, tags.id))
      .leftJoin(
        tasks,
        and(eq(tasks.id, taskTags.taskId), eq(tasks.userId, tags.userId), isNull(tasks.deletedAt)),
      )
      .where(eq(tags.userId, userId))
      .groupBy(tags.id)
      .orderBy(asc(tags.name));

    return rows;
  },

  async findById(userId: string, id: string): Promise<TagWithCountRow | null> {
    const db = getDb();
    const [row] = await db
      .select({
        tag: tags,
        taskCount: sql<number>`count(${tasks.id})::int`,
      })
      .from(tags)
      .leftJoin(taskTags, eq(taskTags.tagId, tags.id))
      .leftJoin(
        tasks,
        and(eq(tasks.id, taskTags.taskId), eq(tasks.userId, tags.userId), isNull(tasks.deletedAt)),
      )
      .where(and(eq(tags.id, id), eq(tags.userId, userId)))
      .groupBy(tags.id)
      .limit(1);

    return row ?? null;
  },

  async update(userId: string, id: string, input: UpdateTagInput): Promise<TagWithCountRow | null> {
    const db = getDb();
    const updates: Partial<typeof tags.$inferInsert> = {};

    if (input.name !== undefined) {
      updates.name = input.name;
    }
    if (input.colorKey !== undefined) {
      updates.colorKey = input.colorKey;
    }

    const [updated] = await db
      .update(tags)
      .set(updates)
      .where(and(eq(tags.id, id), eq(tags.userId, userId)))
      .returning();

    if (!updated) {
      return null;
    }

    return this.findById(userId, updated.id);
  },

  async delete(userId: string, id: string): Promise<boolean> {
    const db = getDb();
    const deleted = await db
      .delete(tags)
      .where(and(eq(tags.id, id), eq(tags.userId, userId)))
      .returning({ id: tags.id });

    return deleted.length > 0;
  },
};
