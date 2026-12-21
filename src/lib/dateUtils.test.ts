import { describe, expect, it } from 'vitest';
import { getLocalTodayStr, isJobActive } from './dateUtils';

describe('dateUtils', () => {
  it('formats local date without UTC offset drift (e.g. 02:30 JST)', () => {
    const dt = new Date(2026, 11, 22, 2, 30, 0); // Dec 22, 2026 02:30 local
    expect(getLocalTodayStr(dt)).toBe('2026-12-22');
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
