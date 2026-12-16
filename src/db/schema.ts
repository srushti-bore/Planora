import { sql } from 'drizzle-orm';
import {
  boolean,
  index,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

export const taskPriorityEnum = pgEnum('task_priority', ['LOW', 'MEDIUM', 'HIGH']);

export const projects = pgTable(
  'projects',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: text('user_id').notNull().default('local-user'),
    name: varchar('name', { length: 80 }).notNull(),
    colorKey: varchar('color_key', { length: 24 }).notNull().default('slate'),
    archived: boolean('archived').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('projects_user_name_lower_uidx').on(table.userId, sql`lower(${table.name})`),
    index('projects_user_archived_idx').on(table.userId, table.archived),
  ],
);

export const tags = pgTable(
  'tags',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: text('user_id').notNull().default('local-user'),
    name: varchar('name', { length: 40 }).notNull(),
    colorKey: varchar('color_key', { length: 24 }).notNull().default('sky'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex('tags_user_name_lower_uidx').on(table.userId, sql`lower(${table.name})`)],
);

export const tasks = pgTable(
  'tasks',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: text('user_id').notNull().default('local-user'),
    title: varchar('title', { length: 200 }).notNull(),
    description: text('description'),
    completed: boolean('completed').notNull().default(false),
    dueDate: timestamp('due_date', { withTimezone: true }),
    priority: taskPriorityEnum('priority').notNull().default('MEDIUM'),
    projectId: uuid('project_id').references(() => projects.id, { onDelete: 'set null' }),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('tasks_user_active_completed_idx').on(table.userId, table.deletedAt, table.completed),
    index('tasks_user_active_due_idx').on(table.userId, table.deletedAt, table.dueDate),
    index('tasks_user_deleted_at_idx').on(table.userId, table.deletedAt),
    index('tasks_user_project_idx').on(table.userId, table.deletedAt, table.projectId),
  ],
);

export const taskTags = pgTable(
  'task_tags',
  {
    taskId: uuid('task_id')
      .notNull()
      .references(() => tasks.id, { onDelete: 'cascade' }),
    tagId: uuid('tag_id')
      .notNull()
      .references(() => tags.id, { onDelete: 'cascade' }),
  },
  (table) => [
    primaryKey({ columns: [table.taskId, table.tagId] }),
    index('task_tags_tag_task_idx').on(table.tagId, table.taskId),
  ],
);

export type ProjectRow = typeof projects.$inferSelect;
export type NewProjectRow = typeof projects.$inferInsert;
export type TagRow = typeof tags.$inferSelect;
export type NewTagRow = typeof tags.$inferInsert;
export type TaskRow = typeof tasks.$inferSelect;
export type NewTaskRow = typeof tasks.$inferInsert;
export type TaskTagRow = typeof taskTags.$inferSelect;
