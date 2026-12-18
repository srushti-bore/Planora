import { describe, expect, it } from 'vitest';
import {
  TRASH_RETENTION_DAYS,
  addCalendarDays,
  buildCalendarGridBounds,
  formatCalendarDayHeader,
  formatCalendarHeading,
  formatTaskDueDateTime,
  formatTaskDueTime,
  formatUpcomingDayLabel,
  fromDateTimeLocalInput,
  getCalendarDefaultDueDate,
  getTimePeriod,
  getTimePeriodMetadata,
  getTrashCutoffDate,
  getTrashDaysRemaining,
  getTrashExpiresAt,
  getUpcomingWindowBounds,
  getZonedDateKey,
  getZonedDayBounds,
  getZonedFilterBounds,
  isTaskOverdue,
  isWithinTrashRetention,
  stepCalendarAnchor,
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

  it('calculates 30-day trash retention cutoff, expiry, and boundaries accurately (FR-EXT-005, D-049)', () => {
    expect(TRASH_RETENTION_DAYS).toBe(30);
    const now = new Date('2026-12-16T12:00:00.000Z');
    const cutoff = getTrashCutoffDate(now);
    expect(cutoff.toISOString()).toBe('2026-11-16T12:00:00.000Z');

    // Exactly at cutoff (30.0 days ago) -> expired (not strictly greater than cutoff)
    expect(isWithinTrashRetention(cutoff, now)).toBe(false);
    expect(getTrashDaysRemaining(cutoff, now)).toBe(0);

    // 1 millisecond inside retention window -> eligible, rounds up to 1 day remaining
    const justInside = new Date(cutoff.getTime() + 1);
    expect(isWithinTrashRetention(justInside, now)).toBe(true);
    expect(getTrashDaysRemaining(justInside, now)).toBe(1);

    // Deleted 2.5 days ago -> 28 days remaining (ceil of 27.5)
    const deletedRecent = new Date(now.getTime() - 2.5 * 24 * 60 * 60 * 1000);
    expect(getTrashExpiresAt(deletedRecent).toISOString()).toBe('2027-01-13T00:00:00.000Z');
    expect(getTrashDaysRemaining(deletedRecent, now)).toBe(28);
  });

  it('resolves exact APP_TIMEZONE day bounds across midnight in Asia/Kolkata and UTC (FR-EXT-003, AC-1B-009)', () => {
    const nowIst = new Date('2026-12-17T18:29:59.000Z'); // 23:59:59 IST on Dec 17
    const dec17Ist = getZonedDayBounds(nowIst, 'Asia/Kolkata');
    expect(dec17Ist.dateKey).toBe('2026-12-17');
    expect(dec17Ist.start.toISOString()).toBe('2026-12-16T18:30:00.000Z');
    expect(dec17Ist.endExclusive.toISOString()).toBe('2026-12-17T18:30:00.000Z');

    // 1 second later is 00:00:00 IST on Dec 18
    const dec18Ist = getZonedDayBounds(new Date('2026-12-17T18:30:00.000Z'), 'Asia/Kolkata');
    expect(dec18Ist.dateKey).toBe('2026-12-18');
    expect(getZonedDateKey('2026-12-17T20:30:00.000Z', 'Asia/Kolkata')).toBe('2026-12-18');

    // UTC day bounds
    const dec17Utc = getZonedDayBounds('2026-12-17', 'UTC');
    expect(dec17Utc.start.toISOString()).toBe('2026-12-17T00:00:00.000Z');
    expect(dec17Utc.endExclusive.toISOString()).toBe('2026-12-18T00:00:00.000Z');
  });

  it('handles 23-hour spring-forward and 25-hour fall-back DST transitions in America/New_York (AC-1B-009)', () => {
    // Spring-forward: 2026-03-08 (EST UTC-5 -> EDT UTC-4 at 02:00) = 23-hour day
    const springBounds = getZonedDayBounds('2026-03-08', 'America/New_York');
    expect(springBounds.start.toISOString()).toBe('2026-03-08T05:00:00.000Z');
    expect(springBounds.endExclusive.toISOString()).toBe('2026-03-09T04:00:00.000Z');
    expect(springBounds.endExclusive.getTime() - springBounds.start.getTime()).toBe(
      23 * 60 * 60 * 1000,
    );

    // Fall-back: 2026-11-01 (EDT UTC-4 -> EST UTC-5 at 02:00) = 25-hour day
    const fallBounds = getZonedDayBounds('2026-11-01', 'America/New_York');
    expect(fallBounds.start.toISOString()).toBe('2026-11-01T04:00:00.000Z');
    expect(fallBounds.endExclusive.toISOString()).toBe('2026-11-02T05:00:00.000Z');
    expect(fallBounds.endExclusive.getTime() - fallBounds.start.getTime()).toBe(
      25 * 60 * 60 * 1000,
    );

    expect(addCalendarDays(2026, 2, 28, 1)).toEqual({ year: 2026, month: 3, day: 1 });
  });

  it('computes fixed 14-day inclusive Upcoming window, filter bounds, and labels (PO-1B-EDGE-07, TD-UI-002)', () => {
    const now = new Date('2026-12-17T09:30:00.000Z'); // 15:00 IST on Dec 17
    const window = getUpcomingWindowBounds(now, 'Asia/Kolkata', 14);
    expect(window.todayDateKey).toBe('2026-12-17');
    expect(window.startDateKey).toBe('2026-12-18');
    expect(window.endDateKey).toBe('2026-12-31');
    expect(window.dayKeys).toHaveLength(14);
    expect(window.start.toISOString()).toBe('2026-12-17T18:30:00.000Z');
    expect(window.endExclusive.toISOString()).toBe('2026-12-31T18:30:00.000Z');

    expect(formatUpcomingDayLabel('2026-12-18', '2026-12-17', 'Asia/Kolkata')).toBe(
      'Tomorrow — Fri, Dec 18',
    );
    expect(formatUpcomingDayLabel('2026-12-19', '2026-12-17', 'Asia/Kolkata')).toBe('Sat, Dec 19');

    expect(getZonedFilterBounds('2026-12-17', '2026-12-17', 'Asia/Kolkata')).toEqual({
      dueAfter: '2026-12-16T18:30:00.000Z',
      dueBefore: '2026-12-17T18:29:59.999Z',
    });
  });

  it('computes bounded Calendar Month/Week grids, DST transitions, stepping, and labels (WP-1B-08, DEC-01)', () => {
    // Feb 2026 starts on Sunday Feb 1 and has 28 days (exact 28-cell grid); Dec 2026 has 35 cells.
    const feb2026 = buildCalendarGridBounds('2026-02-15', 'month', 'Asia/Kolkata');
    expect(feb2026.dayKeys).toHaveLength(28);
    expect(feb2026.startDateKey).toBe('2026-02-01');
    expect(feb2026.endDateKey).toBe('2026-02-28');
    expect(feb2026.dueAfter).toBe('2026-01-31T18:30:00.000Z');
    expect(feb2026.dueBefore).toBe('2026-02-28T18:29:59.999Z');

    // Aug 2026 (31 days starting Saturday Aug 1) uses full 42-day max window without exceeding 42
    const aug2026 = buildCalendarGridBounds('2026-08-10', 'month', 'Asia/Kolkata');
    expect(aug2026.dayKeys).toHaveLength(42);
    expect(aug2026.startDateKey).toBe('2026-07-26');
    expect(aug2026.endDateKey).toBe('2026-09-05');

    // Week mode across America/New_York 25h Fall-back DST transition (Nov 1, 2026)
    const dstWeek = buildCalendarGridBounds('2026-11-01', 'week', 'America/New_York');
    expect(dstWeek.dayKeys).toHaveLength(7);
    expect(dstWeek.startDateKey).toBe('2026-11-01');
    expect(dstWeek.endDateKey).toBe('2026-11-07');
    expect(dstWeek.endExclusive.getTime() - dstWeek.start.getTime()).toBe(
      (7 * 24 + 1) * 60 * 60 * 1000,
    );

    // Stepping & formatting
    expect(stepCalendarAnchor('2026-01-31', 'month', 1)).toBe('2026-02-28');
    expect(stepCalendarAnchor('2026-01-15', 'month', -1)).toBe('2025-12-15');
    expect(stepCalendarAnchor('2026-12-18', 'week', 1)).toBe('2026-12-25');
    expect(formatCalendarHeading(feb2026, 'Asia/Kolkata')).toBe('February 2026');
    expect(formatCalendarHeading(dstWeek, 'America/New_York')).toContain('Nov 1');
    expect(formatCalendarDayHeader('2026-12-18', 'Asia/Kolkata')).toBe('Fri, Dec 18');
    expect(getCalendarDefaultDueDate('2026-12-18', 'Asia/Kolkata')).toBe(
      '2026-12-18T03:30:00.000Z',
    );
  });
});
