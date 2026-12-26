import { describe, expect, it } from 'vitest';
import {
  compareShiftEntries,
  formatMonthHeading,
  formatYearMonth,
  getLocalTodayStr,
  isJobActive,
  shiftYearMonth,
} from './dateUtils';

describe('dateUtils', () => {
  it('formats local date without UTC offset drift (e.g. 02:30 JST)', () => {
    const dt = new Date(2026, 11, 22, 2, 30, 0); // Dec 22, 2026 02:30 local
    expect(getLocalTodayStr(dt)).toBe('2026-12-22');
  });

  it('formats YYYY-MM strings with zero-padded month', () => {
    expect(formatYearMonth(2026, 1)).toBe('2026-01');
    expect(formatYearMonth(2026, 12)).toBe('2026-12');
  });

  it('shifts year/month across year boundaries in both directions', () => {
    expect(shiftYearMonth({ year: 2026, month: 12 }, 1)).toEqual({ year: 2027, month: 1 });
    expect(shiftYearMonth({ year: 2027, month: 1 }, -1)).toEqual({ year: 2026, month: 12 });
    expect(shiftYearMonth({ year: 2026, month: 6 }, 2)).toEqual({ year: 2026, month: 8 });
  });

  it('formats month heading in short English form', () => {
    expect(formatMonthHeading(2026, 12)).toBe('Dec 2026');
    expect(formatMonthHeading(2027, 1)).toBe('Jan 2027');
  });

  it('sorts paid leave before timed shifts, then by startTime ascending', () => {
    const items = [
      { isPaidLeave: false, startTime: '16:00' },
      { isPaidLeave: false, startTime: '10:00' },
      { isPaidLeave: true, startTime: null },
      { isPaidLeave: false, startTime: null },
    ];
    items.sort(compareShiftEntries);
    expect(items).toEqual([
      { isPaidLeave: true, startTime: null },
      { isPaidLeave: false, startTime: null },
      { isPaidLeave: false, startTime: '10:00' },
      { isPaidLeave: false, startTime: '16:00' },
    ]);
  });

  it('considers a job active only when not deleted, not archived, and endDate is null', () => {
    expect(isJobActive({ deletedAt: null, isArchived: false, endDate: null })).toBe(true);
    expect(isJobActive({ deletedAt: null, isArchived: true, endDate: null })).toBe(false);
    expect(isJobActive({ deletedAt: null, isArchived: false, endDate: '2025-09-30' })).toBe(false);
    expect(
      isJobActive({ deletedAt: '2026-01-01T00:00:00Z', isArchived: false, endDate: null })
    ).toBe(false);
  });
});
