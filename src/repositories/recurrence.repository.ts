import { and, asc, desc, eq, inArray, isNull } from 'drizzle-orm';
import { getDb, type PlanoraDatabase } from '@/db/client';
import {
  projects,
  recurrenceRules,
  tags,
  tasks,
  taskSubtasks,
  taskTags,
  type RecurrenceRuleRow,
  type TaskRow,
} from '@/db/schema';
import { getZonedParts } from '@/lib/dates';
import {
  computeNextDueDate,
  extractTimeOfDayInZone,
  getWeekdayIndex,
  normalizeDaysOfWeek,
} from '@/lib/recurrence';
import type { TaskPriority } from '@/validation/task.schema';
import {
  MAX_RECURRENCE_INTERVAL_DAYS,
  MAX_RECURRENCE_INTERVAL_MONTHS,
  MAX_RECURRENCE_INTERVAL_WEEKS,
  type RecurrenceRuleInput,
  type UpdateRecurrenceRuleInput,
} from '@/validation/recurrence.schema';

export type DbExecutor =
  PlanoraDatabase | Parameters<Parameters<PlanoraDatabase['transaction']>[0]>[0];

export type UpdateRecurrenceRepoResult =
  | { status: 'updated'; rule: RecurrenceRuleRow }
  | { status: 'not_found' }
  | { status: 'project_not_found' }
  | { status: 'tag_not_found' }
  | { status: 'invalid_interval'; message: string };

async function filterOwnedTagIds(
  executor: DbExecutor,
  userId: string,
  tagIds: string[],
): Promise<string[]> {
  if (tagIds.length === 0) {
    return [];
  }
  const uniqueIds = Array.from(new Set(tagIds));
  const rows = await executor
    .select({ id: tags.id })
    .from(tags)
    .where(and(eq(tags.userId, userId), inArray(tags.id, uniqueIds)));
  const foundSet = new Set(rows.map((row) => row.id));
  return uniqueIds.filter((id) => foundSet.has(id));
}

async function resolveOwnedProjectId(
  executor: DbExecutor,
  userId: string,
  projectId: string | null,
): Promise<string | null> {
  if (!projectId) {
    return null;
  }
  const [found] = await executor
    .select({ id: projects.id })
    .from(projects)
    .where(and(eq(projects.id, projectId), eq(projects.userId, userId)))
    .limit(1);
  return found ? found.id : null;
}

export function normalizeScheduleForInsert(
  input: RecurrenceRuleInput,
  anchorDueDate: Date,
  timeZone: string,
) {
  const parts = getZonedParts(anchorDueDate, timeZone);
  const anchorDow = getWeekdayIndex(parts.year, parts.month, parts.day);
  const daysOfWeek =
    input.frequency === 'WEEKLY' ? normalizeDaysOfWeek(input.daysOfWeek, anchorDow) : null;
  const dayOfMonth = input.frequency === 'MONTHLY' ? (input.dayOfMonth ?? parts.day) : null;
  const timeOfDay = input.timeOfDay ?? extractTimeOfDayInZone(anchorDueDate, timeZone);

  return {
    frequency: input.frequency,
    interval: input.interval ?? 1,
    daysOfWeek,
    dayOfMonth,
    timeOfDay,
    timezone: timeZone,
    anchorDate: anchorDueDate,
    endsAt: input.endsAt ? new Date(input.endsAt) : null,
    maxOccurrences: input.maxOccurrences ?? null,
  };
}

export async function lockOwnedRecurrenceRulesTx(
  tx: DbExecutor,
  userId: string,
  ruleIds: string[],
): Promise<RecurrenceRuleRow[]> {
  const sortedIds = Array.from(new Set(ruleIds)).sort();
  if (sortedIds.length === 0) {
    return [];
  }
  return tx
    .select()
    .from(recurrenceRules)
    .where(and(eq(recurrenceRules.userId, userId), inArray(recurrenceRules.id, sortedIds)))
    .orderBy(asc(recurrenceRules.id))
    .for('update');
}

/**
 * Atomically spawns `occurrenceIndex + 1` inside an open DB transaction whenever an active
 * recurring task finishes via completion, subtask auto-completion (D-046), skip, bulk-complete,
 * or occurrence-only Trash (PO-1B-07-08-DEC-06).
 */
export async function spawnNextOccurrenceTx(
  tx: DbExecutor,
  userId: string,
  triggerTask: TaskRow,
  now: Date = new Date(),
): Promise<TaskRow | null> {
  if (
    !triggerTask.recurrenceRuleId ||
    triggerTask.occurrenceIndex === null ||
    triggerTask.occurrenceStatus !== 'ACTIVE'
  ) {
    return null;
  }

  const [rule] = await tx
    .select()
    .from(recurrenceRules)
    .where(
      and(eq(recurrenceRules.id, triggerTask.recurrenceRuleId), eq(recurrenceRules.userId, userId)),
    )
    .limit(1)
    .for('update');

  if (!rule || !rule.active) {
    return null;
  }

  // Only the latest materialized head occurrence can spawn #k+1; prevents stale/detached replays.
  if (rule.generatedCount !== triggerTask.occurrenceIndex) {
    return null;
  }

  const nextIndex = triggerTask.occurrenceIndex + 1;
  const nextDue = computeNextDueDate(
    {
      frequency: rule.frequency,
      interval: rule.interval,
      daysOfWeek: rule.daysOfWeek,
      dayOfMonth: rule.dayOfMonth,
      timeOfDay: rule.timeOfDay,
      timezone: rule.timezone,
      endsAt: rule.endsAt,
      maxOccurrences: rule.maxOccurrences,
    },
    triggerTask.dueDate ?? rule.anchorDate,
    now,
    nextIndex,
  );

  if (!nextDue) {
    await tx
      .update(recurrenceRules)
      .set({ active: false, updatedAt: now })
      .where(and(eq(recurrenceRules.id, rule.id), eq(recurrenceRules.userId, userId)));
    return null;
  }

  const [existingNext] = await tx
    .select({ id: tasks.id })
    .from(tasks)
    .where(and(eq(tasks.recurrenceRuleId, rule.id), eq(tasks.occurrenceIndex, nextIndex)))
    .limit(1);

  if (existingNext) {
    return null;
  }

  const validProjectId = await resolveOwnedProjectId(tx, userId, rule.projectId);
  const validTagIds = await filterOwnedTagIds(tx, userId, rule.tagIds);

  const [spawned] = await tx
    .insert(tasks)
    .values({
      userId,
      title: rule.title,
      description: rule.description,
      completed: false,
      dueDate: nextDue,
      priority: rule.priority,
      projectId: validProjectId,
      recurrenceRuleId: rule.id,
      occurrenceIndex: nextIndex,
      occurrenceStatus: 'ACTIVE',
      deletedAt: null,
      createdAt: now,
      updatedAt: now,
    })
    .returning();

  if (!spawned) {
    throw new Error('Failed to insert next recurring occurrence');
  }

  if (validTagIds.length > 0) {
    await tx
      .insert(taskTags)
      .values(validTagIds.map((tagId) => ({ taskId: spawned.id, tagId })))
      .onConflictDoNothing();
  }

  // PO-1B-EDGE-04: Clone subtasks onto the next spawned occurrence, initially unchecked.
  const sourceSubtasks = await tx
    .select()
    .from(taskSubtasks)
    .where(and(eq(taskSubtasks.taskId, triggerTask.id), eq(taskSubtasks.userId, userId)))
    .orderBy(asc(taskSubtasks.position), asc(taskSubtasks.createdAt), asc(taskSubtasks.id));

  if (sourceSubtasks.length > 0) {
    await tx.insert(taskSubtasks).values(
      sourceSubtasks.map((sub, idx) => ({
        taskId: spawned.id,
        userId,
        title: sub.title,
        completed: false,
        position: idx,
        createdAt: now,
        updatedAt: now,
      })),
    );
  }

  await tx
    .update(recurrenceRules)
    .set({
      generatedCount: nextIndex,
      updatedAt: now,
    })
    .where(and(eq(recurrenceRules.id, rule.id), eq(recurrenceRules.userId, userId)));

  return spawned;
}

export async function createRecurrenceRuleTx(
  tx: DbExecutor,
  userId: string,
  params: {
    title: string;
    description: string | null;
    priority: TaskPriority;
    projectId: string | null;
    tagIds: string[];
    dueDate: Date;
    input: RecurrenceRuleInput;
    timeZone: string;
    now: Date;
  },
): Promise<RecurrenceRuleRow> {
  const schedule = normalizeScheduleForInsert(params.input, params.dueDate, params.timeZone);
  const [created] = await tx
    .insert(recurrenceRules)
    .values({
      userId,
      title: params.title,
      description: params.description,
      priority: params.priority,
      projectId: params.projectId,
      tagIds: params.tagIds,
      frequency: schedule.frequency,
      interval: schedule.interval,
      daysOfWeek: schedule.daysOfWeek,
      dayOfMonth: schedule.dayOfMonth,
      timeOfDay: schedule.timeOfDay,
      timezone: schedule.timezone,
      anchorDate: schedule.anchorDate,
      endsAt: schedule.endsAt,
      maxOccurrences: schedule.maxOccurrences,
      generatedCount: 1,
      active: true,
      createdAt: params.now,
      updatedAt: params.now,
    })
    .returning();

  if (!created) {
    throw new Error('Failed to create recurrence rule');
  }

  return created;
}

export const recurrenceRepository = {
  async list(userId: string): Promise<RecurrenceRuleRow[]> {
    const db = getDb();
    return db
      .select()
      .from(recurrenceRules)
      .where(eq(recurrenceRules.userId, userId))
      .orderBy(desc(recurrenceRules.active), desc(recurrenceRules.createdAt));
  },

  async findById(userId: string, id: string): Promise<RecurrenceRuleRow | null> {
    const db = getDb();
    const [row] = await db
      .select()
      .from(recurrenceRules)
      .where(and(eq(recurrenceRules.id, id), eq(recurrenceRules.userId, userId)))
      .limit(1);
    return row ?? null;
  },

  async update(
    userId: string,
    id: string,
    input: UpdateRecurrenceRuleInput,
    now: Date = new Date(),
  ): Promise<UpdateRecurrenceRepoResult> {
    const db = getDb();

    return db.transaction(async (tx) => {
      const [existing] = await tx
        .select()
        .from(recurrenceRules)
        .where(and(eq(recurrenceRules.id, id), eq(recurrenceRules.userId, userId)))
        .limit(1)
        .for('update');

      if (!existing) {
        return { status: 'not_found' };
      }

      const nextFrequency = input.frequency ?? existing.frequency;
      const nextInterval = input.interval ?? existing.interval;

      if (nextFrequency === 'WEEKLY' && nextInterval > MAX_RECURRENCE_INTERVAL_WEEKS) {
        return {
          status: 'invalid_interval',
          message: `Weekly interval must be at most ${MAX_RECURRENCE_INTERVAL_WEEKS} weeks`,
        };
      }
      if (nextFrequency === 'MONTHLY' && nextInterval > MAX_RECURRENCE_INTERVAL_MONTHS) {
        return {
          status: 'invalid_interval',
          message: `Monthly interval must be at most ${MAX_RECURRENCE_INTERVAL_MONTHS} months`,
        };
      }
      if (nextInterval > MAX_RECURRENCE_INTERVAL_DAYS) {
        return {
          status: 'invalid_interval',
          message: `Interval must be at most ${MAX_RECURRENCE_INTERVAL_DAYS} days`,
        };
      }

      if (input.projectId !== undefined && input.projectId !== null) {
        const ownedProject = await resolveOwnedProjectId(tx, userId, input.projectId);
        if (!ownedProject) {
          return { status: 'project_not_found' };
        }
      }

      let nextTagIds = existing.tagIds;
      if (input.tagIds !== undefined) {
        const uniqueTags = Array.from(new Set(input.tagIds));
        const ownedTags = await filterOwnedTagIds(tx, userId, uniqueTags);
        if (ownedTags.length !== uniqueTags.length) {
          return { status: 'tag_not_found' };
        }
        nextTagIds = uniqueTags;
      }

      const anchorParts = getZonedParts(existing.anchorDate, existing.timezone);
      const nextDaysOfWeek =
        nextFrequency === 'WEEKLY'
          ? normalizeDaysOfWeek(
              input.daysOfWeek !== undefined ? input.daysOfWeek : existing.daysOfWeek,
              getWeekdayIndex(anchorParts.year, anchorParts.month, anchorParts.day),
            )
          : null;
      const nextDayOfMonth =
        nextFrequency === 'MONTHLY'
          ? ((input.dayOfMonth !== undefined ? input.dayOfMonth : existing.dayOfMonth) ??
            anchorParts.day)
          : null;

      const [updated] = await tx
        .update(recurrenceRules)
        .set({
          title: input.title ?? existing.title,
          description:
            input.description !== undefined
              ? input.description === ''
                ? null
                : input.description
              : existing.description,
          priority: input.priority ?? existing.priority,
          projectId: input.projectId !== undefined ? input.projectId : existing.projectId,
          tagIds: nextTagIds,
          frequency: nextFrequency,
          interval: nextInterval,
          daysOfWeek: nextDaysOfWeek,
          dayOfMonth: nextDayOfMonth,
          timeOfDay: input.timeOfDay ?? existing.timeOfDay,
          endsAt:
            input.endsAt !== undefined
              ? input.endsAt === null
                ? null
                : new Date(input.endsAt)
              : existing.endsAt,
          maxOccurrences:
            input.maxOccurrences !== undefined ? input.maxOccurrences : existing.maxOccurrences,
          active: input.active !== undefined ? input.active : existing.active,
          updatedAt: now,
        })
        .where(and(eq(recurrenceRules.id, id), eq(recurrenceRules.userId, userId)))
        .returning();

      if (!updated) {
        return { status: 'not_found' };
      }

      // Sync active pending occurrence content when template content changes via rule endpoint.
      if (
        input.title !== undefined ||
        input.description !== undefined ||
        input.priority !== undefined ||
        input.projectId !== undefined
      ) {
        await tx
          .update(tasks)
          .set({
            title: updated.title,
            description: updated.description,
            priority: updated.priority,
            projectId: updated.projectId,
            updatedAt: now,
          })
          .where(
            and(
              eq(tasks.userId, userId),
              eq(tasks.recurrenceRuleId, id),
              isNull(tasks.deletedAt),
              eq(tasks.completed, false),
              eq(tasks.occurrenceStatus, 'ACTIVE'),
            ),
          );
      }

      return { status: 'updated', rule: updated };
    });
  },

  async stop(userId: string, id: string, now: Date = new Date()): Promise<boolean> {
    const db = getDb();
    const updated = await db
      .update(recurrenceRules)
      .set({
        active: false,
        updatedAt: now,
      })
      .where(and(eq(recurrenceRules.id, id), eq(recurrenceRules.userId, userId)))
      .returning({ id: recurrenceRules.id });

    return updated.length > 0;
  },
};
