import type { Job } from '../types/models';

/**
 * Returns local calendar date formatted as YYYY-MM-DD (avoids UTC off-by-one in JST 00:00-08:59).
 */
export function getLocalTodayStr(now = new Date()): string {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate()
  ).padStart(2, '0')}`;
}

/**
 * Single source of truth for whether a job is currently active (not deleted, not archived, no endDate).
 */
export function isJobActive(job: Pick<Job, 'deletedAt' | 'isArchived' | 'endDate'>): boolean {
  return !job.deletedAt && !job.isArchived && job.endDate == null;
}
