import {
  and,
  asc,
  desc,
  eq,
  gt,
  gte,
  ilike,
  isNotNull,
  isNull,
  lte,
  or,
  sql,
  type SQL,
} from 'drizzle-orm';
import { getDb, type PlanoraDatabase } from '@/db/client';
import { tasks, type TaskRow } from '@/db/schema';
import type { CreateTaskInput, ListTasksQuery, UpdateTaskInput } from '@/validation/task.schema';

type DbExecutor = PlanoraDatabase | Parameters<Parameters<PlanoraDatabase['transaction']>[0]>[0];

function activeTaskCondition(userId: string): SQL {
  const cond = and(eq(tasks.userId, userId), isNull(tasks.deletedAt));
  if (!cond) {
    throw new Error('Failed to build active task predicate');
  }
  return cond;
}

function escapeLikePattern(value: string): string {
  return value.replaceAll('\\', '\\\\').replaceAll('%', '\\%').replaceAll('_', '\\_');
}

function buildOrderBy(sortBy: ListTasksQuery['sortBy'], sortOrder: ListTasksQuery['sortOrder']) {
  const direction = sortOrder === 'asc' ? asc : desc;

  if (sortBy === 'dueDate') {
    return sortOrder === 'asc'
      ? [sql`${tasks.dueDate} ASC NULLS LAST`, desc(tasks.createdAt)]
      : [sql`${tasks.dueDate} DESC NULLS LAST`, desc(tasks.createdAt)];
  }

  if (sortBy === 'priority') {
    const priorityRank = sql<number>`CASE ${tasks.priority}
      WHEN 'HIGH' THEN 3
      WHEN 'MEDIUM' THEN 2
      WHEN 'LOW' THEN 1
      ELSE 0
    END`;
    return [direction(priorityRank), desc(tasks.createdAt)];
  }

  return [direction(tasks.createdAt)];
}

async function purgeExpiredTrashWithExecutor(
  executor: DbExecutor,
  userId: string,
  cutoff: Date,
): Promise<number> {
  const purged = await executor
    .delete(tasks)
    .where(and(eq(tasks.userId, userId), isNotNull(tasks.deletedAt), lte(tasks.deletedAt, cutoff)))
    .returning({ id: tasks.id });

  return purged.length;
}

export const taskRepository = {
  async create(userId: string, input: CreateTaskInput): Promise<TaskRow> {
    const db = getDb();
    const normalizedDescription =
      input.description === undefined || input.description === '' ? null : input.description;

    const [created] = await db
      .insert(tasks)
      .values({
        userId,
        title: input.title,
        description: normalizedDescription,
        dueDate: input.dueDate ? new Date(input.dueDate) : null,
        priority: input.priority,
      })
      .returning();

    if (!created) {
      throw new Error('Task insert did not return a row');
    }
    return created;
  },

  async list(userId: string, query: ListTasksQuery): Promise<TaskRow[]> {
    const db = getDb();
    const conditions: SQL[] = [activeTaskCondition(userId)];

    if (query.status === 'pending') {
      conditions.push(eq(tasks.completed, false));
    } else if (query.status === 'completed') {
      conditions.push(eq(tasks.completed, true));
    }

    if (query.priority) {
      conditions.push(eq(tasks.priority, query.priority));
    }

    if (query.dueBefore) {
      conditions.push(lte(tasks.dueDate, new Date(query.dueBefore)));
    }

    if (query.dueAfter) {
      conditions.push(gte(tasks.dueDate, new Date(query.dueAfter)));
    }

    if (query.search && query.search.length > 0) {
      const pattern = `%${escapeLikePattern(query.search)}%`;
      const searchCond = or(ilike(tasks.title, pattern), ilike(tasks.description, pattern));
      if (searchCond) {
        conditions.push(searchCond);
      }
    }

    const baseQuery = db
      .select()
      .from(tasks)
      .where(and(...conditions))
      .orderBy(...buildOrderBy(query.sortBy, query.sortOrder));

    if (query.limit !== undefined) {
      return baseQuery.limit(query.limit);
    }

    return baseQuery;
  },

  async findById(userId: string, id: string): Promise<TaskRow | null> {
    const db = getDb();
    const [row] = await db
      .select()
      .from(tasks)
      .where(and(eq(tasks.id, id), activeTaskCondition(userId)))
      .limit(1);

    return row ?? null;
  },

  async update(userId: string, id: string, input: UpdateTaskInput): Promise<TaskRow | null> {
    const db = getDb();
    const updates: Partial<typeof tasks.$inferInsert> = {
      updatedAt: new Date(),
    };

    if (input.title !== undefined) {
      updates.title = input.title;
    }
    if (input.description !== undefined) {
      updates.description = input.description === '' ? null : input.description;
    }
    if (input.dueDate !== undefined) {
      updates.dueDate = input.dueDate === null ? null : new Date(input.dueDate);
    }
    if (input.priority !== undefined) {
      updates.priority = input.priority;
    }
    if (input.completed !== undefined) {
      updates.completed = input.completed;
    }

    const [updated] = await db
      .update(tasks)
      .set(updates)
      .where(and(eq(tasks.id, id), activeTaskCondition(userId)))
      .returning();

    return updated ?? null;
  },

  async softDelete(userId: string, id: string, now: Date = new Date()): Promise<TaskRow | null> {
    const db = getDb();
    const [deleted] = await db
      .update(tasks)
      .set({
        deletedAt: now,
        updatedAt: now,
      })
      .where(and(eq(tasks.id, id), activeTaskCondition(userId)))
      .returning();

    return deleted ?? null;
  },

  async complete(userId: string, id: string): Promise<TaskRow | null> {
    const db = getDb();
    const [updated] = await db
      .update(tasks)
      .set({
        completed: true,
        updatedAt: new Date(),
      })
      .where(and(eq(tasks.id, id), activeTaskCondition(userId)))
      .returning();

    return updated ?? null;
  },

  async purgeExpiredTrash(userId: string, cutoff: Date): Promise<number> {
    const db = getDb();
    return purgeExpiredTrashWithExecutor(db, userId, cutoff);
  },

  async listTrash(userId: string, cutoff: Date, limit?: number): Promise<TaskRow[]> {
    const db = getDb();
    return db.transaction(async (tx) => {
      await purgeExpiredTrashWithExecutor(tx, userId, cutoff);

      const baseQuery = tx
        .select()
        .from(tasks)
        .where(
          and(eq(tasks.userId, userId), isNotNull(tasks.deletedAt), gt(tasks.deletedAt, cutoff)),
        )
        .orderBy(desc(tasks.deletedAt), desc(tasks.createdAt));

      if (limit !== undefined) {
        return baseQuery.limit(limit);
      }

      return baseQuery;
    });
  },

  async restore(
    userId: string,
    id: string,
    cutoff: Date,
    now: Date = new Date(),
  ): Promise<TaskRow | null> {
    const db = getDb();
    return db.transaction(async (tx) => {
      const [restored] = await tx
        .update(tasks)
        .set({
          deletedAt: null,
          updatedAt: now,
        })
        .where(
          and(
            eq(tasks.id, id),
            eq(tasks.userId, userId),
            isNotNull(tasks.deletedAt),
            gt(tasks.deletedAt, cutoff),
          ),
        )
        .returning();

      await purgeExpiredTrashWithExecutor(tx, userId, cutoff);

      if (restored) {
        return restored;
      }

      // Idempotent restore when the task is already active for the same owner
      const [alreadyActive] = await tx
        .select()
        .from(tasks)
        .where(and(eq(tasks.id, id), activeTaskCondition(userId)))
        .limit(1);

      return alreadyActive ?? null;
    });
  },

  async hardDelete(userId: string, id: string, cutoff: Date): Promise<boolean> {
    const db = getDb();
    return db.transaction(async (tx) => {
      await purgeExpiredTrashWithExecutor(tx, userId, cutoff);

      const deleted = await tx
        .delete(tasks)
        .where(and(eq(tasks.id, id), eq(tasks.userId, userId), isNotNull(tasks.deletedAt)))
        .returning({ id: tasks.id });

      return deleted.length > 0;
    });
  },
};
