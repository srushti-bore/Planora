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

function getZonedParts(date: Date, timeZone: string) {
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

export function toDateTimeLocalInput(isoOrDate: string | Date | null, timeZone: string): string {
  if (!isoOrDate) {
    return '';
  }
  const date = isoOrDate instanceof Date ? isoOrDate : new Date(isoOrDate);
  if (Number.isNaN(date.getTime())) {
    return '';
  }
  const { year, month, day, hour, minute } = getZonedParts(date, timeZone);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${year}-${pad(month)}-${pad(day)}T${pad(hour)}:${pad(minute)}`;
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

  const targetUtcMs = Date.UTC(year, month - 1, day, hour, minute);
  let candidate = new Date(targetUtcMs);

  for (let i = 0; i < 2; i += 1) {
    const zoned = getZonedParts(candidate, timeZone);
    const zonedAsUtcMs = Date.UTC(zoned.year, zoned.month - 1, zoned.day, zoned.hour, zoned.minute);
    const diffMs = targetUtcMs - zonedAsUtcMs;
    if (diffMs === 0) {
      break;
    }
    candidate = new Date(candidate.getTime() + diffMs);
  }

  return candidate.toISOString();
}
