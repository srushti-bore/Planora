import { describe, expect, it } from 'vitest';
import {
  formatTaskDueDateTime,
  formatTaskDueTime,
  fromDateTimeLocalInput,
  getTimePeriod,
  getTimePeriodMetadata,
  isTaskOverdue,
  toDateTimeLocalInput,
} from '@/lib/dates';

describe('Time-period and date helpers (Phase 1 UI/UX, FR-UI-004)', () => {
  it('selects exact time periods across all boundary minutes in Asia/Kolkata', () => {
    const cases: Array<[string, ReturnType<typeof getTimePeriod>]> = [
      ['2026-12-16T05:59:00+05:30', 'night'],
      ['2026-12-16T06:00:00+05:30', 'morning'],
      ['2026-12-16T10:59:00+05:30', 'morning'],
      ['2026-12-16T11:00:00+05:30', 'afternoon'],
      ['2026-12-16T15:59:00+05:30', 'afternoon'],
      ['2026-12-16T16:00:00+05:30', 'evening'],
      ['2026-12-16T18:59:00+05:30', 'evening'],
      ['2026-12-16T19:00:00+05:30', 'night'],
      ['2026-12-16T00:00:00+05:30', 'night'],
    ];

    for (const [iso, expected] of cases) {
      expect(getTimePeriod(new Date(iso), 'Asia/Kolkata')).toBe(expected);
    }
  });

  it('returns approved display ranges and greetings for each period', () => {
    expect(getTimePeriodMetadata('morning').rangeLabel).toBe('06:00 – 11:00');
    expect(getTimePeriodMetadata('afternoon').rangeLabel).toBe('11:00 – 16:00');
    expect(getTimePeriodMetadata('evening').rangeLabel).toBe('16:00 – 19:00');
    expect(getTimePeriodMetadata('night').rangeLabel).toBe('19:00 – 06:00');
    expect(getTimePeriodMetadata('night').greeting).toBe('Good Night');
  });

  it('evaluates overdue state only for incomplete tasks with past due dates (FR-UI-004)', () => {
    const now = new Date('2026-12-16T12:00:00Z');
    expect(isTaskOverdue('2026-12-16T11:59:00Z', false, now)).toBe(true);
    expect(isTaskOverdue('2026-12-16T11:59:00Z', true, now)).toBe(false);
    expect(isTaskOverdue('2026-12-16T12:01:00Z', false, now)).toBe(false);
    expect(isTaskOverdue(null, false, now)).toBe(false);
  });

  it('converts between UTC ISO and APP_TIMEZONE datetime-local values accurately', () => {
    const iso = '2026-12-16T11:30:00.000Z'; // 17:00 IST
    const localInput = toDateTimeLocalInput(iso, 'Asia/Kolkata');
    expect(localInput).toBe('2026-12-16T17:00');
    expect(fromDateTimeLocalInput(localInput, 'Asia/Kolkata')).toBe(iso);
    expect(fromDateTimeLocalInput('', 'Asia/Kolkata')).toBeNull();
    expect(formatTaskDueTime(iso, 'Asia/Kolkata')).toContain('5:00');
    expect(formatTaskDueDateTime(iso, 'Asia/Kolkata')).toContain('Dec');
  });
});
