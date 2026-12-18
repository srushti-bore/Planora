import { z } from 'zod';
import { projectIdSchema } from './project.schema';
import { tagIdSchema, taskTagIdsSchema } from './tag.schema';

export const MAX_RECURRENCE_INTERVAL_DAYS = 365;
export const MAX_RECURRENCE_INTERVAL_WEEKS = 52;
export const MAX_RECURRENCE_INTERVAL_MONTHS = 24;
export const MAX_RECURRENCE_OCCURRENCES = 1000;

export const recurrenceIdSchema = z.string().uuid('Invalid recurrence rule ID format');
export const recurrenceFrequencySchema = z.enum(['DAILY', 'WEEKLY', 'MONTHLY', 'CUSTOM_DAYS']);
export const occurrenceStatusSchema = z.enum(['ACTIVE', 'SKIPPED']);
export const recurrenceScopeSchema = z.enum(['occurrence', 'series']);

export type RecurrenceScope = z.infer<typeof recurrenceScopeSchema>;

const recurrenceTaskPrioritySchema = z.enum(['LOW', 'MEDIUM', 'HIGH']);

export const timeOfDaySchema = z
  .string()
  .trim()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Time of day must be in HH:mm format');

const recurrenceIsoDateTimeSchema = z
  .string()
  .datetime({ offset: true, message: 'End date must be a valid ISO 8601 datetime' });

function validateScheduleConstraints(
  data: {
    frequency?: z.infer<typeof recurrenceFrequencySchema>;
    interval?: number;
    daysOfWeek?: number[] | null;
    dayOfMonth?: number | null;
  },
  ctx: z.RefinementCtx,
): void {
  const interval = data.interval;
  if (interval !== undefined) {
    if (data.frequency === 'WEEKLY' && interval > MAX_RECURRENCE_INTERVAL_WEEKS) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['interval'],
        message: `Weekly interval must be at most ${MAX_RECURRENCE_INTERVAL_WEEKS} weeks`,
      });
    } else if (data.frequency === 'MONTHLY' && interval > MAX_RECURRENCE_INTERVAL_MONTHS) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['interval'],
        message: `Monthly interval must be at most ${MAX_RECURRENCE_INTERVAL_MONTHS} months`,
      });
    } else if (interval > MAX_RECURRENCE_INTERVAL_DAYS) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['interval'],
        message: `Interval must be at most ${MAX_RECURRENCE_INTERVAL_DAYS}`,
      });
    }
  }

  if (
    data.frequency === 'WEEKLY' &&
    Array.isArray(data.daysOfWeek) &&
    data.daysOfWeek.length === 0
  ) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['daysOfWeek'],
      message: 'Select at least one weekday for weekly recurrence',
    });
  }
}

export const recurrenceRuleInputSchema = z
  .object({
    frequency: recurrenceFrequencySchema,
    interval: z.number().int().min(1, 'Interval must be at least 1').default(1),
    daysOfWeek: z
      .array(z.number().int().min(0).max(6))
      .max(7, 'At most 7 weekdays allowed')
      .nullable()
      .optional(),
    dayOfMonth: z.number().int().min(1).max(31).nullable().optional(),
    timeOfDay: timeOfDaySchema.optional(),
    endsAt: recurrenceIsoDateTimeSchema.nullable().optional(),
    maxOccurrences: z
      .number()
      .int()
      .min(1, 'Max occurrences must be at least 1')
      .max(
        MAX_RECURRENCE_OCCURRENCES,
        `Max occurrences must be at most ${MAX_RECURRENCE_OCCURRENCES}`,
      )
      .nullable()
      .optional(),
  })
  .strict()
  .superRefine((data, ctx) => {
    validateScheduleConstraints(data, ctx);
  });

export type RecurrenceRuleInput = z.infer<typeof recurrenceRuleInputSchema>;

export const updateRecurrenceRuleSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(1, 'Title cannot be empty')
      .max(200, 'Title must be at most 200 characters')
      .optional(),
    description: z
      .string()
      .trim()
      .max(2000, 'Description must be at most 2000 characters')
      .nullable()
      .optional(),
    priority: recurrenceTaskPrioritySchema.optional(),
    projectId: projectIdSchema.nullable().optional(),
    tagIds: taskTagIdsSchema.optional(),
    frequency: recurrenceFrequencySchema.optional(),
    interval: z.number().int().min(1).optional(),
    daysOfWeek: z.array(z.number().int().min(0).max(6)).max(7).nullable().optional(),
    dayOfMonth: z.number().int().min(1).max(31).nullable().optional(),
    timeOfDay: timeOfDaySchema.optional(),
    endsAt: recurrenceIsoDateTimeSchema.nullable().optional(),
    maxOccurrences: z.number().int().min(1).max(MAX_RECURRENCE_OCCURRENCES).nullable().optional(),
    active: z.boolean().optional(),
  })
  .strict()
  .superRefine((data, ctx) => {
    validateScheduleConstraints(data, ctx);
    const hasField = Object.values(data).some((val) => val !== undefined);
    if (!hasField) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'At least one field must be provided to update recurrence rule',
      });
    }
  });

export type UpdateRecurrenceRuleInput = z.infer<typeof updateRecurrenceRuleSchema>;

export interface TaskRecurrenceSummaryDto {
  ruleId: string;
  occurrenceIndex: number;
  occurrenceStatus: z.infer<typeof occurrenceStatusSchema>;
  frequency: z.infer<typeof recurrenceFrequencySchema>;
  interval: number;
  daysOfWeek: number[] | null;
  dayOfMonth: number | null;
  timeOfDay: string;
  timezone: string;
  endsAt: string | null;
  maxOccurrences: number | null;
  active: boolean;
}

export interface RecurrenceRuleDto {
  id: string;
  userId: string;
  title: string;
  description: string | null;
  priority: 'LOW' | 'MEDIUM' | 'HIGH';
  projectId: string | null;
  tagIds: string[];
  frequency: z.infer<typeof recurrenceFrequencySchema>;
  interval: number;
  daysOfWeek: number[] | null;
  dayOfMonth: number | null;
  timeOfDay: string;
  timezone: string;
  anchorDate: string;
  endsAt: string | null;
  maxOccurrences: number | null;
  generatedCount: number;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export const recurrenceTagIdArraySchema = z.array(tagIdSchema);
