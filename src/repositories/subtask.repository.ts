import { and, asc, eq, isNull, sql } from 'drizzle-orm';
import { getDb, type PlanoraDatabase } from '@/db/client';
import { tasks, taskSubtasks, type SubtaskRow, type TaskRow } from '@/db/schema';
import { spawnNextOccurrenceTx } from '@/repositories/recurrence.repository';
import { hydrateSingleWithExecutor, type EnrichedTaskRow } from '@/repositories/task.repository';
import {
  MAX_SUBTASKS_PER_TASK,
  type CreateSubtaskInput,
  type UpdateSubtaskInput,
} from '@/validation/subtask.schema';

type DbExecutor = PlanoraDatabase | Parameters<Parameters<PlanoraDatabase['transaction']>[0]>[0];

export interface SubtaskListRepoResult {
  task: EnrichedTaskRow;
  subtasks: SubtaskRow[];
}

export type CreateSubtaskRepoResult =
  | { status: 'created'; subtask: SubtaskRow; task: EnrichedTaskRow }
  | { status: 'task_not_found' }
  | { status: 'limit_exceeded' };

export type UpdateSubtaskRepoResult =
  | { status: 'updated'; subtask: SubtaskRow; task: EnrichedTaskRow }
  | { status: 'task_not_found' }
  | { status: 'subtask_not_found' };

export type DeleteSubtaskRepoResult =
  | { status: 'deleted'; task: EnrichedTaskRow }
  | { status: 'task_not_found' }
  | { status: 'subtask_not_found' };

async function lockActiveParentTask(
  tx: DbExecutor,
  userId: string,
  taskId: string,
): Promise<TaskRow | null> {
  const [parent] = await tx
    .select()
    .from(tasks)
    .where(and(eq(tasks.id, taskId), eq(tasks.userId, userId), isNull(tasks.deletedAt)))
    .limit(1)
    .for('update');

  return parent ?? null;
}

async function touchParentTask(
  tx: DbExecutor,
  userId: string,
  parent: TaskRow,
  now: Date,
  shouldEvaluateAutoComplete: boolean,
): Promise<TaskRow> {
  let nextCompleted = parent.completed;

  if (shouldEvaluateAutoComplete && !parent.completed) {
    const [counts] = await tx
      .select({
        total: sql<number>`count(*)::int`,
        pending: sql<number>`count(*) filter (where not ${taskSubtasks.completed})::int`,
      })
      .from(taskSubtasks)
      .where(and(eq(taskSubtasks.taskId, parent.id), eq(taskSubtasks.userId, userId)));

    const total = counts?.total ?? 0;
    const pending = counts?.pending ?? 0;
    if (total > 0 && pending === 0) {
      nextCompleted = true;
    }
  }

  const [updatedParent] = await tx
    .update(tasks)
    .set({
      completed: nextCompleted,
      updatedAt: now,
    })
    .where(and(eq(tasks.id, parent.id), eq(tasks.userId, userId), isNull(tasks.deletedAt)))
    .returning();

  return updatedParent ?? parent;
}

export const subtaskRepository = {
  async list(userId: string, taskId: string): Promise<SubtaskListRepoResult | null> {
    const db = getDb();
    const [parent] = await db
      .select()
      .from(tasks)
      .where(and(eq(tasks.id, taskId), eq(tasks.userId, userId), isNull(tasks.deletedAt)))
      .limit(1);

    if (!parent) {
      return null;
    }

    const hydratedParent = await hydrateSingleWithExecutor(db, userId, parent);
    if (!hydratedParent) {
      return null;
    }

    const subtasks = await db
      .select()
      .from(taskSubtasks)
      .where(and(eq(taskSubtasks.taskId, taskId), eq(taskSubtasks.userId, userId)))
      .orderBy(asc(taskSubtasks.position), asc(taskSubtasks.createdAt), asc(taskSubtasks.id));

    return { task: hydratedParent, subtasks };
  },

  async create(
    userId: string,
    taskId: string,
    input: CreateSubtaskInput,
  ): Promise<CreateSubtaskRepoResult> {
    const db = getDb();

    return db.transaction(async (tx) => {
      const parent = await lockActiveParentTask(tx, userId, taskId);
      if (!parent) {
        return { status: 'task_not_found' };
      }

      const [stats] = await tx
        .select({
          total: sql<number>`count(*)::int`,
          maxPosition: sql<number>`coalesce(max(${taskSubtasks.position}), -1)::int`,
        })
        .from(taskSubtasks)
        .where(and(eq(taskSubtasks.taskId, taskId), eq(taskSubtasks.userId, userId)));

      const total = stats?.total ?? 0;
      if (total >= MAX_SUBTASKS_PER_TASK) {
        return { status: 'limit_exceeded' };
      }

      const now = new Date();
      const nextPosition = (stats?.maxPosition ?? -1) + 1;

      const [created] = await tx
        .insert(taskSubtasks)
        .values({
          taskId,
          userId,
          title: input.title,
          completed: false,
          position: nextPosition,
          createdAt: now,
          updatedAt: now,
        })
        .returning();

      if (!created) {
        throw new Error('Subtask insert did not return a row');
      }

      const touchedParent = await touchParentTask(tx, userId, parent, now, false);
      const hydratedParent = await hydrateSingleWithExecutor(tx, userId, touchedParent);
      if (!hydratedParent) {
        return { status: 'task_not_found' };
      }

      return { status: 'created', subtask: created, task: hydratedParent };
    });
  },

  async update(
    userId: string,
    taskId: string,
    subtaskId: string,
    input: UpdateSubtaskInput,
  ): Promise<UpdateSubtaskRepoResult> {
    const db = getDb();

    return db.transaction(async (tx) => {
      const parent = await lockActiveParentTask(tx, userId, taskId);
      if (!parent) {
        return { status: 'task_not_found' };
      }

      const [existing] = await tx
        .select()
        .from(taskSubtasks)
        .where(
          and(
            eq(taskSubtasks.id, subtaskId),
            eq(taskSubtasks.taskId, taskId),
            eq(taskSubtasks.userId, userId),
          ),
        )
        .limit(1);

      if (!existing) {
        return { status: 'subtask_not_found' };
      }

      const now = new Date();
      const updates: Partial<typeof taskSubtasks.$inferInsert> = {
        updatedAt: now,
      };
      if (input.title !== undefined) {
        updates.title = input.title;
      }
      if (input.completed !== undefined) {
        updates.completed = input.completed;
      }

      const [updated] = await tx
        .update(taskSubtasks)
        .set(updates)
        .where(
          and(
            eq(taskSubtasks.id, subtaskId),
            eq(taskSubtasks.taskId, taskId),
            eq(taskSubtasks.userId, userId),
          ),
        )
        .returning();

      if (!updated) {
        return { status: 'subtask_not_found' };
      }

      const shouldAutoComplete = input.completed === true;
      const finalParent = await touchParentTask(tx, userId, parent, now, shouldAutoComplete);
      if (!parent.completed && finalParent.completed) {
        await spawnNextOccurrenceTx(tx, userId, finalParent, now);
      }
      const hydratedParent = await hydrateSingleWithExecutor(tx, userId, finalParent);
      if (!hydratedParent) {
        return { status: 'task_not_found' };
      }

      return { status: 'updated', subtask: updated, task: hydratedParent };
    });
  },

  async delete(
    userId: string,
    taskId: string,
    subtaskId: string,
  ): Promise<DeleteSubtaskRepoResult> {
    const db = getDb();

    return db.transaction(async (tx) => {
      const parent = await lockActiveParentTask(tx, userId, taskId);
      if (!parent) {
        return { status: 'task_not_found' };
      }

      const [deleted] = await tx
        .delete(taskSubtasks)
        .where(
          and(
            eq(taskSubtasks.id, subtaskId),
            eq(taskSubtasks.taskId, taskId),
            eq(taskSubtasks.userId, userId),
          ),
        )
        .returning();

      if (!deleted) {
        return { status: 'subtask_not_found' };
      }

      const now = new Date();
      const shouldAutoComplete = !deleted.completed;
      const finalParent = await touchParentTask(tx, userId, parent, now, shouldAutoComplete);
      const hydratedParent = await hydrateSingleWithExecutor(tx, userId, finalParent);
      if (!hydratedParent) {
        return { status: 'task_not_found' };
      }

      return { status: 'deleted', task: hydratedParent };
    });
  },
};
