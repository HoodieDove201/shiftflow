import type { Job, ShiftEntry } from '../types/models';

/**
 * Returns local calendar date formatted as YYYY-MM-DD (avoids UTC off-by-one in JST 00:00-08:59).
 */
export function getLocalTodayStr(now = new Date()): string {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate()
  ).padStart(2, '0')}`;
}

/**
 * Formats a 1-indexed year/month pair as YYYY-MM.
 */
export function formatYearMonth(year: number, month: number): string {
  return `${year}-${String(month).padStart(2, '0')}`;
}

/**
 * Advances or rewinds a 1-indexed year/month pair using UTC calendar math.
 */
export function shiftYearMonth(
  ym: { year: number; month: number },
  delta: number
): { year: number; month: number } {
  const dt = new Date(Date.UTC(ym.year, ym.month - 1 + delta, 1));
  return { year: dt.getUTCFullYear(), month: dt.getUTCMonth() + 1 };
}

/**
 * Formats a 1-indexed year/month pair as "Dec 2026".
 */
export function formatMonthHeading(year: number, month: number): string {
  return new Date(Date.UTC(year, month - 1, 1)).toLocaleDateString('en-US', {
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

/**
 * Sorts shift entries with paid leave (有給) first, then ascending by startTime.
 */
export function compareShiftEntries(
  a: Pick<ShiftEntry, 'isPaidLeave' | 'startTime'>,
  b: Pick<ShiftEntry, 'isPaidLeave' | 'startTime'>
): number {
  if (a.isPaidLeave !== b.isPaidLeave) return a.isPaidLeave ? -1 : 1;
  return (a.startTime ?? '').localeCompare(b.startTime ?? '');
}

/**
 * Hour options (00..23) for 24-hour shift time pickers.
 */
export const HOUR_OPTIONS: readonly string[] = Array.from({ length: 24 }, (_, i) =>
  String(i).padStart(2, '0')
);

/**
 * 5-minute increment options (00, 05, ..., 55) for shift time pickers.
 */
export const FIVE_MINUTE_OPTIONS: readonly string[] = Array.from({ length: 12 }, (_, i) =>
  String(i * 5).padStart(2, '0')
);

/**
 * Parses an "HH:mm" string into clamped, zero-padded 2-digit hour and minute strings.
 * Falls back to { hour: '10', minute: '00' } when empty or invalid.
 */
export function parseTimeParts(value: string): { hour: string; minute: string } {
  const trimmed = value.trim();
  const match = /^(\d{1,2}):(\d{1,2})$/.exec(trimmed);
  if (!match) {
    return { hour: '10', minute: '00' };
  }
  const h = Math.min(23, Math.max(0, Number(match[1])));
  const m = Math.min(59, Math.max(0, Number(match[2])));
  if (!Number.isFinite(h) || !Number.isFinite(m)) {
    return { hour: '10', minute: '00' };
  }
  return {
    hour: String(h).padStart(2, '0'),
    minute: String(m).padStart(2, '0'),
  };
}

/**
 * Returns 5-minute options (00..55), preserving any existing non-5-minute value in sorted order.
 */
export function getMinuteOptionsForValue(minute: string): string[] {
  const opts = [...FIVE_MINUTE_OPTIONS];
  if (opts.includes(minute)) return opts;
  opts.push(minute);
  opts.sort((a, b) => Number(a) - Number(b));
  return opts;
}

/**
 * Single source of truth for whether a job is currently active (not deleted, not archived, no endDate).
 */
export function isJobActive(job: Pick<Job, 'deletedAt' | 'isArchived' | 'endDate'>): boolean {
  return !job.deletedAt && !job.isArchived && job.endDate == null;
}
