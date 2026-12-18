export type TimePeriod = 'morning' | 'afternoon' | 'evening' | 'night';

export interface TimePeriodMetadata {
  period: TimePeriod;
  label: string;
  rangeLabel: string;
  greeting: string;
  emoji: string;
  supportingText: string;
}

const PERIOD_METADATA: Record<TimePeriod, TimePeriodMetadata> = {
  morning: {
    period: 'morning',
    label: 'Morning',
    rangeLabel: '06:00 – 11:00',
    greeting: 'Good Morning',
    emoji: '☀️',
    supportingText: 'A fresh start to your day.',
  },
  afternoon: {
    period: 'afternoon',
    label: 'Afternoon',
    rangeLabel: '11:00 – 16:00',
    greeting: 'Good Afternoon',
    emoji: '☁️',
    supportingText: 'Stay focused. Keep creating.',
  },
  evening: {
    period: 'evening',
    label: 'Evening',
    rangeLabel: '16:00 – 19:00',
    greeting: 'Good Evening',
    emoji: '🌇',
    supportingText: 'Slow down and recharge.',
  },
  night: {
    period: 'night',
    label: 'Night',
    rangeLabel: '19:00 – 06:00',
    greeting: 'Good Night',
    emoji: '🌙',
    supportingText: 'A quieter space for deeper thoughts.',
  },
};

export function nowUtc(): Date {
  return new Date();
}

export const TRASH_RETENTION_DAYS = 30;
const MS_PER_DAY = 24 * 60 * 60 * 1000;
export const TRASH_RETENTION_MS = TRASH_RETENTION_DAYS * MS_PER_DAY;

export function getTrashCutoffDate(now: Date = new Date()): Date {
  return new Date(now.getTime() - TRASH_RETENTION_MS);
}

export function getTrashExpiresAt(deletedAt: Date): Date {
  return new Date(deletedAt.getTime() + TRASH_RETENTION_MS);
}

export function isWithinTrashRetention(deletedAt: Date, now: Date = new Date()): boolean {
  return deletedAt.getTime() > getTrashCutoffDate(now).getTime();
}

export function getTrashDaysRemaining(deletedAt: Date, now: Date = new Date()): number {
  const remainingMs = getTrashExpiresAt(deletedAt).getTime() - now.getTime();
  if (remainingMs <= 0) {
    return 0;
  }
  return Math.ceil(remainingMs / MS_PER_DAY);
}

export function formatDateInTimeZone(date: Date, timeZone: string): string {
  return new Intl.DateTimeFormat('en-IN', {
    timeZone,
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
    timeZoneName: 'short',
  }).format(date);
}

export function getHourInTimeZone(date: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    hour: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  const hourPart = parts.find((part) => part.type === 'hour')?.value ?? '0';
  return Number.parseInt(hourPart, 10);
}

export function getTimePeriod(date: Date, timeZone: string): TimePeriod {
  const hour = getHourInTimeZone(date, timeZone);
  if (hour >= 6 && hour <= 10) {
    return 'morning';
  }
  if (hour >= 11 && hour <= 15) {
    return 'afternoon';
  }
  if (hour >= 16 && hour <= 18) {
    return 'evening';
  }
  return 'night';
}

export function getTimePeriodMetadata(period: TimePeriod): TimePeriodMetadata {
  return PERIOD_METADATA[period];
}

export function isValidTimePeriod(value: string | undefined): value is TimePeriod {
  return value === 'morning' || value === 'afternoon' || value === 'evening' || value === 'night';
}

export function isTaskOverdue(
  dueDate: string | Date | null,
  completed: boolean,
  now: Date = new Date(),
): boolean {
  if (completed || !dueDate) {
    return false;
  }
  const due = dueDate instanceof Date ? dueDate : new Date(dueDate);
  if (Number.isNaN(due.getTime())) {
    return false;
  }
  return due.getTime() < now.getTime();
}

export function formatTaskDueTime(isoOrDate: string | Date, timeZone: string): string {
  const date = isoOrDate instanceof Date ? isoOrDate : new Date(isoOrDate);
  if (Number.isNaN(date.getTime())) {
    return '';
  }
  return new Intl.DateTimeFormat('en-IN', {
    timeZone,
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).format(date);
}

export function formatTaskDueDateTime(isoOrDate: string | Date, timeZone: string): string {
  const date = isoOrDate instanceof Date ? isoOrDate : new Date(isoOrDate);
  if (Number.isNaN(date.getTime())) {
    return '';
  }
  return new Intl.DateTimeFormat('en-IN', {
    timeZone,
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).format(date);
}

export interface ZonedDateParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
}

export interface ZonedDayBounds {
  dateKey: string;
  start: Date;
  endExclusive: Date;
}

export interface UpcomingWindowBounds {
  todayDateKey: string;
  startDateKey: string;
  endDateKey: string;
  start: Date;
  endExclusive: Date;
  dayKeys: string[];
}

export function getZonedParts(date: Date, timeZone: string): ZonedDateParts {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);

  const read = (type: Intl.DateTimeFormatPartTypes) =>
    Number.parseInt(parts.find((p) => p.type === type)?.value ?? '0', 10);

  return {
    year: read('year'),
    month: read('month'),
    day: read('day'),
    hour: read('hour'),
    minute: read('minute'),
  };
}

function padTwo(value: number): string {
  return String(value).padStart(2, '0');
}

function formatDateKey(year: number, month: number, day: number): string {
  return `${year}-${padTwo(month)}-${padTwo(day)}`;
}

function parseDateKey(value: string): { year: number; month: number; day: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (!match) {
    return null;
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const check = new Date(Date.UTC(year, month - 1, day));
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null;
  }
  return { year, month, day };
}

export function addCalendarDays(
  year: number,
  month: number,
  day: number,
  offsetDays: number,
): { year: number; month: number; day: number } {
  const shifted = new Date(Date.UTC(year, month - 1, day + offsetDays));
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
    day: shifted.getUTCDate(),
  };
}

export function zonedLocalToUtcDate(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  timeZone: string,
): Date {
  const targetUtcMs = Date.UTC(year, month - 1, day, hour, minute);
  let candidate = new Date(targetUtcMs);

  for (let i = 0; i < 3; i += 1) {
    const zoned = getZonedParts(candidate, timeZone);
    const zonedAsUtcMs = Date.UTC(zoned.year, zoned.month - 1, zoned.day, zoned.hour, zoned.minute);
    const diffMs = targetUtcMs - zonedAsUtcMs;
    if (diffMs === 0) {
      break;
    }
    candidate = new Date(candidate.getTime() + diffMs);
  }

  return candidate;
}

export function getZonedDateKey(isoOrDate: string | Date, timeZone: string): string {
  const date = isoOrDate instanceof Date ? isoOrDate : new Date(isoOrDate);
  const { year, month, day } = getZonedParts(date, timeZone);
  return formatDateKey(year, month, day);
}

export function getZonedDayBounds(dateOrKey: Date | string, timeZone: string): ZonedDayBounds {
  const parsedKey = typeof dateOrKey === 'string' ? parseDateKey(dateOrKey) : null;
  const { year, month, day } = parsedKey
    ? parsedKey
    : getZonedParts(dateOrKey instanceof Date ? dateOrKey : new Date(dateOrKey), timeZone);

  const next = addCalendarDays(year, month, day, 1);
  return {
    dateKey: formatDateKey(year, month, day),
    start: zonedLocalToUtcDate(year, month, day, 0, 0, timeZone),
    endExclusive: zonedLocalToUtcDate(next.year, next.month, next.day, 0, 0, timeZone),
  };
}

export function getUpcomingWindowBounds(
  now: Date,
  timeZone: string,
  days: number = 14,
): UpcomingWindowBounds {
  const { year, month, day } = getZonedParts(now, timeZone);
  const todayDateKey = formatDateKey(year, month, day);
  const tomorrow = addCalendarDays(year, month, day, 1);
  const endInclusive = addCalendarDays(year, month, day, days);
  const afterEnd = addCalendarDays(year, month, day, days + 1);

  const dayKeys: string[] = [];
  for (let offset = 1; offset <= days; offset += 1) {
    const stepped = addCalendarDays(year, month, day, offset);
    dayKeys.push(formatDateKey(stepped.year, stepped.month, stepped.day));
  }

  return {
    todayDateKey,
    startDateKey: formatDateKey(tomorrow.year, tomorrow.month, tomorrow.day),
    endDateKey: formatDateKey(endInclusive.year, endInclusive.month, endInclusive.day),
    start: zonedLocalToUtcDate(tomorrow.year, tomorrow.month, tomorrow.day, 0, 0, timeZone),
    endExclusive: zonedLocalToUtcDate(afterEnd.year, afterEnd.month, afterEnd.day, 0, 0, timeZone),
    dayKeys,
  };
}

export function getZonedFilterBounds(
  dueAfterDate: string | undefined,
  dueBeforeDate: string | undefined,
  timeZone: string,
): { dueAfter?: string; dueBefore?: string } {
  const result: { dueAfter?: string; dueBefore?: string } = {};

  if (dueAfterDate && parseDateKey(dueAfterDate)) {
    result.dueAfter = getZonedDayBounds(dueAfterDate, timeZone).start.toISOString();
  }

  if (dueBeforeDate && parseDateKey(dueBeforeDate)) {
    const { endExclusive } = getZonedDayBounds(dueBeforeDate, timeZone);
    result.dueBefore = new Date(endExclusive.getTime() - 1).toISOString();
  }

  return result;
}

export function formatUpcomingDayLabel(
  dateKey: string,
  todayDateKey: string,
  timeZone: string,
): string {
  const parsed = parseDateKey(dateKey);
  if (!parsed) {
    return dateKey;
  }

  const todayParsed = parseDateKey(todayDateKey);
  const tomorrowKey = todayParsed
    ? (() => {
        const next = addCalendarDays(todayParsed.year, todayParsed.month, todayParsed.day, 1);
        return formatDateKey(next.year, next.month, next.day);
      })()
    : null;

  const noonUtc = zonedLocalToUtcDate(parsed.year, parsed.month, parsed.day, 12, 0, timeZone);
  const formatted = new Intl.DateTimeFormat('en-US', {
    timeZone,
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  }).format(noonUtc);

  return tomorrowKey === dateKey ? `Tomorrow — ${formatted}` : formatted;
}

export function toDateTimeLocalInput(isoOrDate: string | Date | null, timeZone: string): string {
  if (!isoOrDate) {
    return '';
  }
  const date = isoOrDate instanceof Date ? isoOrDate : new Date(isoOrDate);
  if (Number.isNaN(date.getTime())) {
    return '';
  }
  const { year, month, day, hour, minute } = getZonedParts(date, timeZone);
  return `${year}-${padTwo(month)}-${padTwo(day)}T${padTwo(hour)}:${padTwo(minute)}`;
}

export function fromDateTimeLocalInput(value: string, timeZone: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) {
    return null;
  }
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(trimmed);
  if (!match) {
    return null;
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);

  return zonedLocalToUtcDate(year, month, day, hour, minute, timeZone).toISOString();
}

export const CALENDAR_WEEKDAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;
export type CalendarViewMode = 'month' | 'week' | 'agenda';

export interface CalendarGridBounds {
  mode: CalendarViewMode;
  anchorDateKey: string;
  startDateKey: string;
  endDateKey: string;
  start: Date;
  endExclusive: Date;
  dueAfter: string;
  dueBefore: string;
  dayKeys: string[];
  monthYear: number;
  month: number;
}

function getCalendarDaysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function getUtcWeekday(year: number, month: number, day: number): number {
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
}

function resolveAnchorParts(
  anchorDateOrKey: Date | string,
  timeZone: string,
): { year: number; month: number; day: number } {
  const parsed = typeof anchorDateOrKey === 'string' ? parseDateKey(anchorDateOrKey) : null;
  if (parsed) {
    return parsed;
  }
  const date = anchorDateOrKey instanceof Date ? anchorDateOrKey : new Date(anchorDateOrKey);
  const { year, month, day } = getZonedParts(date, timeZone);
  return { year, month, day };
}

/**
 * Computes bounded APP_TIMEZONE grid bounds (`<= 42` days) for Calendar Month, Week, and Mobile Agenda views.
 * Uses pure calendar arithmetic so DST transitions never shift day cells across UTC midnight.
 */
export function buildCalendarGridBounds(
  anchorDateOrKey: Date | string,
  mode: CalendarViewMode,
  timeZone: string,
): CalendarGridBounds {
  const anchor = resolveAnchorParts(anchorDateOrKey, timeZone);
  const anchorDateKey = formatDateKey(anchor.year, anchor.month, anchor.day);

  const dayKeys: string[] = [];
  if (mode === 'week') {
    const dow = getUtcWeekday(anchor.year, anchor.month, anchor.day);
    const sunday = addCalendarDays(anchor.year, anchor.month, anchor.day, -dow);
    for (let i = 0; i < 7; i += 1) {
      const cell = addCalendarDays(sunday.year, sunday.month, sunday.day, i);
      dayKeys.push(formatDateKey(cell.year, cell.month, cell.day));
    }
  } else {
    const firstDow = getUtcWeekday(anchor.year, anchor.month, 1);
    const daysInMonth = getCalendarDaysInMonth(anchor.year, anchor.month);
    const totalCells = Math.min(42, Math.ceil((firstDow + daysInMonth) / 7) * 7);
    const gridStart = addCalendarDays(anchor.year, anchor.month, 1, -firstDow);
    for (let i = 0; i < totalCells; i += 1) {
      const cell = addCalendarDays(gridStart.year, gridStart.month, gridStart.day, i);
      dayKeys.push(formatDateKey(cell.year, cell.month, cell.day));
    }
  }

  const startDateKey = dayKeys[0] ?? anchorDateKey;
  const endDateKey = dayKeys[dayKeys.length - 1] ?? anchorDateKey;
  const startBounds = getZonedDayBounds(startDateKey, timeZone);
  const endBounds = getZonedDayBounds(endDateKey, timeZone);

  return {
    mode,
    anchorDateKey,
    startDateKey,
    endDateKey,
    start: startBounds.start,
    endExclusive: endBounds.endExclusive,
    dueAfter: startBounds.start.toISOString(),
    dueBefore: new Date(endBounds.endExclusive.getTime() - 1).toISOString(),
    dayKeys,
    monthYear: anchor.year,
    month: anchor.month,
  };
}

export function stepCalendarAnchor(
  anchorDateKey: string,
  mode: CalendarViewMode,
  delta: -1 | 1,
): string {
  const parsed = parseDateKey(anchorDateKey);
  if (!parsed) {
    return anchorDateKey;
  }
  if (mode === 'week') {
    const shifted = addCalendarDays(parsed.year, parsed.month, parsed.day, delta * 7);
    return formatDateKey(shifted.year, shifted.month, shifted.day);
  }
  const totalZeroMonths = parsed.year * 12 + (parsed.month - 1) + delta;
  const targetYear = Math.floor(totalZeroMonths / 12);
  const targetMonth = (totalZeroMonths % 12) + 1;
  const clampedDay = Math.min(parsed.day, getCalendarDaysInMonth(targetYear, targetMonth));
  return formatDateKey(targetYear, targetMonth, clampedDay);
}

export function formatCalendarHeading(bounds: CalendarGridBounds, timeZone: string): string {
  if (bounds.mode === 'week') {
    const startParts = parseDateKey(bounds.startDateKey);
    const endParts = parseDateKey(bounds.endDateKey);
    if (startParts && endParts) {
      const startNoon = zonedLocalToUtcDate(
        startParts.year,
        startParts.month,
        startParts.day,
        12,
        0,
        timeZone,
      );
      const endNoon = zonedLocalToUtcDate(
        endParts.year,
        endParts.month,
        endParts.day,
        12,
        0,
        timeZone,
      );
      const startFmt = new Intl.DateTimeFormat('en-US', {
        timeZone,
        month: 'short',
        day: 'numeric',
      }).format(startNoon);
      const endFmt = new Intl.DateTimeFormat('en-US', {
        timeZone,
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      }).format(endNoon);
      return `${startFmt} – ${endFmt}`;
    }
  }
  const monthNoon = zonedLocalToUtcDate(bounds.monthYear, bounds.month, 15, 12, 0, timeZone);
  return new Intl.DateTimeFormat('en-US', {
    timeZone,
    month: 'long',
    year: 'numeric',
  }).format(monthNoon);
}

export function formatCalendarDayHeader(dateKey: string, timeZone: string): string {
  const parsed = parseDateKey(dateKey);
  if (!parsed) {
    return dateKey;
  }
  const noonUtc = zonedLocalToUtcDate(parsed.year, parsed.month, parsed.day, 12, 0, timeZone);
  return new Intl.DateTimeFormat('en-US', {
    timeZone,
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  }).format(noonUtc);
}

export function getCalendarDefaultDueDate(dateKey: string, timeZone: string): string {
  const parsed = parseDateKey(dateKey);
  if (!parsed) {
    return new Date().toISOString();
  }
  return zonedLocalToUtcDate(parsed.year, parsed.month, parsed.day, 9, 0, timeZone).toISOString();
}

export interface ZonedMonthBounds {
  monthKey: string;
  startOfMonthUtc: Date;
  startOfNextMonthUtc: Date;
}

/**
 * Computes DST-safe [startOfMonthUtc, startOfNextMonthUtc) bounds for the calendar month of `now` in `timeZone`.
 */
export function getZonedMonthBounds(now: Date, timeZone: string): ZonedMonthBounds {
  const { year, month } = getZonedParts(now, timeZone);
  const monthKey = `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}`;
  const startOfMonthUtc = zonedLocalToUtcDate(year, month, 1, 0, 0, timeZone);
  const nextYear = month === 12 ? year + 1 : year;
  const nextMonth = month === 12 ? 1 : month + 1;
  const startOfNextMonthUtc = zonedLocalToUtcDate(nextYear, nextMonth, 1, 0, 0, timeZone);

  return {
    monthKey,
    startOfMonthUtc,
    startOfNextMonthUtc,
  };
}
