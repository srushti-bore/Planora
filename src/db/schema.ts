import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

export const taskPriorityEnum = pgEnum('task_priority', ['LOW', 'MEDIUM', 'HIGH']);
export const recurrenceFrequencyEnum = pgEnum('recurrence_frequency', [
  'DAILY',
  'WEEKLY',
  'MONTHLY',
  'CUSTOM_DAYS',
]);
export const occurrenceStatusEnum = pgEnum('occurrence_status', ['ACTIVE', 'SKIPPED']);
export const modelRoleEnum = pgEnum('model_role', ['FAST', 'ADVANCED', 'FALLBACK']);
export const usageStatusEnum = pgEnum('usage_status', [
  'IN_PROGRESS',
  'COMPLETED',
  'ABORTED',
  'FAILED',
]);
export const usageSourceEnum = pgEnum('usage_source', ['PROVIDER_REPORTED', 'ESTIMATED_FALLBACK']);
export const conversationRoleEnum = pgEnum('conversation_role', ['user', 'assistant']);
export const pendingActionStatusEnum = pgEnum('pending_action_status', [
  'PENDING',
  'CONFIRMED',
  'CANCELLED',
  'EXPIRED',
]);
export const toolCallStatusEnum = pgEnum('tool_call_status', ['success', 'error']);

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

export const recurrenceRules = pgTable(
  'recurrence_rules',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: text('user_id').notNull().default('local-user'),
    title: varchar('title', { length: 200 }).notNull(),
    description: text('description'),
    priority: taskPriorityEnum('priority').notNull().default('MEDIUM'),
    projectId: uuid('project_id').references(() => projects.id, { onDelete: 'set null' }),
    tagIds: uuid('tag_ids')
      .array()
      .notNull()
      .default(sql`'{}'::uuid[]`),
    frequency: recurrenceFrequencyEnum('frequency').notNull(),
    interval: integer('interval').notNull().default(1),
    daysOfWeek: smallint('days_of_week').array(),
    dayOfMonth: integer('day_of_month'),
    timeOfDay: varchar('time_of_day', { length: 5 }).notNull(),
    timezone: text('timezone').notNull(),
    anchorDate: timestamp('anchor_date', { withTimezone: true }).notNull(),
    endsAt: timestamp('ends_at', { withTimezone: true }),
    maxOccurrences: integer('max_occurrences'),
    generatedCount: integer('generated_count').notNull().default(1),
    active: boolean('active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('recurrence_rules_user_active_idx').on(table.userId, table.active)],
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
    recurrenceRuleId: uuid('recurrence_rule_id').references(() => recurrenceRules.id, {
      onDelete: 'set null',
    }),
    occurrenceIndex: integer('occurrence_index'),
    occurrenceStatus: occurrenceStatusEnum('occurrence_status'),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('tasks_user_active_completed_idx').on(table.userId, table.deletedAt, table.completed),
    index('tasks_user_active_due_idx').on(table.userId, table.deletedAt, table.dueDate),
    index('tasks_user_deleted_at_idx').on(table.userId, table.deletedAt),
    index('tasks_user_project_idx').on(table.userId, table.deletedAt, table.projectId),
    uniqueIndex('tasks_recurrence_occurrence_uidx')
      .on(table.recurrenceRuleId, table.occurrenceIndex)
      .where(sql`${table.recurrenceRuleId} IS NOT NULL`),
    index('tasks_user_recurrence_rule_idx').on(table.userId, table.recurrenceRuleId),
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

export const taskSubtasks = pgTable(
  'task_subtasks',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    taskId: uuid('task_id')
      .notNull()
      .references(() => tasks.id, { onDelete: 'cascade' }),
    userId: text('user_id').notNull().default('local-user'),
    title: varchar('title', { length: 200 }).notNull(),
    completed: boolean('completed').notNull().default(false),
    position: integer('position').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('task_subtasks_user_task_pos_idx').on(
      table.userId,
      table.taskId,
      table.position,
      table.createdAt,
    ),
    index('task_subtasks_task_completed_idx').on(table.taskId, table.completed),
  ],
);

export const usageRecords = pgTable(
  'usage_records',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: text('user_id').notNull().default('local-user'),
    requestId: varchar('request_id', { length: 64 }).notNull(),
    modelId: varchar('model_id', { length: 100 }).notNull(),
    modelRole: modelRoleEnum('model_role').notNull(),
    status: usageStatusEnum('status').notNull().default('IN_PROGRESS'),
    inputTokens: integer('input_tokens').notNull().default(0),
    outputTokens: integer('output_tokens').notNull().default(0),
    totalTokens: integer('total_tokens').notNull().default(0),
    usageSource: usageSourceEnum('usage_source').notNull().default('PROVIDER_REPORTED'),
    estimatedCostInr: numeric('estimated_cost_inr', { precision: 12, scale: 6 })
      .notNull()
      .default('0.000000'),
    fallbackUsed: boolean('fallback_used').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('usage_records_user_created_idx').on(table.userId, table.createdAt.desc()),
    index('usage_records_user_status_created_idx').on(table.userId, table.status, table.createdAt),
    check(
      'usage_records_tokens_non_negative',
      sql`${table.inputTokens} >= 0 AND ${table.outputTokens} >= 0 AND ${table.totalTokens} >= 0`,
    ),
    check('usage_records_cost_non_negative', sql`${table.estimatedCostInr} >= 0`),
  ],
);

export const conversations = pgTable(
  'conversations',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: text('user_id').notNull().default('local-user'),
    title: varchar('title', { length: 200 }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('conversations_user_updated_idx').on(table.userId, table.updatedAt.desc())],
);

export const messages = pgTable(
  'messages',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    conversationId: uuid('conversation_id')
      .notNull()
      .references(() => conversations.id, { onDelete: 'cascade' }),
    role: conversationRoleEnum('role').notNull(),
    parts: jsonb('parts').$type<Array<Record<string, unknown>>>().notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('messages_conversation_created_idx').on(table.conversationId, table.createdAt)],
);

export const pendingActions = pgTable(
  'pending_actions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: text('user_id').notNull().default('local-user'),
    conversationId: uuid('conversation_id').references(() => conversations.id, {
      onDelete: 'set null',
    }),
    actionType: varchar('action_type', { length: 64 }).notNull(),
    payload: jsonb('payload')
      .$type<{ taskId: string; title: string; recurrenceScope?: 'occurrence' | 'series' }>()
      .notNull(),
    status: pendingActionStatusEnum('status').notNull().default('PENDING'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    resolvedAt: timestamp('resolved_at', { withTimezone: true }),
  },
  (table) => [
    index('pending_actions_user_status_idx').on(table.userId, table.status, table.createdAt),
    index('pending_actions_conv_idx').on(table.conversationId, table.createdAt),
  ],
);

export const toolCallLogs = pgTable(
  'tool_call_logs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: text('user_id').notNull().default('local-user'),
    conversationId: uuid('conversation_id').references(() => conversations.id, {
      onDelete: 'set null',
    }),
    messageId: uuid('message_id'),
    requestId: varchar('request_id', { length: 64 }).notNull(),
    stepIndex: integer('step_index').notNull(),
    toolName: varchar('tool_name', { length: 64 }).notNull(),
    arguments: jsonb('arguments').$type<Record<string, unknown>>().notNull(),
    result: jsonb('result').$type<Record<string, unknown>>().notNull(),
    status: toolCallStatusEnum('status').notNull(),
    durationMs: integer('duration_ms').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('tool_call_logs_user_created_idx').on(table.userId, table.createdAt.desc()),
    index('tool_call_logs_conv_idx').on(table.conversationId, table.createdAt),
  ],
);

export const users = pgTable(
  'users',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    email: varchar('email', { length: 255 }).notNull(),
    name: varchar('name', { length: 100 }).notNull(),
    passwordHash: text('password_hash').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex('users_email_lower_uidx').on(sql`lower(${table.email})`)],
);

export const sessions = pgTable(
  'sessions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    tokenHash: text('token_hash').notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    lastSeenAt: timestamp('last_seen_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('sessions_token_hash_uidx').on(table.tokenHash),
    index('sessions_user_expires_idx').on(table.userId, table.expiresAt),
  ],
);

export type UserRow = typeof users.$inferSelect;
export type NewUserRow = typeof users.$inferInsert;
export type SessionRow = typeof sessions.$inferSelect;
export type NewSessionRow = typeof sessions.$inferInsert;
export type ProjectRow = typeof projects.$inferSelect;
export type NewProjectRow = typeof projects.$inferInsert;
export type TagRow = typeof tags.$inferSelect;
export type NewTagRow = typeof tags.$inferInsert;
export type RecurrenceRuleRow = typeof recurrenceRules.$inferSelect;
export type NewRecurrenceRuleRow = typeof recurrenceRules.$inferInsert;
export type TaskRow = typeof tasks.$inferSelect;
export type NewTaskRow = typeof tasks.$inferInsert;
export type TaskTagRow = typeof taskTags.$inferSelect;
export type SubtaskRow = typeof taskSubtasks.$inferSelect;
export type NewSubtaskRow = typeof taskSubtasks.$inferInsert;
export type UsageRecordRow = typeof usageRecords.$inferSelect;
export type NewUsageRecordRow = typeof usageRecords.$inferInsert;
export type ConversationRow = typeof conversations.$inferSelect;
export type NewConversationRow = typeof conversations.$inferInsert;
export type MessageRow = typeof messages.$inferSelect;
export type NewMessageRow = typeof messages.$inferInsert;
export type ConversationRole = MessageRow['role'];
export type PendingActionRow = typeof pendingActions.$inferSelect;
export type NewPendingActionRow = typeof pendingActions.$inferInsert;
export type PendingActionStatus = PendingActionRow['status'];
export type ToolCallLogRow = typeof toolCallLogs.$inferSelect;
export type NewToolCallLogRow = typeof toolCallLogs.$inferInsert;
export type ToolCallLogStatus = ToolCallLogRow['status'];
