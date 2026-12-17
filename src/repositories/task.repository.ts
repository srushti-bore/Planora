import {
  and,
  asc,
  desc,
  eq,
  exists,
  gt,
  gte,
  ilike,
  inArray,
  isNotNull,
  isNull,
  lt,
  lte,
  or,
  sql,
  type SQL,
} from 'drizzle-orm';
import { getDb, type PlanoraDatabase } from '@/db/client';
import {
  projects,
  tags,
  tasks,
  taskSubtasks,
  taskTags,
  type ProjectRow,
  type TagRow,
  type TaskRow,
} from '@/db/schema';
import { MAX_TAGS_PER_TASK } from '@/validation/organization.schema';
import type { SubtaskSummaryDto } from '@/validation/subtask.schema';
import type {
  CreateTaskInput,
  ListTasksQuery,
  UpcomingTasksQuery,
  UpdateTaskInput,
} from '@/validation/task.schema';

type DbExecutor = PlanoraDatabase | Parameters<Parameters<PlanoraDatabase['transaction']>[0]>[0];

export interface EnrichedTaskRow {
  task: TaskRow;
  project: ProjectRow | null;
  tags: TagRow[];
  subtaskSummary: SubtaskSummaryDto;
}

export type CreateTaskRepoResult =
  | { status: 'created'; data: EnrichedTaskRow }
  | { status: 'project_not_found' }
  | { status: 'tag_not_found' };

export type UpdateTaskRepoResult =
  | { status: 'updated'; data: EnrichedTaskRow }
  | { status: 'not_found' }
  | { status: 'project_not_found' }
  | { status: 'tag_not_found' };

export type AddTaskTagsRepoResult =
  | { status: 'updated'; data: EnrichedTaskRow }
  | { status: 'task_not_found' }
  | { status: 'tag_not_found' }
  | { status: 'tag_limit_exceeded' };

export type RemoveTaskTagRepoResult =
  | { status: 'updated'; data: EnrichedTaskRow }
  | { status: 'task_not_found' }
  | { status: 'tag_not_found' };

export type BulkCompleteRepoResult =
  { status: 'ok'; rows: EnrichedTaskRow[]; updatedCount: number } | { status: 'not_found' };

export type BulkTrashRepoResult = { status: 'ok'; trashedIds: string[] } | { status: 'not_found' };

export type BulkRestoreRepoResult =
  { status: 'ok'; rows: EnrichedTaskRow[] } | { status: 'not_found' };

function prepareBulkIds(taskIds: string[]): { uniqueIds: string[]; sortedIds: string[] } {
  const uniqueIds = Array.from(new Set(taskIds));
  const sortedIds = [...uniqueIds].sort();
  return { uniqueIds, sortedIds };
}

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

function priorityRankSql() {
  return sql<number>`CASE ${tasks.priority}
    WHEN 'HIGH' THEN 3
    WHEN 'MEDIUM' THEN 2
    WHEN 'LOW' THEN 1
    ELSE 0
  END`;
}

function buildOrderBy(sortBy: ListTasksQuery['sortBy'], sortOrder: ListTasksQuery['sortOrder']) {
  const direction = sortOrder === 'asc' ? asc : desc;

  if (sortBy === 'dueDate') {
    return sortOrder === 'asc'
      ? [sql`${tasks.dueDate} ASC NULLS LAST`, desc(tasks.createdAt)]
      : [sql`${tasks.dueDate} DESC NULLS LAST`, desc(tasks.createdAt)];
  }

  if (sortBy === 'priority') {
    return [direction(priorityRankSql()), desc(tasks.createdAt)];
  }

  return [direction(tasks.createdAt)];
}

function applyProjectAndTagFilters(
  db: PlanoraDatabase,
  userId: string,
  conditions: SQL[],
  projectId?: string,
  tagId?: string,
): void {
  if (projectId === 'unassigned') {
    conditions.push(isNull(tasks.projectId));
  } else if (projectId) {
    conditions.push(eq(tasks.projectId, projectId));
  }

  if (tagId) {
    const taggedSubquery = db
      .select({ match: sql`1` })
      .from(taskTags)
      .innerJoin(tags, eq(tags.id, taskTags.tagId))
      .where(
        and(eq(taskTags.taskId, tasks.id), eq(taskTags.tagId, tagId), eq(tags.userId, userId)),
      );
    conditions.push(exists(taggedSubquery));
  }
}

async function validateOwnedProject(
  executor: DbExecutor,
  userId: string,
  projectId: string,
): Promise<boolean> {
  const [found] = await executor
    .select({ id: projects.id })
    .from(projects)
    .where(and(eq(projects.id, projectId), eq(projects.userId, userId)))
    .limit(1);

  return found !== undefined;
}

async function validateOwnedTags(
  executor: DbExecutor,
  userId: string,
  tagIds: string[],
): Promise<boolean> {
  if (tagIds.length === 0) {
    return true;
  }
  const uniqueIds = Array.from(new Set(tagIds));
  const found = await executor
    .select({ id: tags.id })
    .from(tags)
    .where(and(eq(tags.userId, userId), inArray(tags.id, uniqueIds)));

  return found.length === uniqueIds.length;
}

export async function hydrateTasksWithExecutor(
  executor: DbExecutor,
  userId: string,
  taskRows: TaskRow[],
): Promise<EnrichedTaskRow[]> {
  if (taskRows.length === 0) {
    return [];
  }

  const projectIds = Array.from(
    new Set(taskRows.map((row) => row.projectId).filter((id): id is string => id !== null)),
  );
  const taskIds = taskRows.map((row) => row.id);

  const projectMap = new Map<string, ProjectRow>();
  if (projectIds.length > 0) {
    const projectRows = await executor
      .select()
      .from(projects)
      .where(and(eq(projects.userId, userId), inArray(projects.id, projectIds)));

    for (const row of projectRows) {
      projectMap.set(row.id, row);
    }
  }

  const tagMap = new Map<string, TagRow[]>();
  const joinedTagRows = await executor
    .select({
      taskId: taskTags.taskId,
      tag: tags,
    })
    .from(taskTags)
    .innerJoin(tags, eq(tags.id, taskTags.tagId))
    .where(and(inArray(taskTags.taskId, taskIds), eq(tags.userId, userId)))
    .orderBy(asc(tags.name));

  for (const row of joinedTagRows) {
    const existing = tagMap.get(row.taskId);
    if (existing) {
      existing.push(row.tag);
    } else {
      tagMap.set(row.taskId, [row.tag]);
    }
  }

  const summaryMap = new Map<string, SubtaskSummaryDto>();
  const summaryRows = await executor
    .select({
      taskId: taskSubtasks.taskId,
      total: sql<number>`count(*)::int`,
      completed: sql<number>`count(*) filter (where ${taskSubtasks.completed})::int`,
    })
    .from(taskSubtasks)
    .where(and(inArray(taskSubtasks.taskId, taskIds), eq(taskSubtasks.userId, userId)))
    .groupBy(taskSubtasks.taskId);

  for (const row of summaryRows) {
    summaryMap.set(row.taskId, {
      total: row.total,
      completed: row.completed,
    });
  }

  return taskRows.map((task) => ({
    task,
    project: task.projectId ? (projectMap.get(task.projectId) ?? null) : null,
    tags: tagMap.get(task.id) ?? [],
    subtaskSummary: summaryMap.get(task.id) ?? { total: 0, completed: 0 },
  }));
}

export async function hydrateSingleWithExecutor(
  executor: DbExecutor,
  userId: string,
  row: TaskRow | undefined,
): Promise<EnrichedTaskRow | null> {
  if (!row) {
    return null;
  }
  const [hydrated] = await hydrateTasksWithExecutor(executor, userId, [row]);
  return hydrated ?? null;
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
  async create(userId: string, input: CreateTaskInput): Promise<CreateTaskRepoResult> {
    const db = getDb();
    const normalizedDescription =
      input.description === undefined || input.description === '' ? null : input.description;
    const uniqueTagIds = Array.from(new Set(input.tagIds ?? []));

    return db.transaction(async (tx) => {
      if (input.projectId) {
        const ownedProject = await validateOwnedProject(tx, userId, input.projectId);
        if (!ownedProject) {
          return { status: 'project_not_found' };
        }
      }

      if (uniqueTagIds.length > 0) {
        const ownedTags = await validateOwnedTags(tx, userId, uniqueTagIds);
        if (!ownedTags) {
          return { status: 'tag_not_found' };
        }
      }

      const [created] = await tx
        .insert(tasks)
        .values({
          userId,
          title: input.title,
          description: normalizedDescription,
          dueDate: input.dueDate ? new Date(input.dueDate) : null,
          priority: input.priority,
          projectId: input.projectId ?? null,
        })
        .returning();

      if (!created) {
        throw new Error('Task insert did not return a row');
      }

      if (uniqueTagIds.length > 0) {
        await tx
          .insert(taskTags)
          .values(uniqueTagIds.map((tagId) => ({ taskId: created.id, tagId })));
      }

      const data = await hydrateSingleWithExecutor(tx, userId, created);
      if (!data) {
        throw new Error('Failed to hydrate created task');
      }

      return { status: 'created', data };
    });
  },

  async list(userId: string, query: ListTasksQuery): Promise<EnrichedTaskRow[]> {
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

    applyProjectAndTagFilters(db, userId, conditions, query.projectId, query.tagId);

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

    const rows = query.limit !== undefined ? await baseQuery.limit(query.limit) : await baseQuery;
    return hydrateTasksWithExecutor(db, userId, rows);
  },

  async findTodayBuckets(
    userId: string,
    startOfToday: Date,
    startOfTomorrow: Date,
  ): Promise<{
    overdue: EnrichedTaskRow[];
    today: EnrichedTaskRow[];
    undated: EnrichedTaskRow[];
  }> {
    const db = getDb();
    const active = activeTaskCondition(userId);
    const rank = priorityRankSql();

    const [overdueRows, todayRows, undatedRows] = await Promise.all([
      db
        .select()
        .from(tasks)
        .where(
          and(
            active,
            eq(tasks.completed, false),
            isNotNull(tasks.dueDate),
            lt(tasks.dueDate, startOfToday),
          ),
        )
        .orderBy(asc(tasks.dueDate), desc(rank), desc(tasks.createdAt)),
      db
        .select()
        .from(tasks)
        .where(
          and(
            active,
            isNotNull(tasks.dueDate),
            gte(tasks.dueDate, startOfToday),
            lt(tasks.dueDate, startOfTomorrow),
          ),
        )
        .orderBy(asc(tasks.completed), asc(tasks.dueDate), desc(rank), desc(tasks.createdAt)),
      db
        .select()
        .from(tasks)
        .where(and(active, eq(tasks.completed, false), isNull(tasks.dueDate)))
        .orderBy(desc(rank), desc(tasks.createdAt)),
    ]);

    const combined = [...overdueRows, ...todayRows, ...undatedRows];
    const hydrated = await hydrateTasksWithExecutor(db, userId, combined);
    const byId = new Map<string, EnrichedTaskRow>(hydrated.map((item) => [item.task.id, item]));
    const pick = (row: TaskRow) => byId.get(row.id);

    return {
      overdue: overdueRows.map(pick).filter((item): item is EnrichedTaskRow => item !== undefined),
      today: todayRows.map(pick).filter((item): item is EnrichedTaskRow => item !== undefined),
      undated: undatedRows.map(pick).filter((item): item is EnrichedTaskRow => item !== undefined),
    };
  },

  async findUpcomingWindow(
    userId: string,
    start: Date,
    endExclusive: Date,
    query: UpcomingTasksQuery,
  ): Promise<EnrichedTaskRow[]> {
    const db = getDb();
    const conditions: SQL[] = [
      activeTaskCondition(userId),
      isNotNull(tasks.dueDate),
      gte(tasks.dueDate, start),
      lt(tasks.dueDate, endExclusive),
    ];

    if (!query.includeCompleted) {
      conditions.push(eq(tasks.completed, false));
    }

    applyProjectAndTagFilters(db, userId, conditions, query.projectId, query.tagId);

    const rows = await db
      .select()
      .from(tasks)
      .where(and(...conditions))
      .orderBy(
        asc(tasks.completed),
        asc(tasks.dueDate),
        desc(priorityRankSql()),
        desc(tasks.createdAt),
      );

    return hydrateTasksWithExecutor(db, userId, rows);
  },

  async findById(userId: string, id: string): Promise<EnrichedTaskRow | null> {
    const db = getDb();
    const [row] = await db
      .select()
      .from(tasks)
      .where(and(eq(tasks.id, id), activeTaskCondition(userId)))
      .limit(1);

    return hydrateSingleWithExecutor(db, userId, row);
  },

  async update(userId: string, id: string, input: UpdateTaskInput): Promise<UpdateTaskRepoResult> {
    const db = getDb();

    return db.transaction(async (tx) => {
      const [existing] = await tx
        .select()
        .from(tasks)
        .where(and(eq(tasks.id, id), activeTaskCondition(userId)))
        .limit(1);

      if (!existing) {
        return { status: 'not_found' };
      }

      if (input.projectId !== undefined && input.projectId !== null) {
        const ownedProject = await validateOwnedProject(tx, userId, input.projectId);
        if (!ownedProject) {
          return { status: 'project_not_found' };
        }
      }

      const uniqueTagIds = input.tagIds !== undefined ? Array.from(new Set(input.tagIds)) : null;
      if (uniqueTagIds !== null && uniqueTagIds.length > 0) {
        const ownedTags = await validateOwnedTags(tx, userId, uniqueTagIds);
        if (!ownedTags) {
          return { status: 'tag_not_found' };
        }
      }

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
      if (input.projectId !== undefined) {
        updates.projectId = input.projectId;
      }

      const [updated] = await tx
        .update(tasks)
        .set(updates)
        .where(and(eq(tasks.id, id), activeTaskCondition(userId)))
        .returning();

      if (!updated) {
        return { status: 'not_found' };
      }

      if (uniqueTagIds !== null) {
        await tx.delete(taskTags).where(eq(taskTags.taskId, id));
        if (uniqueTagIds.length > 0) {
          await tx.insert(taskTags).values(uniqueTagIds.map((tagId) => ({ taskId: id, tagId })));
        }
      }

      const data = await hydrateSingleWithExecutor(tx, userId, updated);
      if (!data) {
        return { status: 'not_found' };
      }

      return { status: 'updated', data };
    });
  },

  async addTags(userId: string, id: string, tagIds: string[]): Promise<AddTaskTagsRepoResult> {
    const db = getDb();
    const uniqueIds = Array.from(new Set(tagIds));

    return db.transaction(async (tx) => {
      const [existingTask] = await tx
        .select()
        .from(tasks)
        .where(and(eq(tasks.id, id), activeTaskCondition(userId)))
        .limit(1);

      if (!existingTask) {
        return { status: 'task_not_found' };
      }

      const ownedTags = await validateOwnedTags(tx, userId, uniqueIds);
      if (!ownedTags) {
        return { status: 'tag_not_found' };
      }

      const existingLinks = await tx
        .select({ tagId: taskTags.tagId })
        .from(taskTags)
        .where(eq(taskTags.taskId, id));

      const existingSet = new Set(existingLinks.map((row) => row.tagId));
      const newIds = uniqueIds.filter((tagId) => !existingSet.has(tagId));

      if (existingSet.size + newIds.length > MAX_TAGS_PER_TASK) {
        return { status: 'tag_limit_exceeded' };
      }

      if (newIds.length > 0) {
        await tx
          .insert(taskTags)
          .values(newIds.map((tagId) => ({ taskId: id, tagId })))
          .onConflictDoNothing();

        const [touched] = await tx
          .update(tasks)
          .set({ updatedAt: new Date() })
          .where(and(eq(tasks.id, id), activeTaskCondition(userId)))
          .returning();

        const data = await hydrateSingleWithExecutor(tx, userId, touched ?? existingTask);
        if (!data) {
          return { status: 'task_not_found' };
        }
        return { status: 'updated', data };
      }

      const data = await hydrateSingleWithExecutor(tx, userId, existingTask);
      if (!data) {
        return { status: 'task_not_found' };
      }
      return { status: 'updated', data };
    });
  },

  async removeTag(userId: string, id: string, tagId: string): Promise<RemoveTaskTagRepoResult> {
    const db = getDb();

    return db.transaction(async (tx) => {
      const [existingTask] = await tx
        .select()
        .from(tasks)
        .where(and(eq(tasks.id, id), activeTaskCondition(userId)))
        .limit(1);

      if (!existingTask) {
        return { status: 'task_not_found' };
      }

      const ownedTag = await validateOwnedTags(tx, userId, [tagId]);
      if (!ownedTag) {
        return { status: 'tag_not_found' };
      }

      const removed = await tx
        .delete(taskTags)
        .where(and(eq(taskTags.taskId, id), eq(taskTags.tagId, tagId)))
        .returning({ tagId: taskTags.tagId });

      if (removed.length > 0) {
        const [touched] = await tx
          .update(tasks)
          .set({ updatedAt: new Date() })
          .where(and(eq(tasks.id, id), activeTaskCondition(userId)))
          .returning();

        const data = await hydrateSingleWithExecutor(tx, userId, touched ?? existingTask);
        if (!data) {
          return { status: 'task_not_found' };
        }
        return { status: 'updated', data };
      }

      const data = await hydrateSingleWithExecutor(tx, userId, existingTask);
      if (!data) {
        return { status: 'task_not_found' };
      }
      return { status: 'updated', data };
    });
  },

  async softDelete(
    userId: string,
    id: string,
    now: Date = new Date(),
  ): Promise<EnrichedTaskRow | null> {
    const db = getDb();
    const [deleted] = await db
      .update(tasks)
      .set({
        deletedAt: now,
        updatedAt: now,
      })
      .where(and(eq(tasks.id, id), activeTaskCondition(userId)))
      .returning();

    return hydrateSingleWithExecutor(db, userId, deleted);
  },

  async complete(userId: string, id: string): Promise<EnrichedTaskRow | null> {
    const db = getDb();
    const [updated] = await db
      .update(tasks)
      .set({
        completed: true,
        updatedAt: new Date(),
      })
      .where(and(eq(tasks.id, id), activeTaskCondition(userId)))
      .returning();

    return hydrateSingleWithExecutor(db, userId, updated);
  },

  async purgeExpiredTrash(userId: string, cutoff: Date): Promise<number> {
    const db = getDb();
    return purgeExpiredTrashWithExecutor(db, userId, cutoff);
  },

  async listTrash(userId: string, cutoff: Date, limit?: number): Promise<EnrichedTaskRow[]> {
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

      const rows = limit !== undefined ? await baseQuery.limit(limit) : await baseQuery;
      return hydrateTasksWithExecutor(tx, userId, rows);
    });
  },

  async restore(
    userId: string,
    id: string,
    cutoff: Date,
    now: Date = new Date(),
  ): Promise<EnrichedTaskRow | null> {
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
        return hydrateSingleWithExecutor(tx, userId, restored);
      }

      // Idempotent restore when the task is already active for the same owner
      const [alreadyActive] = await tx
        .select()
        .from(tasks)
        .where(and(eq(tasks.id, id), activeTaskCondition(userId)))
        .limit(1);

      return hydrateSingleWithExecutor(tx, userId, alreadyActive);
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

  async completeMany(
    userId: string,
    taskIds: string[],
    now: Date = new Date(),
  ): Promise<BulkCompleteRepoResult> {
    const { uniqueIds, sortedIds } = prepareBulkIds(taskIds);
    if (sortedIds.length === 0) {
      return { status: 'not_found' };
    }

    const db = getDb();
    return db.transaction(async (tx) => {
      // Lock rows in lexicographical ID order to prevent deadlocks across overlapping batches.
      const lockedRows = await tx
        .select()
        .from(tasks)
        .where(and(activeTaskCondition(userId), inArray(tasks.id, sortedIds)))
        .orderBy(asc(tasks.id))
        .for('update');

      if (lockedRows.length !== sortedIds.length) {
        return { status: 'not_found' };
      }

      const rowById = new Map<string, TaskRow>(lockedRows.map((row) => [row.id, row]));
      const pendingIds = lockedRows.filter((row) => !row.completed).map((row) => row.id);

      if (pendingIds.length > 0) {
        const updatedRows = await tx
          .update(tasks)
          .set({
            completed: true,
            updatedAt: now,
          })
          .where(and(activeTaskCondition(userId), inArray(tasks.id, pendingIds)))
          .returning();

        for (const row of updatedRows) {
          rowById.set(row.id, row);
        }
      }

      const orderedRows = uniqueIds
        .map((id) => rowById.get(id))
        .filter((row): row is TaskRow => row !== undefined);
      const hydrated = await hydrateTasksWithExecutor(tx, userId, orderedRows);

      return {
        status: 'ok',
        rows: hydrated,
        updatedCount: pendingIds.length,
      };
    });
  },

  async softDeleteMany(
    userId: string,
    taskIds: string[],
    now: Date = new Date(),
  ): Promise<BulkTrashRepoResult> {
    const { uniqueIds, sortedIds } = prepareBulkIds(taskIds);
    if (sortedIds.length === 0) {
      return { status: 'not_found' };
    }

    const db = getDb();
    return db.transaction(async (tx) => {
      const lockedRows = await tx
        .select({ id: tasks.id })
        .from(tasks)
        .where(and(activeTaskCondition(userId), inArray(tasks.id, sortedIds)))
        .orderBy(asc(tasks.id))
        .for('update');

      if (lockedRows.length !== sortedIds.length) {
        return { status: 'not_found' };
      }

      const updated = await tx
        .update(tasks)
        .set({
          deletedAt: now,
          updatedAt: now,
        })
        .where(and(activeTaskCondition(userId), inArray(tasks.id, sortedIds)))
        .returning({ id: tasks.id });

      if (updated.length !== sortedIds.length) {
        throw new Error('Concurrent modification detected during bulk soft-delete');
      }

      const updatedSet = new Set(updated.map((row) => row.id));
      return {
        status: 'ok',
        trashedIds: uniqueIds.filter((id) => updatedSet.has(id)),
      };
    });
  },

  async restoreMany(
    userId: string,
    taskIds: string[],
    cutoff: Date,
    now: Date = new Date(),
  ): Promise<BulkRestoreRepoResult> {
    const { uniqueIds, sortedIds } = prepareBulkIds(taskIds);
    if (sortedIds.length === 0) {
      return { status: 'not_found' };
    }

    const db = getDb();
    return db.transaction(async (tx) => {
      const lockedRows = await tx
        .select()
        .from(tasks)
        .where(and(eq(tasks.userId, userId), inArray(tasks.id, sortedIds)))
        .orderBy(asc(tasks.id))
        .for('update');

      const allEligible =
        lockedRows.length === sortedIds.length &&
        lockedRows.every((row) => row.deletedAt === null || row.deletedAt > cutoff);

      if (!allEligible) {
        return { status: 'not_found' };
      }

      const rowById = new Map<string, TaskRow>(lockedRows.map((row) => [row.id, row]));
      const trashedIds = lockedRows.filter((row) => row.deletedAt !== null).map((row) => row.id);

      if (trashedIds.length > 0) {
        const restoredRows = await tx
          .update(tasks)
          .set({
            deletedAt: null,
            updatedAt: now,
          })
          .where(
            and(
              eq(tasks.userId, userId),
              inArray(tasks.id, trashedIds),
              isNotNull(tasks.deletedAt),
              gt(tasks.deletedAt, cutoff),
            ),
          )
          .returning();

        for (const row of restoredRows) {
          rowById.set(row.id, row);
        }
      }

      await purgeExpiredTrashWithExecutor(tx, userId, cutoff);

      const orderedRows = uniqueIds
        .map((id) => rowById.get(id))
        .filter((row): row is TaskRow => row !== undefined);
      const hydrated = await hydrateTasksWithExecutor(tx, userId, orderedRows);

      return {
        status: 'ok',
        rows: hydrated,
      };
    });
  },
};
