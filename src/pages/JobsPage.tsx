import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Archive, CalendarRange, Pencil, Plus } from 'lucide-react';
import { db } from '../db/database';
import { isJobActive } from '../lib/dateUtils';
import { getColorOption, renderBadgeIcon } from '../lib/icons';
import {
  calculateJobLifetimeStats,
  formatMinutesToHoursLabel,
  formatYen,
} from '../lib/salary';
import { JobModal } from '../components/jobs/JobModal';
import { HeaderSyncActions } from '../components/layout/HeaderSyncActions';
import type { Job } from '../types/models';

interface JobsPageProps {
  onOpenSettings: () => void;
}

function formatMonthYear(dateStr: string): string {
  const [y, m] = dateStr.split('-').map(Number);
  if (!y || !m) return dateStr;
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString('en-US', {
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

function formatTenureDuration(startDate: string, endDate: string | null): string {
  const [sy, sm] = startDate.split('-').map(Number);
  const end = endDate ? endDate.split('-').map(Number) : [new Date().getFullYear(), new Date().getMonth() + 1];
  const months = Math.max(1, (end[0] - sy) * 12 + (end[1] - sm) + 1);
  if (months < 12) return `${months} mo${months > 1 ? 's' : ''}`;
  const yrs = Math.floor(months / 12);
  const rem = months % 12;
  return rem > 0 ? `${yrs}y ${rem}m` : `${yrs}y`;
}

export function JobsPage({ onOpenSettings }: JobsPageProps) {
  const [viewMode, setViewMode] = useState<'active' | 'history'>('active');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingJob, setEditingJob] = useState<Job | null>(null);

  const allJobs = useLiveQuery(async () => {
    const rows = await db.jobs.toArray();
    return rows.filter((j) => !j.deletedAt).sort((a, b) => a.sortOrder - b.sortOrder);
  }, []);

  const allEntries = useLiveQuery(async () => {
    const rows = await db.shiftEntries.toArray();
    return rows.filter((e) => !e.deletedAt);
  }, []);

  const jobs = allJobs ?? [];
  const entries = allEntries ?? [];

  const activeJobs = useMemo(
    () => jobs.filter(isJobActive),
    [jobs]
  );

  const historyJobs = useMemo(
    () => jobs.slice().sort((a, b) => b.startDate.localeCompare(a.startDate)),
    [jobs]
  );

  const openNew = () => {
    setEditingJob(null);
    setModalOpen(true);
  };

  const openEdit = (job: Job) => {
    setEditingJob(job);
    setModalOpen(true);
  };

  const renderJobCard = (job: Job, showLifetimeStats: boolean) => {
    const c = getColorOption(job.color);
    const stats = showLifetimeStats ? calculateJobLifetimeStats(job, entries) : null;
    const paySuffix =
      job.paymentType === 'hourly' ? '/hr' : job.paymentType === 'daily' ? '/day' : '/mo';

    return (
      <div
        key={job.id}
        onClick={() => openEdit(job)}
        className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-4 hover:border-[var(--border-strong)] transition cursor-pointer space-y-2.5"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div
              className="w-11 h-11 rounded-full flex items-center justify-center shrink-0 shadow-sm"
              style={{ backgroundColor: c.hex, color: c.textHex }}
            >
              {renderBadgeIcon(job.iconType, job.iconValue, 'w-5 h-5')}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="font-bold text-base truncate">{job.name}</h3>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[var(--bg-elevated)] text-[var(--text-secondary)]">
                  {job.periodType === 'short_term' ? 'Short term' : 'Long term'}
                </span>
                {job.isArchived && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium bg-zinc-500/20 text-zinc-400">
                    <Archive className="w-3 h-3" /> Archived
                  </span>
                )}
              </div>
              <div className="text-xs text-[var(--text-secondary)] mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 tabular-nums">
                <span className="font-semibold text-[var(--text-primary)]">
                  {formatYen(job.salary)}
                  {paySuffix}
                </span>
                {job.lateNightEnabled && <span>· +25% Night</span>}
                {job.transportEnabled && (
                  <span>
                    · Transport {formatYen(job.transportPerDay)}/day
                    {job.transportMonthlyCap != null && job.transportMonthlyCap > 0
                      ? ` (≤ ${formatYen(job.transportMonthlyCap)}/mo)`
                      : ''}
                  </span>
                )}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              openEdit(job);
            }}
            aria-label={`Edit ${job.name}`}
            className="w-8 h-8 rounded-full bg-[var(--bg-elevated)] flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] shrink-0"
          >
            <Pencil className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="flex items-center justify-between text-xs text-[var(--text-secondary)] pt-1 border-t border-[var(--border-subtle)]">
          <span className="inline-flex items-center gap-1.5">
            <CalendarRange className="w-3.5 h-3.5" />
            <span>
              {formatMonthYear(job.startDate)} – {job.endDate ? formatMonthYear(job.endDate) : 'Present'}
            </span>
            <span className="text-[var(--text-muted)]">
              ({formatTenureDuration(job.startDate, job.endDate)})
            </span>
          </span>

          {stats && stats.shiftCount + stats.paidLeaveCount > 0 && (
            <span className="tabular-nums font-medium text-[var(--text-primary)]">
              {stats.shiftCount} shifts · {formatMinutesToHoursLabel(stats.totalNetMinutes)} ·{' '}
              {formatYen(stats.totalEstimatedPay)}
            </span>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="flex-1 min-h-0 overflow-y-auto px-4 pt-3 pb-4 safe-top sm:px-6 sm:py-6">
      <div className="max-w-4xl mx-auto space-y-4 pb-12">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight">Jobs</h1>
            <p className="text-xs text-[var(--text-secondary)] mt-0.5 hidden sm:block">
              Workplaces, pay rates, transportation caps &amp; job history
            </p>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={openNew}
              className="h-8 px-3 rounded-full bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add</span>
            </button>
            <HeaderSyncActions onOpenSettings={onOpenSettings} />
          </div>
        </div>

        <div className="inline-flex rounded-full bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-1 text-xs">
          <button
            type="button"
            onClick={() => setViewMode('active')}
            className={`px-3.5 py-1.5 rounded-full font-semibold transition cursor-pointer ${
              viewMode === 'active'
                ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)]'
                : 'text-[var(--text-secondary)]'
            }`}
          >
            Active ({activeJobs.length})
          </button>
          <button
            type="button"
            onClick={() => setViewMode('history')}
            className={`px-3.5 py-1.5 rounded-full font-semibold transition cursor-pointer ${
              viewMode === 'history'
                ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)]'
                : 'text-[var(--text-secondary)]'
            }`}
          >
            History ({historyJobs.length})
          </button>
        </div>

        {jobs.length === 0 ? (
          <div className="rounded-3xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-8 text-center space-y-3">
            <p className="text-sm font-semibold">No part-time jobs yet</p>
            <p className="text-xs text-[var(--text-secondary)] max-w-sm mx-auto">
              Add your workplaces (like GrillRon, Sushi, or past McDonald&apos;s history) to link
              shifts, track salary &amp; transportation caps, and export schedules.
            </p>
            <button
              type="button"
              onClick={openNew}
              className="inline-flex items-center gap-1.5 px-4 h-10 rounded-xl bg-blue-600 text-white text-xs font-semibold cursor-pointer"
            >
              <Plus className="w-4 h-4" /> Add Your First Job
            </button>
          </div>
        ) : viewMode === 'active' ? (
          <div className="space-y-3">
            {activeJobs.length === 0 ? (
              <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-6 text-center text-xs text-[var(--text-secondary)]">
                No currently active jobs. Switch to <strong>History</strong> to view past jobs or add a new one.
              </div>
            ) : (
              activeJobs.map((job) => renderJobCard(job, false))
            )}
          </div>
        ) : (
          <div className="space-y-3">
            {historyJobs.map((job) => renderJobCard(job, true))}
          </div>
        )}
      </div>

      <JobModal
        open={modalOpen}
        initialJob={editingJob}
        defaultSortOrder={jobs.length}
        onClose={() => setModalOpen(false)}
      />
    </div>
  );
}
