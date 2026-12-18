import { addCalendarDays, getZonedParts, zonedLocalToUtcDate } from './dates';

export type RecurrenceFrequency = 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'CUSTOM_DAYS';
export type OccurrenceStatus = 'ACTIVE' | 'SKIPPED';

export interface RecurrenceScheduleConfig {
  frequency: RecurrenceFrequency;
  interval: number;
  daysOfWeek?: number[] | null;
  dayOfMonth?: number | null;
  timeOfDay: string;
  timezone: string;
  endsAt?: Date | null;
  maxOccurrences?: number | null;
}

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const SHORT_WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

export function parseTimeOfDay(timeOfDay: string): { hour: number; minute: number } {
  const match = /^(\d{2}):(\d{2})$/.exec(timeOfDay.trim());
  if (!match) {
    throw new Error(`Invalid timeOfDay format: "${timeOfDay}"`);
  }
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) {
    throw new Error(`Invalid timeOfDay value: "${timeOfDay}"`);
  }
  return { hour, minute };
}

export function extractTimeOfDayInZone(date: Date, timeZone: string): string {
  const { hour, minute } = getZonedParts(date, timeZone);
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

export function getDaysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function getWeekdayIndex(year: number, month: number, day: number): number {
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
}

export function addCalendarMonthsClamped(
  year: number,
  month: number,
  dayOfMonth: number,
  offsetMonths: number,
): { year: number; month: number; day: number } {
  const totalZeroBasedMonths = year * 12 + (month - 1) + offsetMonths;
  const targetYear = Math.floor(totalZeroBasedMonths / 12);
  const targetMonth = (totalZeroBasedMonths % 12) + 1;
  const maxDay = getDaysInMonth(targetYear, targetMonth);
  return {
    year: targetYear,
    month: targetMonth,
    day: Math.min(dayOfMonth, maxDay),
  };
}

function getUtcOffsetMs(date: Date, timeZone: string): number {
  const parts = getZonedParts(date, timeZone);
  return (
    Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute) - date.getTime()
  );
}

/**
 * Resolves a local wall-clock `(year, month, day, hour, minute)` in `timeZone` to UTC,
 * explicitly handling DST Spring-forward gaps (shifts forward by the exact gap duration to
 * preserve minutes cleanly) and Fall-back overlaps (chooses the deterministic earlier instant).
 */
export function resolveZonedWallClock(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  timeZone: string,
): Date {
  const candidate = zonedLocalToUtcDate(year, month, day, hour, minute, timeZone);
  const parts = getZonedParts(candidate, timeZone);

  if (
    parts.year === year &&
    parts.month === month &&
    parts.day === day &&
    parts.hour === hour &&
    parts.minute === minute
  ) {
    // On Fall-back overlaps, probe 1 hour earlier so we deterministically select the first occurrence.
    const earlier = new Date(candidate.getTime() - 60 * 60 * 1000);
    const earlierParts = getZonedParts(earlier, timeZone);
    if (
      earlierParts.year === year &&
      earlierParts.month === month &&
      earlierParts.day === day &&
      earlierParts.hour === hour &&
      earlierParts.minute === minute
    ) {
      return earlier;
    }
    return candidate;
  }

  // Nonexistent Spring-forward gap: advance by the day's positive offset jump so wall-clock minutes stay exact.
  const startOffsetMs = getUtcOffsetMs(
    zonedLocalToUtcDate(year, month, day, 0, 0, timeZone),
    timeZone,
  );
  const endOffsetMs = getUtcOffsetMs(
    zonedLocalToUtcDate(year, month, day, 23, 59, timeZone),
    timeZone,
  );
  const gapMs = endOffsetMs - startOffsetMs;
  if (gapMs > 0) {
    return new Date(Date.UTC(year, month - 1, day, hour, minute) - endOffsetMs + gapMs);
  }

  return candidate;
}

export function normalizeDaysOfWeek(
  daysOfWeek: number[] | null | undefined,
  fallbackWeekday: number,
): number[] {
  const unique = Array.from(
    new Set((daysOfWeek ?? []).filter((day) => Number.isInteger(day) && day >= 0 && day <= 6)),
  ).sort((a, b) => a - b);

  return unique.length > 0 ? unique : [fallbackWeekday];
}

function dayEpochMs(year: number, month: number, day: number): number {
  return Date.UTC(year, month - 1, day);
}

/**
 * Computes the next scheduled UTC due date strictly after `max(currentDueDate, now)`
 * while preserving the rule's canonical local wall-clock `timeOfDay` in `timezone`.
 * Returns `null` when `maxOccurrences` or `endsAt` bounds prohibit spawning `nextOccurrenceIndex`.
 */
export function computeNextDueDate(
  config: RecurrenceScheduleConfig,
  currentDueDate: Date,
  now: Date = new Date(),
  nextOccurrenceIndex?: number,
): Date | null {
  if (
    nextOccurrenceIndex !== undefined &&
    config.maxOccurrences !== null &&
    config.maxOccurrences !== undefined &&
    nextOccurrenceIndex > config.maxOccurrences
  ) {
    return null;
  }

  const interval = Math.max(1, Math.trunc(config.interval));
  const { hour, minute } = parseTimeOfDay(config.timeOfDay);
  const anchor = currentDueDate.getTime() >= now.getTime() ? currentDueDate : now;
  const dueParts = getZonedParts(currentDueDate, config.timezone);
  const anchorParts = getZonedParts(anchor, config.timezone);

  let nextDue: Date;

  if (config.frequency === 'DAILY' || config.frequency === 'CUSTOM_DAYS') {
    const dueDayMs = dayEpochMs(dueParts.year, dueParts.month, dueParts.day);
    const anchorDayMs = dayEpochMs(anchorParts.year, anchorParts.month, anchorParts.day);
    const diffDays = Math.max(0, Math.round((anchorDayMs - dueDayMs) / MS_PER_DAY));
    let step = Math.max(1, Math.floor(diffDays / interval));

    // When missed across day boundaries before or after wall-clock time, move from anchor calendar day if needed.
    let targetDate = addCalendarDays(dueParts.year, dueParts.month, dueParts.day, step * interval);
    let candidate = resolveZonedWallClock(
      targetDate.year,
      targetDate.month,
      targetDate.day,
      hour,
      minute,
      config.timezone,
    );

    while (candidate.getTime() <= anchor.getTime()) {
      step += 1;
      targetDate = addCalendarDays(dueParts.year, dueParts.month, dueParts.day, step * interval);
      candidate = resolveZonedWallClock(
        targetDate.year,
        targetDate.month,
        targetDate.day,
        hour,
        minute,
        config.timezone,
      );
    }

    nextDue = candidate;
  } else if (config.frequency === 'WEEKLY') {
    const dueDow = getWeekdayIndex(dueParts.year, dueParts.month, dueParts.day);
    const targetDays = normalizeDaysOfWeek(config.daysOfWeek, dueDow);

    const dueWeekSunday = addCalendarDays(dueParts.year, dueParts.month, dueParts.day, -dueDow);
    const anchorDow = getWeekdayIndex(anchorParts.year, anchorParts.month, anchorParts.day);
    const anchorWeekSunday = addCalendarDays(
      anchorParts.year,
      anchorParts.month,
      anchorParts.day,
      -anchorDow,
    );

    const weekDiff = Math.max(
      0,
      Math.round(
        (dayEpochMs(anchorWeekSunday.year, anchorWeekSunday.month, anchorWeekSunday.day) -
          dayEpochMs(dueWeekSunday.year, dueWeekSunday.month, dueWeekSunday.day)) /
          (7 * MS_PER_DAY),
      ),
    );

    let weekBlockIndex = Math.floor(weekDiff / interval);
    let found: Date | null = null;

    while (!found) {
      const weekSunday = addCalendarDays(
        dueWeekSunday.year,
        dueWeekSunday.month,
        dueWeekSunday.day,
        weekBlockIndex * interval * 7,
      );

      for (const dow of targetDays) {
        const slot = addCalendarDays(weekSunday.year, weekSunday.month, weekSunday.day, dow);
        const candidate = resolveZonedWallClock(
          slot.year,
          slot.month,
          slot.day,
          hour,
          minute,
          config.timezone,
        );
        if (candidate.getTime() > anchor.getTime()) {
          found = candidate;
          break;
        }
      }

      weekBlockIndex += 1;
    }

    nextDue = found;
  } else {
    const targetDay = config.dayOfMonth ?? dueParts.day;
    const monthsDiff =
      (anchorParts.year - dueParts.year) * 12 + (anchorParts.month - dueParts.month);
    let step = Math.max(1, Math.floor(Math.max(1, monthsDiff) / interval));

    let target = addCalendarMonthsClamped(
      dueParts.year,
      dueParts.month,
      targetDay,
      step * interval,
    );
    let candidate = resolveZonedWallClock(
      target.year,
      target.month,
      target.day,
      hour,
      minute,
      config.timezone,
    );

    while (candidate.getTime() <= anchor.getTime()) {
      step += 1;
      target = addCalendarMonthsClamped(dueParts.year, dueParts.month, targetDay, step * interval);
      candidate = resolveZonedWallClock(
        target.year,
        target.month,
        target.day,
        hour,
        minute,
        config.timezone,
      );
    }

    nextDue = candidate;
  }

  if (config.endsAt && nextDue.getTime() > config.endsAt.getTime()) {
    return null;
  }

  return nextDue;
}

export function formatRecurrenceSummary(
  config: Pick<
    RecurrenceScheduleConfig,
    'frequency' | 'interval' | 'daysOfWeek' | 'dayOfMonth' | 'timeOfDay'
  >,
): string {
  const interval = Math.max(1, Math.trunc(config.interval));

  switch (config.frequency) {
    case 'DAILY':
      return interval === 1 ? 'Daily' : `Every ${interval} days`;
    case 'CUSTOM_DAYS':
      return interval === 1 ? 'Every day' : `Every ${interval} days`;
    case 'WEEKLY': {
      const days = (config.daysOfWeek ?? [])
        .filter((d) => d >= 0 && d <= 6)
        .sort((a, b) => a - b)
        .map((d) => SHORT_WEEKDAYS[d])
        .filter(Boolean);
      const prefix = interval === 1 ? 'Weekly' : `Every ${interval} weeks`;
      return days.length > 0 ? `${prefix} · ${days.join(', ')}` : prefix;
    }
    case 'MONTHLY': {
      const prefix = interval === 1 ? 'Monthly' : `Every ${interval} months`;
      return config.dayOfMonth ? `${prefix} · Day ${config.dayOfMonth}` : prefix;
    }
  }
}
