import { afterEach, describe, expect, it, vi } from 'vitest';
import type { RecurrenceRuleRow } from '@/db/schema';
import { getZonedParts } from '@/lib/dates';
import { NotFoundError, ValidationError } from '@/lib/errors';
import {
  addCalendarMonthsClamped,
  computeNextDueDate,
  extractTimeOfDayInZone,
  formatRecurrenceSummary,
  parseTimeOfDay,
  resolveZonedWallClock,
} from '@/lib/recurrence';
import { recurrenceRepository } from '@/repositories/recurrence.repository';
import { recurrenceService } from '@/services/recurrence.service';
import {
  recurrenceRuleInputSchema,
  updateRecurrenceRuleSchema,
} from '@/validation/recurrence.schema';
import { createTaskSchema, updateTaskSchema } from '@/validation/task.schema';

describe('WP-1B-07 pure recurrence engine (FR-EXT-006, PO-1B-07-08-DEC-03)', () => {
  it('computes DAILY and CUSTOM_DAYS intervals preserving canonical local wall-clock time in APP_TIMEZONE', () => {
    const due = new Date('2026-12-10T03:30:00.000Z'); // 09:00 Asia/Kolkata
    const nextDaily = computeNextDueDate(
      {
        frequency: 'DAILY',
        interval: 1,
        timeOfDay: '09:00',
        timezone: 'Asia/Kolkata',
      },
      due,
      new Date('2026-12-10T05:00:00.000Z'), // 10:30 IST on due date
    );
    expect(nextDaily?.toISOString()).toBe('2026-12-11T03:30:00.000Z');

    // Missed occurrence: due Dec 10 09:00, completed Dec 15 19:45 IST -> advances from max(due, now) while keeping 09:00 IST
    const missedNext = computeNextDueDate(
      {
        frequency: 'CUSTOM_DAYS',
        interval: 4,
        timeOfDay: '09:00',
        timezone: 'Asia/Kolkata',
      },
      due,
      new Date('2026-12-15T14:15:00.000Z'), // Dec 15 19:45 IST
    );
    expect(missedNext).not.toBeNull();
    const parts = getZonedParts(missedNext!, 'Asia/Kolkata');
    expect(parts).toEqual({ year: 2026, month: 12, day: 18, hour: 9, minute: 0 });
  });

  it('computes WEEKLY multi-weekday schedules including wraparound and interval > 1', () => {
    // 2026-12-07 is Monday (dow = 1), 09:00 IST
    const monDue = new Date('2026-12-07T03:30:00.000Z');
    // Mon & Wed (1, 3) every 2 weeks
    const wedNext = computeNextDueDate(
      {
        frequency: 'WEEKLY',
        interval: 2,
        daysOfWeek: [3, 1],
        timeOfDay: '09:00',
        timezone: 'Asia/Kolkata',
      },
      monDue,
      new Date('2026-12-07T04:00:00.000Z'),
    );
    expect(getZonedParts(wedNext!, 'Asia/Kolkata')).toEqual({
      year: 2026,
      month: 12,
      day: 9,
      hour: 9,
      minute: 0,
    });

    // Completing Wed Dec 9 skips off-interval week and lands on Mon Dec 21
    const monTwoWeeksNext = computeNextDueDate(
      {
        frequency: 'WEEKLY',
        interval: 2,
        daysOfWeek: [1, 3],
        timeOfDay: '09:00',
        timezone: 'Asia/Kolkata',
      },
      wedNext!,
      new Date('2026-12-09T04:00:00.000Z'),
    );
    expect(getZonedParts(monTwoWeeksNext!, 'Asia/Kolkata')).toEqual({
      year: 2026,
      month: 12,
      day: 21,
      hour: 9,
      minute: 0,
    });
  });

  it('handles MONTHLY day 31 short-month clamping across non-leap and leap Feb', () => {
    // Non-leap 2025: Jan 31 -> Feb 28 -> Mar 31 -> Apr 30 -> May 31
    expect(addCalendarMonthsClamped(2025, 1, 31, 1)).toEqual({ year: 2025, month: 2, day: 28 });
    expect(addCalendarMonthsClamped(2024, 1, 31, 1)).toEqual({ year: 2024, month: 2, day: 29 });

    const janDue = resolveZonedWallClock(2024, 1, 31, 10, 15, 'Asia/Kolkata');
    const febDue = computeNextDueDate(
      {
        frequency: 'MONTHLY',
        interval: 1,
        dayOfMonth: 31,
        timeOfDay: '10:15',
        timezone: 'Asia/Kolkata',
      },
      janDue,
      janDue,
    );
    expect(getZonedParts(febDue!, 'Asia/Kolkata')).toEqual({
      year: 2024,
      month: 2,
      day: 29,
      hour: 10,
      minute: 15,
    });

    const marDue = computeNextDueDate(
      {
        frequency: 'MONTHLY',
        interval: 1,
        dayOfMonth: 31,
        timeOfDay: '10:15',
        timezone: 'Asia/Kolkata',
      },
      febDue!,
      febDue!,
    );
    expect(getZonedParts(marDue!, 'Asia/Kolkata')).toEqual({
      year: 2024,
      month: 3,
      day: 31,
      hour: 10,
      minute: 15,
    });
  });

  it('preserves local wall-clock time across DST Spring-forward (23h) and Fall-back (25h) plus gaps/overlaps', () => {
    // America/New_York springs forward 2026-03-08 (02:00 -> 03:00) and falls back 2026-11-01 (02:00 -> 01:00)
    const beforeSpring = resolveZonedWallClock(2026, 3, 7, 9, 0, 'America/New_York');
    const afterSpring = computeNextDueDate(
      {
        frequency: 'DAILY',
        interval: 1,
        timeOfDay: '09:00',
        timezone: 'America/New_York',
      },
      beforeSpring,
      beforeSpring,
    );
    expect(getZonedParts(afterSpring!, 'America/New_York')).toEqual({
      year: 2026,
      month: 3,
      day: 8,
      hour: 9,
      minute: 0,
    });
    expect(afterSpring!.getTime() - beforeSpring.getTime()).toBe(23 * 60 * 60 * 1000);

    const beforeFall = resolveZonedWallClock(2026, 10, 31, 9, 0, 'America/New_York');
    const afterFall = computeNextDueDate(
      {
        frequency: 'DAILY',
        interval: 1,
        timeOfDay: '09:00',
        timezone: 'America/New_York',
      },
      beforeFall,
      beforeFall,
    );
    expect(getZonedParts(afterFall!, 'America/New_York')).toEqual({
      year: 2026,
      month: 11,
      day: 1,
      hour: 9,
      minute: 0,
    });
    expect(afterFall!.getTime() - beforeFall.getTime()).toBe(25 * 60 * 60 * 1000);

    // Nonexistent Spring-forward gap in Europe/London (2026-03-29 01:30 jumps 01:00 -> 02:00)
    const londonGap = resolveZonedWallClock(2026, 3, 29, 1, 30, 'Europe/London');
    expect(getZonedParts(londonGap, 'Europe/London')).toEqual({
      year: 2026,
      month: 3,
      day: 29,
      hour: 2,
      minute: 30,
    });

    // Ambiguous Fall-back overlap in America/New_York (2026-11-01 01:30 occurs twice: EDT then EST) -> selects first (EDT = 05:30Z)
    const nyOverlap = resolveZonedWallClock(2026, 11, 1, 1, 30, 'America/New_York');
    expect(nyOverlap.toISOString()).toBe('2026-11-01T05:30:00.000Z');
  });

  it('respects maxOccurrences and endsAt limits and formats recurrence summaries', () => {
    const due = new Date('2026-12-17T03:30:00.000Z');

    expect(
      computeNextDueDate(
        {
          frequency: 'DAILY',
          interval: 1,
          timeOfDay: '09:00',
          timezone: 'Asia/Kolkata',
          maxOccurrences: 3,
        },
        due,
        due,
        4,
      ),
    ).toBeNull();

    expect(
      computeNextDueDate(
        {
          frequency: 'DAILY',
          interval: 1,
          timeOfDay: '09:00',
          timezone: 'Asia/Kolkata',
          endsAt: new Date('2026-12-17T18:29:59.999Z'),
        },
        due,
        due,
        2,
      ),
    ).toBeNull();

    expect(extractTimeOfDayInZone(due, 'Asia/Kolkata')).toBe('09:00');
    expect(parseTimeOfDay('23:59')).toEqual({ hour: 23, minute: 59 });
    expect(() => parseTimeOfDay('25:00')).toThrow();
    expect(
      formatRecurrenceSummary({
        frequency: 'WEEKLY',
        interval: 2,
        daysOfWeek: [3, 1],
        dayOfMonth: null,
        timeOfDay: '09:00',
      }),
    ).toBe('Every 2 weeks · Mon, Wed');
    expect(
      formatRecurrenceSummary({
        frequency: 'MONTHLY',
        interval: 1,
        daysOfWeek: null,
        dayOfMonth: 31,
        timeOfDay: '09:00',
      }),
    ).toBe('Monthly · Day 31');
  });

  it('validates recurrence schemas and recurrenceService error mapping', async () => {
    // Rejects undated recurring task
    const undated = createTaskSchema.safeParse({
      title: 'Weekly standup',
      priority: 'MEDIUM',
      recurrence: { frequency: 'WEEKLY', interval: 1, daysOfWeek: [1] },
    });
    expect(undated.success).toBe(false);

    // Rejects weekly interval > 52, monthly > 24, empty daysOfWeek, empty patch
    expect(
      recurrenceRuleInputSchema.safeParse({ frequency: 'WEEKLY', interval: 53, daysOfWeek: [1] })
        .success,
    ).toBe(false);
    expect(
      recurrenceRuleInputSchema.safeParse({ frequency: 'WEEKLY', interval: 1, daysOfWeek: [] })
        .success,
    ).toBe(false);
    expect(
      recurrenceRuleInputSchema.safeParse({ frequency: 'MONTHLY', interval: 25 }).success,
    ).toBe(false);
    expect(updateRecurrenceRuleSchema.safeParse({}).success).toBe(false);
    expect(
      updateTaskSchema.safeParse({
        recurrence: { frequency: 'DAILY', interval: 1 },
        dueDate: null,
      }).success,
    ).toBe(false);

    const ruleRow: RecurrenceRuleRow = {
      id: '123e4567-e89b-42d3-a456-426614174500',
      userId: 'local-user',
      title: 'Daily Walk',
      description: null,
      priority: 'LOW',
      projectId: null,
      tagIds: [],
      frequency: 'DAILY',
      interval: 1,
      daysOfWeek: null,
      dayOfMonth: null,
      timeOfDay: '07:30',
      timezone: 'Asia/Kolkata',
      anchorDate: new Date('2026-12-17T02:00:00.000Z'),
      endsAt: null,
      maxOccurrences: null,
      generatedCount: 1,
      active: true,
      createdAt: new Date('2026-12-17T02:00:00.000Z'),
      updatedAt: new Date('2026-12-17T02:00:00.000Z'),
    };

    vi.spyOn(recurrenceRepository, 'list').mockResolvedValueOnce([ruleRow]);
    const rules = await recurrenceService.list('local-user');
    expect(rules).toHaveLength(1);
    expect(rules[0]?.frequency).toBe('DAILY');

    vi.spyOn(recurrenceRepository, 'update')
      .mockResolvedValueOnce({ status: 'updated', rule: { ...ruleRow, active: false } })
      .mockResolvedValueOnce({ status: 'not_found' })
      .mockResolvedValueOnce({ status: 'project_not_found' })
      .mockResolvedValueOnce({ status: 'tag_not_found' })
      .mockResolvedValueOnce({ status: 'invalid_interval', message: 'Monthly interval max 24' });

    expect(
      (await recurrenceService.update('local-user', ruleRow.id, { active: false })).active,
    ).toBe(false);
    await expect(
      recurrenceService.update('other-user', ruleRow.id, { active: false }),
    ).rejects.toBeInstanceOf(NotFoundError);
    await expect(
      recurrenceService.update('local-user', ruleRow.id, { projectId: 'p1' }),
    ).rejects.toBeInstanceOf(NotFoundError);
    await expect(
      recurrenceService.update('local-user', ruleRow.id, { tagIds: ['t1'] }),
    ).rejects.toBeInstanceOf(NotFoundError);
    await expect(
      recurrenceService.update('local-user', ruleRow.id, { interval: 50 }),
    ).rejects.toBeInstanceOf(ValidationError);

    vi.spyOn(recurrenceRepository, 'stop').mockResolvedValueOnce(true).mockResolvedValueOnce(false);
    await expect(recurrenceService.stop('local-user', ruleRow.id)).resolves.toBeUndefined();
    await expect(recurrenceService.stop('other-user', ruleRow.id)).rejects.toBeInstanceOf(
      NotFoundError,
    );
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});
