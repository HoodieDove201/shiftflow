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
 * Single source of truth for whether a job is currently active (not deleted, not archived, no endDate).
 */
export function isJobActive(job: Pick<Job, 'deletedAt' | 'isArchived' | 'endDate'>): boolean {
  return !job.deletedAt && !job.isArchived && job.endDate == null;
}
