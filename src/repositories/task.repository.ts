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
  ne,
  or,
  sql,
  type SQL,
} from 'drizzle-orm';
import { getDb, type PlanoraDatabase } from '@/db/client';
import {
  projects,
  recurrenceRules,
  tags,
  tasks,
  taskSubtasks,
  taskTags,
  type ProjectRow,
  type RecurrenceRuleRow,
  type TagRow,
  type TaskRow,
} from '@/db/schema';
import { extractTimeOfDayInZone } from '@/lib/recurrence';
import {
  createRecurrenceRuleTx,
  lockOwnedRecurrenceRulesTx,
  normalizeScheduleForInsert,
  spawnNextOccurrenceTx,
} from '@/repositories/recurrence.repository';
import { MAX_TAGS_PER_TASK } from '@/validation/organization.schema';
import {
  MAX_RECURRENCE_INTERVAL_DAYS,
  MAX_RECURRENCE_INTERVAL_MONTHS,
  MAX_RECURRENCE_INTERVAL_WEEKS,
  type RecurrenceScope,
} from '@/validation/recurrence.schema';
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
  recurrenceRule: RecurrenceRuleRow | null;
}

export type CreateTaskRepoResult =
  | { status: 'created'; data: EnrichedTaskRow }
  | { status: 'project_not_found' }
  | { status: 'tag_not_found' }
  | { status: 'recurrence_requires_due_date' };

export type UpdateTaskRepoResult =
  | { status: 'updated'; data: EnrichedTaskRow }
  | { status: 'not_found' }
  | { status: 'project_not_found' }
  | { status: 'tag_not_found' }
  | { status: 'recurrence_requires_due_date' }
  | { status: 'series_edit_not_allowed'; message: string };

export type CompleteTaskRepoResult = {
  task: EnrichedTaskRow;
  nextOccurrence: EnrichedTaskRow | null;
};

export type SkipOccurrenceRepoResult =
  | { status: 'ok'; skippedTask: EnrichedTaskRow; nextTask: EnrichedTaskRow | null }
  | { status: 'not_found' }
  | { status: 'conflict'; message: string };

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
  | {
      status: 'ok';
      rows: EnrichedTaskRow[];
      nextOccurrences: EnrichedTaskRow[];
      updatedCount: number;
    }
  | { status: 'not_found' };

export type BulkTrashRepoResult =
  | {
      status: 'ok';
      trashedIds: string[];
      recurrenceScope: RecurrenceScope;
      stoppedRuleIds: string[];
      spawnedOccurrenceIds: string[];
    }
  | { status: 'not_found' };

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

function notSkippedCondition(): SQL {
  const cond = or(isNull(tasks.occurrenceStatus), ne(tasks.occurrenceStatus, 'SKIPPED'));
  if (!cond) {
    throw new Error('Failed to build non-skipped predicate');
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

  const ruleIds = Array.from(
    new Set(taskRows.map((row) => row.recurrenceRuleId).filter((id): id is string => id !== null)),
  );
  const ruleMap = new Map<string, RecurrenceRuleRow>();
  if (ruleIds.length > 0) {
    const ruleRows = await executor
      .select()
      .from(recurrenceRules)
      .where(and(eq(recurrenceRules.userId, userId), inArray(recurrenceRules.id, ruleIds)));

    for (const rule of ruleRows) {
      ruleMap.set(rule.id, rule);
    }
  }

  return taskRows.map((task) => ({
    task,
    project: task.projectId ? (projectMap.get(task.projectId) ?? null) : null,
    tags: tagMap.get(task.id) ?? [],
    subtaskSummary: summaryMap.get(task.id) ?? { total: 0, completed: 0 },
    recurrenceRule: task.recurrenceRuleId ? (ruleMap.get(task.recurrenceRuleId) ?? null) : null,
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

async function deactivateOrphanActiveRulesTx(
  executor: DbExecutor,
  userId: string,
  candidateRuleIds: string[],
  now: Date = new Date(),
): Promise<void> {
  const uniqueRuleIds = Array.from(new Set(candidateRuleIds));
  if (uniqueRuleIds.length === 0) {
    return;
  }

  const activeTasks = await executor
    .select({ recurrenceRuleId: tasks.recurrenceRuleId })
    .from(tasks)
    .where(
      and(
        eq(tasks.userId, userId),
        inArray(tasks.recurrenceRuleId, uniqueRuleIds),
        isNull(tasks.deletedAt),
        eq(tasks.completed, false),
        eq(tasks.occurrenceStatus, 'ACTIVE'),
      ),
    );

  const rulesStillHavingActiveTask = new Set(
    activeTasks.map((row) => row.recurrenceRuleId).filter((id): id is string => id !== null),
  );
  const rulesToDeactivate = uniqueRuleIds.filter((id) => !rulesStillHavingActiveTask.has(id));
  if (rulesToDeactivate.length > 0) {
    await executor
      .update(recurrenceRules)
      .set({ active: false, updatedAt: now })
      .where(
        and(
          eq(recurrenceRules.userId, userId),
          inArray(recurrenceRules.id, rulesToDeactivate),
          eq(recurrenceRules.active, true),
        ),
      );
  }
}

async function purgeExpiredTrashWithExecutor(
  executor: DbExecutor,
  userId: string,
  cutoff: Date,
): Promise<number> {
  const purged = await executor
    .delete(tasks)
    .where(and(eq(tasks.userId, userId), isNotNull(tasks.deletedAt), lte(tasks.deletedAt, cutoff)))
    .returning({ id: tasks.id, recurrenceRuleId: tasks.recurrenceRuleId });

  const affectedRuleIds = purged
    .map((row) => row.recurrenceRuleId)
    .filter((id): id is string => id !== null);
  await deactivateOrphanActiveRulesTx(executor, userId, affectedRuleIds);

  return purged.length;
}

export const taskRepository = {
  async create(
    userId: string,
    input: CreateTaskInput,
    timeZone: string = 'Asia/Kolkata',
    now: Date = new Date(),
  ): Promise<CreateTaskRepoResult> {
    const db = getDb();
    const normalizedDescription =
      input.description === undefined || input.description === '' ? null : input.description;
    const uniqueTagIds = Array.from(new Set(input.tagIds ?? []));

    if (input.recurrence && !input.dueDate) {
      return { status: 'recurrence_requires_due_date' };
    }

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

      const parsedDueDate = input.dueDate ? new Date(input.dueDate) : null;
      let recurrenceRuleId: string | null = null;
      let occurrenceIndex: number | null = null;
      let occurrenceStatus: 'ACTIVE' | null = null;

      if (input.recurrence && parsedDueDate) {
        const rule = await createRecurrenceRuleTx(tx, userId, {
          title: input.title,
          description: normalizedDescription,
          priority: input.priority,
          projectId: input.projectId ?? null,
          tagIds: uniqueTagIds,
          dueDate: parsedDueDate,
          input: input.recurrence,
          timeZone,
          now,
        });
        recurrenceRuleId = rule.id;
        occurrenceIndex = 1;
        occurrenceStatus = 'ACTIVE';
      }

      const [created] = await tx
        .insert(tasks)
        .values({
          userId,
          title: input.title,
          description: normalizedDescription,
          dueDate: parsedDueDate,
          priority: input.priority,
          projectId: input.projectId ?? null,
          recurrenceRuleId,
          occurrenceIndex,
          occurrenceStatus,
          createdAt: now,
          updatedAt: now,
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
      conditions.push(eq(tasks.completed, false), notSkippedCondition());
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
            notSkippedCondition(),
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
            notSkippedCondition(),
            isNotNull(tasks.dueDate),
            gte(tasks.dueDate, startOfToday),
            lt(tasks.dueDate, startOfTomorrow),
          ),
        )
        .orderBy(asc(tasks.completed), asc(tasks.dueDate), desc(rank), desc(tasks.createdAt)),
      db
        .select()
        .from(tasks)
        .where(
          and(active, eq(tasks.completed, false), notSkippedCondition(), isNull(tasks.dueDate)),
        )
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
      notSkippedCondition(),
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

  async update(
    userId: string,
    id: string,
    input: UpdateTaskInput,
    timeZone: string = 'Asia/Kolkata',
    now: Date = new Date(),
  ): Promise<UpdateTaskRepoResult> {
    const db = getDb();

    return db.transaction(async (tx) => {
      const [existing] = await tx
        .select()
        .from(tasks)
        .where(and(eq(tasks.id, id), activeTaskCondition(userId)))
        .limit(1)
        .for('update');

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

      const editScope = input.editScope ?? 'occurrence';
      const updates: Partial<typeof tasks.$inferInsert> = {
        updatedAt: now,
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

      if (editScope === 'series') {
        if (!existing.recurrenceRuleId) {
          return {
            status: 'series_edit_not_allowed',
            message: 'Task is not attached to a recurrence series',
          };
        }
        if (existing.completed || existing.occurrenceStatus !== 'ACTIVE') {
          return {
            status: 'series_edit_not_allowed',
            message: 'Cannot edit future series from a completed or skipped occurrence',
          };
        }
        if (input.dueDate === null) {
          return { status: 'recurrence_requires_due_date' };
        }

        const [rule] = await tx
          .select()
          .from(recurrenceRules)
          .where(
            and(
              eq(recurrenceRules.id, existing.recurrenceRuleId),
              eq(recurrenceRules.userId, userId),
            ),
          )
          .limit(1)
          .for('update');

        if (!rule) {
          return { status: 'not_found' };
        }

        if (input.recurrence === null) {
          await tx
            .update(recurrenceRules)
            .set({ active: false, updatedAt: now })
            .where(and(eq(recurrenceRules.id, rule.id), eq(recurrenceRules.userId, userId)));
        } else {
          const nextTitle = updates.title ?? existing.title;
          const nextDescription =
            updates.description !== undefined ? updates.description : existing.description;
          const nextPriority = updates.priority ?? existing.priority;
          const nextProjectId =
            updates.projectId !== undefined ? updates.projectId : existing.projectId;
          const nextDueDate =
            updates.dueDate !== undefined ? updates.dueDate : (existing.dueDate ?? rule.anchorDate);

          if (!nextDueDate) {
            return { status: 'recurrence_requires_due_date' };
          }

          const schedule = input.recurrence
            ? normalizeScheduleForInsert(input.recurrence, nextDueDate, rule.timezone)
            : {
                frequency: rule.frequency,
                interval: rule.interval,
                daysOfWeek: rule.daysOfWeek,
                dayOfMonth: rule.dayOfMonth,
                timeOfDay:
                  input.dueDate !== undefined
                    ? extractTimeOfDayInZone(nextDueDate, rule.timezone)
                    : rule.timeOfDay,
                timezone: rule.timezone,
                anchorDate: input.dueDate !== undefined ? nextDueDate : rule.anchorDate,
                endsAt: rule.endsAt,
                maxOccurrences: rule.maxOccurrences,
              };

          if (
            (schedule.frequency === 'WEEKLY' &&
              schedule.interval > MAX_RECURRENCE_INTERVAL_WEEKS) ||
            (schedule.frequency === 'MONTHLY' &&
              schedule.interval > MAX_RECURRENCE_INTERVAL_MONTHS) ||
            schedule.interval > MAX_RECURRENCE_INTERVAL_DAYS
          ) {
            return {
              status: 'series_edit_not_allowed',
              message: 'Recurrence interval exceeds maximum allowed limit',
            };
          }

          const nextRuleTagIds = uniqueTagIds !== null ? uniqueTagIds : rule.tagIds;
          await tx
            .update(recurrenceRules)
            .set({
              title: nextTitle,
              description: nextDescription,
              priority: nextPriority,
              projectId: nextProjectId,
              tagIds: nextRuleTagIds,
              frequency: schedule.frequency,
              interval: schedule.interval,
              daysOfWeek: schedule.daysOfWeek,
              dayOfMonth: schedule.dayOfMonth,
              timeOfDay: schedule.timeOfDay,
              anchorDate: schedule.anchorDate,
              endsAt: schedule.endsAt,
              maxOccurrences: schedule.maxOccurrences,
              updatedAt: now,
            })
            .where(and(eq(recurrenceRules.id, rule.id), eq(recurrenceRules.userId, userId)));
        }
      } else if (input.recurrence && existing.recurrenceRuleId === null) {
        if (existing.completed && input.completed !== false) {
          return {
            status: 'series_edit_not_allowed',
            message: 'Cannot enable recurrence on an already completed task',
          };
        }
        const effectiveDueDate = updates.dueDate !== undefined ? updates.dueDate : existing.dueDate;
        if (!effectiveDueDate) {
          return { status: 'recurrence_requires_due_date' };
        }

        const effectiveTagIds =
          uniqueTagIds !== null
            ? uniqueTagIds
            : (
                await tx
                  .select({ tagId: taskTags.tagId })
                  .from(taskTags)
                  .where(eq(taskTags.taskId, id))
              ).map((r) => r.tagId);

        const createdRule = await createRecurrenceRuleTx(tx, userId, {
          title: updates.title ?? existing.title,
          description:
            updates.description !== undefined ? updates.description : existing.description,
          priority: updates.priority ?? existing.priority,
          projectId: updates.projectId !== undefined ? updates.projectId : existing.projectId,
          tagIds: effectiveTagIds,
          dueDate: effectiveDueDate,
          input: input.recurrence,
          timeZone,
          now,
        });

        updates.recurrenceRuleId = createdRule.id;
        updates.occurrenceIndex = 1;
        updates.occurrenceStatus = 'ACTIVE';
      } else if (input.recurrence === null && existing.recurrenceRuleId !== null) {
        updates.recurrenceRuleId = null;
        updates.occurrenceIndex = null;
        updates.occurrenceStatus = null;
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

      if (!existing.completed && updated.completed) {
        await spawnNextOccurrenceTx(tx, userId, updated, now);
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
    scope: RecurrenceScope = 'occurrence',
    now: Date = new Date(),
  ): Promise<EnrichedTaskRow | null> {
    const db = getDb();

    return db.transaction(async (tx) => {
      const [existing] = await tx
        .select()
        .from(tasks)
        .where(and(eq(tasks.id, id), activeTaskCondition(userId)))
        .limit(1)
        .for('update');

      if (!existing) {
        return null;
      }

      if (scope === 'series' && existing.recurrenceRuleId) {
        await lockOwnedRecurrenceRulesTx(tx, userId, [existing.recurrenceRuleId]);
        await tx
          .update(recurrenceRules)
          .set({ active: false, updatedAt: now })
          .where(
            and(
              eq(recurrenceRules.id, existing.recurrenceRuleId),
              eq(recurrenceRules.userId, userId),
            ),
          );

        const deletedRows = await tx
          .update(tasks)
          .set({ deletedAt: now, updatedAt: now })
          .where(
            and(
              activeTaskCondition(userId),
              or(
                eq(tasks.id, id),
                and(
                  eq(tasks.recurrenceRuleId, existing.recurrenceRuleId),
                  eq(tasks.completed, false),
                  eq(tasks.occurrenceStatus, 'ACTIVE'),
                ),
              ),
            ),
          )
          .returning();

        const targetRow = deletedRows.find((r) => r.id === id) ?? deletedRows[0];
        return hydrateSingleWithExecutor(tx, userId, targetRow);
      }

      const [deleted] = await tx
        .update(tasks)
        .set({
          deletedAt: now,
          updatedAt: now,
        })
        .where(and(eq(tasks.id, id), activeTaskCondition(userId)))
        .returning();

      if (
        deleted &&
        !existing.completed &&
        existing.recurrenceRuleId &&
        existing.occurrenceStatus === 'ACTIVE'
      ) {
        await spawnNextOccurrenceTx(tx, userId, existing, now);
      }

      return hydrateSingleWithExecutor(tx, userId, deleted);
    });
  },

  async complete(
    userId: string,
    id: string,
    now: Date = new Date(),
  ): Promise<CompleteTaskRepoResult | null> {
    const db = getDb();

    return db.transaction(async (tx) => {
      const [transitioned] = await tx
        .update(tasks)
        .set({
          completed: true,
          updatedAt: now,
        })
        .where(and(eq(tasks.id, id), activeTaskCondition(userId), eq(tasks.completed, false)))
        .returning();

      if (!transitioned) {
        const [existing] = await tx
          .select()
          .from(tasks)
          .where(and(eq(tasks.id, id), activeTaskCondition(userId)))
          .limit(1);

        if (!existing) {
          return null;
        }
        const hydratedExisting = await hydrateSingleWithExecutor(tx, userId, existing);
        if (!hydratedExisting) {
          return null;
        }
        return { task: hydratedExisting, nextOccurrence: null };
      }

      const spawned = await spawnNextOccurrenceTx(tx, userId, transitioned, now);
      const rowsToHydrate = spawned ? [transitioned, spawned] : [transitioned];
      const hydrated = await hydrateTasksWithExecutor(tx, userId, rowsToHydrate);
      const hydratedTask = hydrated[0];
      if (!hydratedTask) {
        return null;
      }

      return {
        task: hydratedTask,
        nextOccurrence: spawned ? (hydrated[1] ?? null) : null,
      };
    });
  },

  async skipOccurrence(
    userId: string,
    id: string,
    now: Date = new Date(),
  ): Promise<SkipOccurrenceRepoResult> {
    const db = getDb();

    return db.transaction(async (tx) => {
      const [existing] = await tx
        .select()
        .from(tasks)
        .where(and(eq(tasks.id, id), activeTaskCondition(userId)))
        .limit(1)
        .for('update');

      if (!existing) {
        return { status: 'not_found' };
      }

      if (!existing.recurrenceRuleId || existing.occurrenceIndex === null) {
        return { status: 'conflict', message: 'Only recurring tasks can be skipped' };
      }

      if (existing.completed || existing.occurrenceStatus === 'SKIPPED') {
        return {
          status: 'conflict',
          message: 'Completed or already skipped tasks cannot be skipped',
        };
      }

      const [skippedRow] = await tx
        .update(tasks)
        .set({
          occurrenceStatus: 'SKIPPED',
          updatedAt: now,
        })
        .where(and(eq(tasks.id, id), activeTaskCondition(userId)))
        .returning();

      if (!skippedRow) {
        return { status: 'not_found' };
      }

      const spawned = await spawnNextOccurrenceTx(tx, userId, existing, now);
      const rowsToHydrate = spawned ? [skippedRow, spawned] : [skippedRow];
      const hydrated = await hydrateTasksWithExecutor(tx, userId, rowsToHydrate);
      const hydratedSkipped = hydrated[0];
      if (!hydratedSkipped) {
        return { status: 'not_found' };
      }

      return {
        status: 'ok',
        skippedTask: hydratedSkipped,
        nextTask: spawned ? (hydrated[1] ?? null) : null,
      };
    });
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
      const [existing] = await tx
        .select()
        .from(tasks)
        .where(and(eq(tasks.id, id), eq(tasks.userId, userId)))
        .limit(1)
        .for('update');

      if (existing && existing.deletedAt !== null && existing.deletedAt > cutoff) {
        let detachRecurrence = false;
        if (existing.recurrenceRuleId) {
          const [rule] = await lockOwnedRecurrenceRulesTx(tx, userId, [existing.recurrenceRuleId]);
          if (
            rule &&
            rule.active &&
            existing.occurrenceIndex !== null &&
            rule.generatedCount > existing.occurrenceIndex
          ) {
            // Occurrence Trash already advanced the active series; restore manually as standalone.
            detachRecurrence = true;
          }
          // Stopped rules (rule.active === false) remain inactive (paused) per PO-1B-07-08-DEC-04/06.
        }

        const [restored] = await tx
          .update(tasks)
          .set({
            deletedAt: null,
            updatedAt: now,
            ...(detachRecurrence
              ? { recurrenceRuleId: null, occurrenceIndex: null, occurrenceStatus: null }
              : {}),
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
      }

      await purgeExpiredTrashWithExecutor(tx, userId, cutoff);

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
        .returning({ id: tasks.id, recurrenceRuleId: tasks.recurrenceRuleId });

      const ruleIds = deleted
        .map((r) => r.recurrenceRuleId)
        .filter((rId): rId is string => rId !== null);
      await deactivateOrphanActiveRulesTx(tx, userId, ruleIds);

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
      const pendingRows = lockedRows.filter((row) => !row.completed);
      const pendingIds = pendingRows.map((row) => row.id);

      const pendingRuleIds = pendingRows
        .map((row) => row.recurrenceRuleId)
        .filter((rId): rId is string => rId !== null);
      await lockOwnedRecurrenceRulesTx(tx, userId, pendingRuleIds);

      const newlyCompletedById = new Map<string, TaskRow>();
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
          newlyCompletedById.set(row.id, row);
        }
      }

      const spawnedRows: TaskRow[] = [];
      for (const id of uniqueIds) {
        const transitioned = newlyCompletedById.get(id);
        if (transitioned) {
          const spawned = await spawnNextOccurrenceTx(tx, userId, transitioned, now);
          if (spawned) {
            spawnedRows.push(spawned);
          }
        }
      }

      const orderedRows = uniqueIds
        .map((id) => rowById.get(id))
        .filter((row): row is TaskRow => row !== undefined);
      const combinedHydrated = await hydrateTasksWithExecutor(tx, userId, [
        ...orderedRows,
        ...spawnedRows,
      ]);
      const hydrated = combinedHydrated.slice(0, orderedRows.length);
      const hydratedSpawns = combinedHydrated.slice(orderedRows.length);

      return {
        status: 'ok',
        rows: hydrated,
        nextOccurrences: hydratedSpawns,
        updatedCount: pendingIds.length,
      };
    });
  },

  async softDeleteMany(
    userId: string,
    taskIds: string[],
    recurrenceScope: RecurrenceScope = 'occurrence',
    now: Date = new Date(),
  ): Promise<BulkTrashRepoResult> {
    const { uniqueIds, sortedIds } = prepareBulkIds(taskIds);
    if (sortedIds.length === 0) {
      return { status: 'not_found' };
    }

    const db = getDb();
    return db.transaction(async (tx) => {
      const lockedRows = await tx
        .select()
        .from(tasks)
        .where(and(activeTaskCondition(userId), inArray(tasks.id, sortedIds)))
        .orderBy(asc(tasks.id))
        .for('update');

      if (lockedRows.length !== sortedIds.length) {
        return { status: 'not_found' };
      }

      const referencedRuleIds = lockedRows
        .map((row) => row.recurrenceRuleId)
        .filter((rId): rId is string => rId !== null);
      const lockedRules = await lockOwnedRecurrenceRulesTx(tx, userId, referencedRuleIds);

      if (recurrenceScope === 'series' && lockedRules.length > 0) {
        const stoppedRuleIds = lockedRules.filter((rule) => rule.active).map((rule) => rule.id);
        const allReferencedRuleIds = lockedRules.map((rule) => rule.id);

        if (stoppedRuleIds.length > 0) {
          await tx
            .update(recurrenceRules)
            .set({ active: false, updatedAt: now })
            .where(
              and(eq(recurrenceRules.userId, userId), inArray(recurrenceRules.id, stoppedRuleIds)),
            );
        }

        const siblingPending = await tx
          .select({ id: tasks.id })
          .from(tasks)
          .where(
            and(
              activeTaskCondition(userId),
              inArray(tasks.recurrenceRuleId, allReferencedRuleIds),
              eq(tasks.completed, false),
              eq(tasks.occurrenceStatus, 'ACTIVE'),
            ),
          )
          .orderBy(asc(tasks.id))
          .for('update');

        const mergedIds = Array.from(
          new Set([...sortedIds, ...siblingPending.map((row) => row.id)]),
        );
        const updated = await tx
          .update(tasks)
          .set({ deletedAt: now, updatedAt: now })
          .where(and(activeTaskCondition(userId), inArray(tasks.id, mergedIds)))
          .returning({ id: tasks.id });

        const updatedSet = new Set(updated.map((row) => row.id));
        const orderedTrashedIds = [
          ...uniqueIds.filter((id) => updatedSet.has(id)),
          ...mergedIds.filter((id) => !uniqueIds.includes(id) && updatedSet.has(id)),
        ];

        return {
          status: 'ok',
          trashedIds: orderedTrashedIds,
          recurrenceScope: 'series',
          stoppedRuleIds,
          spawnedOccurrenceIds: [],
        };
      }

      const updated = await tx
        .update(tasks)
        .set({
          deletedAt: now,
          updatedAt: now,
        })
        .where(and(activeTaskCondition(userId), inArray(tasks.id, sortedIds)))
        .returning();

      if (updated.length !== sortedIds.length) {
        throw new Error('Concurrent modification detected during bulk soft-delete');
      }

      const updatedById = new Map<string, TaskRow>(updated.map((row) => [row.id, row]));
      const spawnedOccurrenceIds: string[] = [];

      if (recurrenceScope === 'occurrence') {
        const preTrashById = new Map<string, TaskRow>(lockedRows.map((row) => [row.id, row]));
        for (const id of uniqueIds) {
          const original = preTrashById.get(id);
          if (
            original &&
            !original.completed &&
            original.recurrenceRuleId &&
            original.occurrenceStatus === 'ACTIVE'
          ) {
            const spawned = await spawnNextOccurrenceTx(tx, userId, original, now);
            if (spawned) {
              spawnedOccurrenceIds.push(spawned.id);
            }
          }
        }
      }

      return {
        status: 'ok',
        trashedIds: uniqueIds.filter((id) => updatedById.has(id)),
        recurrenceScope,
        stoppedRuleIds: [],
        spawnedOccurrenceIds,
      };
    });
  },

  async restoreMany(
    userId: string,
    taskIds: string[],
    cutoff: Date,
    now: Date = new Date(),
    options: { reactivateRuleIds?: string[]; revertSpawnedTaskIds?: string[] } = {},
  ): Promise<BulkRestoreRepoResult> {
    const { uniqueIds, sortedIds } = prepareBulkIds(taskIds);
    if (sortedIds.length === 0) {
      return { status: 'not_found' };
    }

    const uniqueReactivateRuleIds = Array.from(new Set(options.reactivateRuleIds ?? [])).sort();
    const uniqueRevertSpawnIds = Array.from(new Set(options.revertSpawnedTaskIds ?? [])).sort();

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

      const restoredRuleIds = new Set(
        lockedRows.map((row) => row.recurrenceRuleId).filter((id): id is string => id !== null),
      );

      // Lock any spawned rows requested for Undo rollback first (ownership verified).
      let lockedSpawnedRows: TaskRow[] = [];
      if (uniqueRevertSpawnIds.length > 0) {
        lockedSpawnedRows = await tx
          .select()
          .from(tasks)
          .where(and(eq(tasks.userId, userId), inArray(tasks.id, uniqueRevertSpawnIds)))
          .orderBy(asc(tasks.id))
          .for('update');

        if (lockedSpawnedRows.length !== uniqueRevertSpawnIds.length) {
          return { status: 'not_found' };
        }

        for (const spawned of lockedSpawnedRows) {
          if (!spawned.recurrenceRuleId || !restoredRuleIds.has(spawned.recurrenceRuleId)) {
            return { status: 'not_found' };
          }
        }
      }

      const ruleIdsToLock = Array.from(new Set([...restoredRuleIds, ...uniqueReactivateRuleIds]));
      const lockedRules = await lockOwnedRecurrenceRulesTx(tx, userId, ruleIdsToLock);
      const ruleById = new Map<string, RecurrenceRuleRow>(lockedRules.map((r) => [r.id, r]));

      if (uniqueReactivateRuleIds.length > 0) {
        const allValidRules = uniqueReactivateRuleIds.every(
          (ruleId) => ruleById.has(ruleId) && restoredRuleIds.has(ruleId),
        );
        if (!allValidRules) {
          return { status: 'not_found' };
        }

        await tx
          .update(recurrenceRules)
          .set({ active: true, updatedAt: now })
          .where(
            and(
              eq(recurrenceRules.userId, userId),
              inArray(recurrenceRules.id, uniqueReactivateRuleIds),
            ),
          );
      }

      // If rolling back occurrence Trash spawns, remove unmodified auto-spawned rows and revert generatedCount.
      const rolledBackRuleIds = new Set<string>();
      for (const spawned of lockedSpawnedRows) {
        const isUnmodified =
          spawned.deletedAt === null &&
          !spawned.completed &&
          spawned.occurrenceStatus === 'ACTIVE' &&
          spawned.updatedAt.getTime() === spawned.createdAt.getTime();

        if (isUnmodified && spawned.recurrenceRuleId) {
          await tx.delete(tasks).where(and(eq(tasks.id, spawned.id), eq(tasks.userId, userId)));
          rolledBackRuleIds.add(spawned.recurrenceRuleId);
        }
      }

      const rowById = new Map<string, TaskRow>(lockedRows.map((row) => [row.id, row]));
      const trashedRows = lockedRows.filter((row) => row.deletedAt !== null);
      const idsToRestoreNormally: string[] = [];
      const idsToRestoreDetached: string[] = [];

      const isReactivateUndo = uniqueReactivateRuleIds.length > 0;
      const isRevertUndo = uniqueRevertSpawnIds.length > 0;

      for (const row of trashedRows) {
        const rule = row.recurrenceRuleId ? ruleById.get(row.recurrenceRuleId) : undefined;
        let shouldDetach = false;

        if (rule && row.occurrenceIndex !== null) {
          if (isRevertUndo && rolledBackRuleIds.has(rule.id)) {
            shouldDetach = false;
          } else if (isReactivateUndo && uniqueReactivateRuleIds.includes(rule.id)) {
            shouldDetach = false;
          } else if (rule.active && rule.generatedCount > row.occurrenceIndex) {
            shouldDetach = true;
          }
        }

        if (shouldDetach) {
          idsToRestoreDetached.push(row.id);
        } else {
          idsToRestoreNormally.push(row.id);
        }
      }

      for (const ruleId of rolledBackRuleIds) {
        const restoredMaxIdx = trashedRows
          .filter((r) => r.recurrenceRuleId === ruleId && r.occurrenceIndex !== null)
          .reduce((max, r) => Math.max(max, r.occurrenceIndex ?? 1), 1);
        await tx
          .update(recurrenceRules)
          .set({
            generatedCount: restoredMaxIdx,
            updatedAt: now,
          })
          .where(and(eq(recurrenceRules.id, ruleId), eq(recurrenceRules.userId, userId)));
      }

      if (idsToRestoreNormally.length > 0) {
        const restoredRows = await tx
          .update(tasks)
          .set({
            deletedAt: null,
            updatedAt: now,
          })
          .where(
            and(
              eq(tasks.userId, userId),
              inArray(tasks.id, idsToRestoreNormally),
              isNotNull(tasks.deletedAt),
              gt(tasks.deletedAt, cutoff),
            ),
          )
          .returning();

        for (const row of restoredRows) {
          rowById.set(row.id, row);
        }
      }

      if (idsToRestoreDetached.length > 0) {
        const detachedRows = await tx
          .update(tasks)
          .set({
            deletedAt: null,
            recurrenceRuleId: null,
            occurrenceIndex: null,
            occurrenceStatus: null,
            updatedAt: now,
          })
          .where(
            and(
              eq(tasks.userId, userId),
              inArray(tasks.id, idsToRestoreDetached),
              isNotNull(tasks.deletedAt),
              gt(tasks.deletedAt, cutoff),
            ),
          )
          .returning();

        for (const row of detachedRows) {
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
