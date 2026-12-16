import { and, asc, eq, isNull, ne, sql } from 'drizzle-orm';
import { getDb } from '@/db/client';
import { projects, tasks, type ProjectRow } from '@/db/schema';
import type {
  CreateProjectInput,
  DeleteProjectQuery,
  ListProjectsQuery,
  UpdateProjectInput,
} from '@/validation/project.schema';

export interface ProjectWithCountRow {
  project: ProjectRow;
  taskCount: number;
}

export type DeleteProjectResult =
  | { status: 'deleted' }
  | { status: 'project_not_found' }
  | { status: 'target_not_found' }
  | { status: 'same_target' };

export const projectRepository = {
  async create(userId: string, input: CreateProjectInput): Promise<ProjectWithCountRow> {
    const db = getDb();
    const [created] = await db
      .insert(projects)
      .values({
        userId,
        name: input.name,
        colorKey: input.colorKey,
      })
      .returning();

    if (!created) {
      throw new Error('Project insert did not return a row');
    }

    return { project: created, taskCount: 0 };
  },

  async findByNameCaseInsensitive(
    userId: string,
    name: string,
    excludeId?: string,
  ): Promise<ProjectRow | null> {
    const db = getDb();
    const conditions = [eq(projects.userId, userId), sql`lower(${projects.name}) = lower(${name})`];
    if (excludeId) {
      conditions.push(ne(projects.id, excludeId));
    }

    const [row] = await db
      .select()
      .from(projects)
      .where(and(...conditions))
      .limit(1);

    return row ?? null;
  },

  async list(userId: string, query: ListProjectsQuery): Promise<ProjectWithCountRow[]> {
    const db = getDb();
    const conditions = [eq(projects.userId, userId)];

    if (query.status === 'active') {
      conditions.push(eq(projects.archived, false));
    } else if (query.status === 'archived') {
      conditions.push(eq(projects.archived, true));
    }

    const rows = await db
      .select({
        project: projects,
        taskCount: sql<number>`count(${tasks.id})::int`,
      })
      .from(projects)
      .leftJoin(
        tasks,
        and(
          eq(tasks.projectId, projects.id),
          eq(tasks.userId, projects.userId),
          isNull(tasks.deletedAt),
        ),
      )
      .where(and(...conditions))
      .groupBy(projects.id)
      .orderBy(asc(projects.archived), asc(projects.name));

    return rows;
  },

  async findById(userId: string, id: string): Promise<ProjectWithCountRow | null> {
    const db = getDb();
    const [row] = await db
      .select({
        project: projects,
        taskCount: sql<number>`count(${tasks.id})::int`,
      })
      .from(projects)
      .leftJoin(
        tasks,
        and(
          eq(tasks.projectId, projects.id),
          eq(tasks.userId, projects.userId),
          isNull(tasks.deletedAt),
        ),
      )
      .where(and(eq(projects.id, id), eq(projects.userId, userId)))
      .groupBy(projects.id)
      .limit(1);

    return row ?? null;
  },

  async update(
    userId: string,
    id: string,
    input: UpdateProjectInput,
  ): Promise<ProjectWithCountRow | null> {
    const db = getDb();
    const updates: Partial<typeof projects.$inferInsert> = {
      updatedAt: new Date(),
    };

    if (input.name !== undefined) {
      updates.name = input.name;
    }
    if (input.colorKey !== undefined) {
      updates.colorKey = input.colorKey;
    }
    if (input.archived !== undefined) {
      updates.archived = input.archived;
    }

    const [updated] = await db
      .update(projects)
      .set(updates)
      .where(and(eq(projects.id, id), eq(projects.userId, userId)))
      .returning();

    if (!updated) {
      return null;
    }

    return this.findById(userId, updated.id);
  },

  async delete(
    userId: string,
    id: string,
    query: DeleteProjectQuery,
  ): Promise<DeleteProjectResult> {
    if (query.mode === 'reassign' && query.targetProjectId === id) {
      return { status: 'same_target' };
    }

    const db = getDb();
    return db.transaction(async (tx) => {
      const [existing] = await tx
        .select({ id: projects.id })
        .from(projects)
        .where(and(eq(projects.id, id), eq(projects.userId, userId)))
        .limit(1);

      if (!existing) {
        return { status: 'project_not_found' };
      }

      if (query.mode === 'reassign' && query.targetProjectId) {
        const [target] = await tx
          .select({ id: projects.id })
          .from(projects)
          .where(and(eq(projects.id, query.targetProjectId), eq(projects.userId, userId)))
          .limit(1);

        if (!target) {
          return { status: 'target_not_found' };
        }

        await tx
          .update(tasks)
          .set({ projectId: target.id, updatedAt: new Date() })
          .where(and(eq(tasks.userId, userId), eq(tasks.projectId, id)));
      }

      await tx.delete(projects).where(and(eq(projects.id, id), eq(projects.userId, userId)));
      return { status: 'deleted' };
    });
  },
};
