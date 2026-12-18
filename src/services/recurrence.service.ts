import type { RecurrenceRuleRow } from '@/db/schema';
import { nowUtc } from '@/lib/dates';
import { NotFoundError, ValidationError } from '@/lib/errors';
import { recurrenceRepository } from '@/repositories/recurrence.repository';
import { MAX_TAGS_PER_TASK } from '@/validation/organization.schema';
import type { RecurrenceRuleDto, UpdateRecurrenceRuleInput } from '@/validation/recurrence.schema';

export function toRecurrenceRuleDto(row: RecurrenceRuleRow): RecurrenceRuleDto {
  return {
    id: row.id,
    userId: row.userId,
    title: row.title,
    description: row.description ?? null,
    priority: row.priority,
    projectId: row.projectId ?? null,
    tagIds: row.tagIds ?? [],
    frequency: row.frequency,
    interval: row.interval,
    daysOfWeek: row.daysOfWeek ?? null,
    dayOfMonth: row.dayOfMonth ?? null,
    timeOfDay: row.timeOfDay,
    timezone: row.timezone,
    anchorDate: row.anchorDate.toISOString(),
    endsAt: row.endsAt ? row.endsAt.toISOString() : null,
    maxOccurrences: row.maxOccurrences ?? null,
    generatedCount: row.generatedCount,
    active: row.active,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export const recurrenceService = {
  async list(userId: string): Promise<RecurrenceRuleDto[]> {
    const rows = await recurrenceRepository.list(userId);
    return rows.map(toRecurrenceRuleDto);
  },

  async update(
    userId: string,
    id: string,
    input: UpdateRecurrenceRuleInput,
    now: Date = nowUtc(),
  ): Promise<RecurrenceRuleDto> {
    if (input.tagIds && input.tagIds.length > MAX_TAGS_PER_TASK) {
      throw new ValidationError(`A task can have at most ${MAX_TAGS_PER_TASK} tags`);
    }

    const result = await recurrenceRepository.update(userId, id, input, now);
    if (result.status === 'not_found') {
      throw new NotFoundError('Recurrence rule not found');
    }
    if (result.status === 'project_not_found') {
      throw new NotFoundError('Project not found');
    }
    if (result.status === 'tag_not_found') {
      throw new NotFoundError('One or more tags were not found');
    }
    if (result.status === 'invalid_interval') {
      throw new ValidationError(result.message);
    }

    return toRecurrenceRuleDto(result.rule);
  },

  async stop(userId: string, id: string, now: Date = nowUtc()): Promise<void> {
    const stopped = await recurrenceRepository.stop(userId, id, now);
    if (!stopped) {
      throw new NotFoundError('Recurrence rule not found');
    }
  },
};
