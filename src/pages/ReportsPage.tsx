import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { db } from '../db/database';
import { getColorOption, renderBadgeIcon } from '../lib/icons';
import {
  calculateMonthlyReport,
  formatMinutesToHoursLabel,
  formatYen,
} from '../lib/salary';
import { HeaderSyncActions } from '../components/layout/HeaderSyncActions';

interface ReportsPageProps {
  onOpenSettings: () => void;
}

export function ReportsPage({ onOpenSettings }: ReportsPageProps) {
  const [viewDate, setViewDate] = useState(() => {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() + 1 };
  });

  const jobs = useLiveQuery(async () => {
    const rows = await db.jobs.toArray();
    return rows.filter((j) => !j.deletedAt);
  }, []);

  const entries = useLiveQuery(async () => {
    const rows = await db.shiftEntries.toArray();
    return rows.filter((e) => !e.deletedAt);
  }, []);

  const monthStr = `${viewDate.year}-${String(viewDate.month).padStart(2, '0')}`;
  const allJobs = jobs ?? [];
  const allEntries = entries ?? [];

  const report = useMemo(
    () => calculateMonthlyReport(monthStr, allJobs, allEntries),
    [allEntries, allJobs, monthStr]
  );

  const ytdTotal = useMemo(() => {
    let total = 0;
    let minutes = 0;
    for (let m = 1; m <= 12; m += 1) {
      const mStr = `${viewDate.year}-${String(m).padStart(2, '0')}`;
      const r = calculateMonthlyReport(mStr, allJobs, allEntries);
      total += r.grandTotalPay;
      minutes += r.totalNetMinutes;
    }
    return { total, minutes };
  }, [allEntries, allJobs, viewDate.year]);

  const shiftMonth = (delta: number) => {
    setViewDate((prev) => {
      const dt = new Date(Date.UTC(prev.year, prev.month - 1 + delta, 1));
      return { year: dt.getUTCFullYear(), month: dt.getUTCMonth() + 1 };
    });
  };

  const monthLabel = new Date(Date.UTC(viewDate.year, viewDate.month - 1, 1)).toLocaleDateString(
    'en-US',
    { month: 'short', year: 'numeric', timeZone: 'UTC' }
  );

  return (
    <div className="flex-1 min-h-0 overflow-y-auto px-4 pt-3 pb-4 safe-top sm:px-6 sm:py-6">
      <div className="max-w-4xl mx-auto space-y-4 pb-12">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight">Reports</h1>
            <p className="text-xs text-[var(--text-secondary)] mt-0.5 hidden sm:block">
              Estimated earnings, late-night bonus &amp; capped transportation allowance
            </p>
          </div>

          <div className="flex items-center gap-1.5">
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => shiftMonth(-1)}
                aria-label="Previous month"
                className="w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-[var(--bg-surface)] border border-[var(--border-subtle)] flex items-center justify-center cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
              </button>
              <span className="min-w-[72px] sm:min-w-[84px] text-center text-xs sm:text-sm font-bold">
                {monthLabel}
              </span>
              <button
                type="button"
                onClick={() => shiftMonth(1)}
                aria-label="Next month"
                className="w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-[var(--bg-surface)] border border-[var(--border-subtle)] flex items-center justify-center cursor-pointer"
              >
                <ChevronRight className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
              </button>
            </div>
            <HeaderSyncActions onOpenSettings={onOpenSettings} />
          </div>
        </div>

        {/* Hero Summary Card */}
        <section className="rounded-3xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-6 text-center space-y-2">
          <div className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
            {monthLabel} Estimated Total
          </div>
          <div className="text-4xl sm:text-5xl font-extrabold tracking-tight tabular-nums">
            {formatYen(report.grandTotalPay)}
          </div>
          <div className="text-xs text-[var(--text-secondary)] flex items-center justify-center gap-2 flex-wrap tabular-nums pt-1">
            <span>{formatMinutesToHoursLabel(report.totalNetMinutes)} worked</span>
            <span>·</span>
            <span>{report.totalShifts} shifts</span>
            {report.totalPaidLeaveDays > 0 && (
              <>
                <span>·</span>
                <span className="text-[var(--paid-leave)] font-semibold">
                  {report.totalPaidLeaveDays} 有給
                </span>
              </>
            )}
            {report.totalTransport > 0 && (
              <>
                <span>·</span>
                <span>Transport {formatYen(report.totalTransport)}</span>
              </>
            )}
          </div>

          {report.grandTotalPay > 0 && (
            <div className="pt-3 max-w-md mx-auto">
              <div className="h-2.5 w-full rounded-full bg-[var(--bg-elevated)] overflow-hidden flex">
                {report.jobs.map((jr) => {
                  const pct = (jr.totalPay / report.grandTotalPay) * 100;
                  return (
                    <div
                      key={jr.job.id}
                      style={{
                        width: `${pct}%`,
                        backgroundColor: getColorOption(jr.job.color).hex,
                      }}
                      title={`${jr.job.name}: ${formatYen(jr.totalPay)}`}
                    />
                  );
                })}
              </div>
            </div>
          )}
        </section>

        {/* Per-Job Breakdown */}
        {report.jobs.length === 0 ? (
          <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-8 text-center text-xs text-[var(--text-secondary)]">
            No shifts logged in {monthLabel} yet.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {report.jobs.map((jr) => {
              const c = getColorOption(jr.job.color);
              return (
                <div
                  key={jr.job.id}
                  className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-4 space-y-3"
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        className="w-10 h-10 rounded-full flex items-center justify-center shrink-0"
                        style={{ backgroundColor: c.hex, color: c.textHex }}
                      >
                        {renderBadgeIcon(jr.job.iconType, jr.job.iconValue, 'w-5 h-5')}
                      </span>
                      <div className="min-w-0">
                        <div className="font-bold text-base truncate">{jr.job.name}</div>
                        <div className="text-xs text-[var(--text-secondary)] tabular-nums">
                          {jr.shiftCount} shifts · {formatMinutesToHoursLabel(jr.netMinutes)}
                          {jr.paidLeaveCount > 0 ? ` · ${jr.paidLeaveCount} 有給` : ''}
                        </div>
                      </div>
                    </div>
                    <div className="text-lg font-extrabold tabular-nums">
                      {formatYen(jr.totalPay)}
                    </div>
                  </div>

                  <div className="space-y-1.5 pt-2 border-t border-[var(--border-subtle)] text-xs tabular-nums">
                    <div className="flex items-center justify-between">
                      <span className="text-[var(--text-secondary)]">Base Pay</span>
                      <span className="font-medium">{formatYen(jr.basePay)}</span>
                    </div>

                    {jr.lateNightBonus > 0 && (
                      <div className="flex items-center justify-between">
                        <span className="text-[var(--text-secondary)]">
                          Late-Night +25% ({formatMinutesToHoursLabel(jr.lateNightMinutes)})
                        </span>
                        <span className="font-medium text-blue-400">
                          +{formatYen(jr.lateNightBonus)}
                        </span>
                      </div>
                    )}

                    {jr.paidLeavePay > 0 && (
                      <div className="flex items-center justify-between">
                        <span className="text-[var(--text-secondary)]">Paid Leave (有給)</span>
                        <span className="font-medium text-[var(--paid-leave)]">
                          +{formatYen(jr.paidLeavePay)}
                        </span>
                      </div>
                    )}

                    {jr.job.transportEnabled && (
                      <div
                        className={`flex items-center justify-between rounded-xl px-2.5 py-1.5 ${
                          jr.isTransportCapped
                            ? 'bg-amber-500/15 text-[var(--warning-text)]'
                            : 'bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
                        }`}
                      >
                        <span>
                          Transport ({jr.commutedDays} day{jr.commutedDays === 1 ? '' : 's'})
                          {jr.isTransportCapped && jr.job.transportMonthlyCap != null
                            ? ` · Capped at ${formatYen(jr.job.transportMonthlyCap)}/mo`
                            : ''}
                        </span>
                        <span className="font-semibold">+{formatYen(jr.transportTotal)}</span>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Year-To-Date Card */}
        <section className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-4 flex items-center justify-between gap-4">
          <div>
            <div className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
              {viewDate.year} Year-To-Date Total
            </div>
            <div className="text-xs text-[var(--text-muted)] mt-0.5 tabular-nums">
              {formatMinutesToHoursLabel(ytdTotal.minutes)} worked in {viewDate.year}
            </div>
          </div>
          <div className="text-xl font-extrabold tabular-nums">{formatYen(ytdTotal.total)}</div>
        </section>
      </div>
    </div>
  );
}
