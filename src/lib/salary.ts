import type { Job, ShiftEntry } from '../types/models';
import { formatYearMonth, shiftYearMonth } from './dateUtils';

export interface ShiftDurationBreakdown {
  grossMinutes: number;
  breakMinutes: number;
  netMinutes: number;
  netDayMinutes: number;
  netLateNightMinutes: number;
}

export interface EntryEarnings {
  entryId: string;
  netMinutes: number;
  lateNightMinutes: number;
  basePay: number;
  lateNightBonus: number;
  paidLeavePay: number;
  totalEntryPay: number;
}

export interface JobMonthlyReport {
  job: Job;
  shiftCount: number;
  paidLeaveCount: number;
  workedDays: number;
  commutedDays: number;
  netMinutes: number;
  lateNightMinutes: number;
  basePay: number;
  lateNightBonus: number;
  paidLeavePay: number;
  rawTransportTotal: number;
  transportTotal: number;
  isTransportCapped: boolean;
  totalPay: number;
}

export interface MonthlyReportSummary {
  month: string;
  grandTotalPay: number;
  totalNetMinutes: number;
  totalLateNightMinutes: number;
  totalShifts: number;
  totalPaidLeaveDays: number;
  totalBasePay: number;
  totalLateNightBonus: number;
  totalPaidLeavePay: number;
  totalTransport: number;
  jobs: JobMonthlyReport[];
}

export interface MonthlyTrendPoint {
  year: number;
  month: number;
  monthStr: string;
  shortLabel: string;
  totalPay: number;
  totalNetMinutes: number;
  isSelected: boolean;
}

export interface JobLifetimeStats {
  shiftCount: number;
  paidLeaveCount: number;
  totalNetMinutes: number;
  totalEstimatedPay: number;
}

function parseTimeToMinutes(timeStr: string): number {
  const [hStr, mStr] = timeStr.split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return 0;
  return h * 60 + m;
}

function overlapMinutes(aStart: number, aEnd: number, bStart: number, bEnd: number): number {
  return Math.max(0, Math.min(aEnd, bEnd) - Math.max(aStart, bStart));
}

/**
 * Calculates shift duration and Japan labor-law late-night (22:00-05:00) overlap.
 * Handles overnight shifts (e.g. 22:00 -> 03:00 = 300 gross minutes).
 * Break minutes are deducted from daytime minutes first, then late-night minutes.
 */
export function calculateShiftMinutes(
  startTime: string | null,
  endTime: string | null,
  breakMinutes: number,
  isAllDay = false
): ShiftDurationBreakdown {
  if (isAllDay) {
    const net = Math.max(0, 8 * 60 - Math.max(0, breakMinutes));
    return {
      grossMinutes: 8 * 60,
      breakMinutes: Math.max(0, breakMinutes),
      netMinutes: net,
      netDayMinutes: net,
      netLateNightMinutes: 0,
    };
  }

  if (!startTime || !endTime) {
    return {
      grossMinutes: 0,
      breakMinutes: 0,
      netMinutes: 0,
      netDayMinutes: 0,
      netLateNightMinutes: 0,
    };
  }

  const startMin = parseTimeToMinutes(startTime);
  let endMin = parseTimeToMinutes(endTime);
  if (endMin <= startMin) {
    endMin += 1440;
  }

  const grossMinutes = Math.max(0, endMin - startMin);
  const appliedBreak = Math.min(grossMinutes, Math.max(0, breakMinutes));

  // Late-night windows across 48h timeline: [00:00-05:00), [22:00-29:00), [46:00-48:00)
  const lateNightGross =
    overlapMinutes(startMin, endMin, 0, 300) +
    overlapMinutes(startMin, endMin, 1320, 1740) +
    overlapMinutes(startMin, endMin, 2760, 2880);

  const dayGross = Math.max(0, grossMinutes - lateNightGross);
  const breakFromDay = Math.min(dayGross, appliedBreak);
  const remainingBreak = appliedBreak - breakFromDay;

  const netDayMinutes = dayGross - breakFromDay;
  const netLateNightMinutes = Math.max(0, lateNightGross - remainingBreak);
  const netMinutes = netDayMinutes + netLateNightMinutes;

  return {
    grossMinutes,
    breakMinutes: appliedBreak,
    netMinutes,
    netDayMinutes,
    netLateNightMinutes,
  };
}

export function formatMinutesToHoursLabel(minutes: number): string {
  const safe = Math.max(0, Math.round(minutes));
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}

function calculateEntryEarnings(entry: ShiftEntry, job: Job): EntryEarnings {
  if (entry.isPaidLeave) {
    let paidLeavePay = 0;
    let paidLeaveMinutes = 0;
    if (entry.paidLeaveHours != null && Number.isFinite(entry.paidLeaveHours)) {
      paidLeaveMinutes = Math.max(0, Math.round(entry.paidLeaveHours * 60));
    } else if (entry.isAllDay || (entry.startTime && entry.endTime)) {
      paidLeaveMinutes = calculateShiftMinutes(
        entry.startTime,
        entry.endTime,
        entry.breakMinutes,
        entry.isAllDay
      ).netMinutes;
    }

    if (entry.paidLeavePayOverride != null && Number.isFinite(entry.paidLeavePayOverride)) {
      paidLeavePay = Math.max(0, Math.round(entry.paidLeavePayOverride));
    } else if (
      job.paymentType === 'hourly' &&
      entry.paidLeaveHours != null &&
      Number.isFinite(entry.paidLeaveHours)
    ) {
      paidLeavePay = Math.max(0, Math.round(entry.paidLeaveHours * job.salary));
    } else if (entry.isAllDay || (entry.startTime && entry.endTime)) {
      if (job.paymentType === 'hourly') {
        paidLeavePay = Math.max(0, Math.round((paidLeaveMinutes / 60) * job.salary));
      } else if (job.paymentType === 'daily') {
        paidLeavePay = Math.max(0, Math.round(job.salary));
      }
    }
    return {
      entryId: entry.id,
      netMinutes: paidLeaveMinutes,
      lateNightMinutes: 0,
      basePay: 0,
      lateNightBonus: 0,
      paidLeavePay,
      totalEntryPay: paidLeavePay,
    };
  }

  const breakdown = calculateShiftMinutes(
    entry.startTime,
    entry.endTime,
    entry.breakMinutes,
    entry.isAllDay
  );

  let basePay = 0;
  let lateNightBonus = 0;

  if (job.paymentType === 'hourly') {
    basePay = Math.round((breakdown.netMinutes / 60) * job.salary);
    if (job.lateNightEnabled && breakdown.netLateNightMinutes > 0) {
      lateNightBonus = Math.round((breakdown.netLateNightMinutes / 60) * job.salary * 0.25);
    }
  } else if (job.paymentType === 'daily') {
    // Daily pay is aggregated per unique worked day in calculateMonthlyReport;
    // for single-entry preview we show the job's daily rate + optional night bonus.
    basePay = Math.round(job.salary);
    if (job.lateNightEnabled && breakdown.netLateNightMinutes > 0) {
      const hourlyApprox = job.salary / 8;
      lateNightBonus = Math.round((breakdown.netLateNightMinutes / 60) * hourlyApprox * 0.25);
    }
  }

  return {
    entryId: entry.id,
    netMinutes: breakdown.netMinutes,
    lateNightMinutes: breakdown.netLateNightMinutes,
    basePay,
    lateNightBonus,
    paidLeavePay: 0,
    totalEntryPay: basePay + lateNightBonus,
  };
}

function isJobActiveInMonth(job: Job, month: string): boolean {
  const startMonth = job.startDate.slice(0, 7);
  const endMonth = job.endDate ? job.endDate.slice(0, 7) : null;
  if (month < startMonth) return false;
  if (endMonth && month > endMonth) return false;
  return true;
}

export function calculateMonthlyReport(
  month: string,
  jobs: Job[],
  entries: ShiftEntry[]
): MonthlyReportSummary {
  const activeJobs = jobs.filter((j) => !j.deletedAt);
  const monthEntries = entries.filter(
    (e) => !e.deletedAt && e.date.startsWith(`${month}-`)
  );

  const entriesByJob = new Map<string, ShiftEntry[]>();
  for (const entry of monthEntries) {
    const list = entriesByJob.get(entry.jobId) ?? [];
    list.push(entry);
    entriesByJob.set(entry.jobId, list);
  }

  const jobReports: JobMonthlyReport[] = [];

  for (const job of activeJobs) {
    const jobEntries = entriesByJob.get(job.id) ?? [];
    const includeFixedMonthly =
      job.paymentType === 'monthly' && !job.isArchived && isJobActiveInMonth(job, month);

    if (jobEntries.length === 0 && !includeFixedMonthly) {
      continue;
    }

    let shiftCount = 0;
    let paidLeaveCount = 0;
    let netMinutes = 0;
    let lateNightMinutes = 0;
    let basePay = 0;
    let lateNightBonus = 0;
    let paidLeavePay = 0;

    const workedDaySet = new Set<string>();

    for (const entry of jobEntries) {
      if (entry.isPaidLeave) {
        paidLeaveCount += 1;
        const calc = calculateEntryEarnings(entry, job);
        netMinutes += calc.netMinutes;
        paidLeavePay += calc.paidLeavePay;
        continue;
      }

      shiftCount += 1;
      workedDaySet.add(entry.date);

      const calc = calculateEntryEarnings(entry, job);
      netMinutes += calc.netMinutes;
      lateNightMinutes += calc.lateNightMinutes;

      if (job.paymentType === 'hourly') {
        basePay += calc.basePay;
        lateNightBonus += calc.lateNightBonus;
      } else if (job.paymentType === 'daily') {
        lateNightBonus += calc.lateNightBonus;
      }
    }

    const workedDays = workedDaySet.size;
    if (job.paymentType === 'daily') {
      basePay = Math.round(workedDays * job.salary);
    } else if (job.paymentType === 'monthly') {
      basePay = Math.round(job.salary);
    }

    // Paid leave days do NOT count as commuted days for transportation allowance
    const commutedDays = workedDays;
    const rawTransportTotal = job.transportEnabled
      ? Math.round(commutedDays * Math.max(0, job.transportPerDay))
      : 0;

    const hasCap =
      job.transportEnabled &&
      job.transportMonthlyCap != null &&
      job.transportMonthlyCap > 0;
    const transportTotal = hasCap
      ? Math.min(rawTransportTotal, Math.round(job.transportMonthlyCap!))
      : rawTransportTotal;
    const isTransportCapped = hasCap && rawTransportTotal > Math.round(job.transportMonthlyCap!);

    const totalPay = basePay + lateNightBonus + paidLeavePay + transportTotal;

    jobReports.push({
      job,
      shiftCount,
      paidLeaveCount,
      workedDays,
      commutedDays,
      netMinutes,
      lateNightMinutes,
      basePay,
      lateNightBonus,
      paidLeavePay,
      rawTransportTotal,
      transportTotal,
      isTransportCapped,
      totalPay,
    });
  }

  jobReports.sort((a, b) => b.totalPay - a.totalPay);

  const grandTotalPay = jobReports.reduce((acc, r) => acc + r.totalPay, 0);
  const totalNetMinutes = jobReports.reduce((acc, r) => acc + r.netMinutes, 0);
  const totalLateNightMinutes = jobReports.reduce((acc, r) => acc + r.lateNightMinutes, 0);
  const totalShifts = jobReports.reduce((acc, r) => acc + r.shiftCount, 0);
  const totalPaidLeaveDays = jobReports.reduce((acc, r) => acc + r.paidLeaveCount, 0);
  const totalBasePay = jobReports.reduce((acc, r) => acc + r.basePay, 0);
  const totalLateNightBonus = jobReports.reduce((acc, r) => acc + r.lateNightBonus, 0);
  const totalPaidLeavePay = jobReports.reduce((acc, r) => acc + r.paidLeavePay, 0);
  const totalTransport = jobReports.reduce((acc, r) => acc + r.transportTotal, 0);

  return {
    month,
    grandTotalPay,
    totalNetMinutes,
    totalLateNightMinutes,
    totalShifts,
    totalPaidLeaveDays,
    totalBasePay,
    totalLateNightBonus,
    totalPaidLeavePay,
    totalTransport,
    jobs: jobReports,
  };
}

export function calculateJobLifetimeStats(job: Job, allEntries: ShiftEntry[]): JobLifetimeStats {
  const jobEntries = allEntries.filter((e) => !e.deletedAt && e.jobId === job.id);
  const months = new Set<string>();
  for (const e of jobEntries) {
    months.add(e.date.slice(0, 7));
  }

  let shiftCount = 0;
  let paidLeaveCount = 0;
  let totalNetMinutes = 0;
  let totalEstimatedPay = 0;

  for (const month of months) {
    const report = calculateMonthlyReport(month, [job], jobEntries);
    const jobRow = report.jobs[0];
    if (jobRow) {
      shiftCount += jobRow.shiftCount;
      paidLeaveCount += jobRow.paidLeaveCount;
      totalNetMinutes += jobRow.netMinutes;
      totalEstimatedPay += jobRow.totalPay;
    }
  }

  return {
    shiftCount,
    paidLeaveCount,
    totalNetMinutes,
    totalEstimatedPay,
  };
}

export function calculateDaySummary(
  entries: ShiftEntry[],
  jobsById: Map<string, Job>
): { totalNetMinutes: number; totalDayPay: number } {
  let totalNetMinutes = 0;
  let totalDayPay = 0;
  const dailyBaseCountedJobs = new Set<string>();

  for (const e of entries) {
    if (e.deletedAt) continue;
    const job = jobsById.get(e.jobId);
    if (!job) continue;
    const calc = calculateEntryEarnings(e, job);
    totalNetMinutes += calc.netMinutes;

    if (!e.isPaidLeave && job.paymentType === 'daily') {
      if (!dailyBaseCountedJobs.has(job.id)) {
        totalDayPay += calc.basePay;
        dailyBaseCountedJobs.add(job.id);
      }
      totalDayPay += calc.lateNightBonus;
    } else {
      totalDayPay += calc.totalEntryPay;
    }
  }

  return { totalNetMinutes, totalDayPay };
}

export function calculateRollingMonthlyTrend(
  endYear: number,
  endMonth: number,
  jobs: Job[],
  entries: ShiftEntry[],
  monthCount = 5
): MonthlyTrendPoint[] {
  const safeCount = Math.max(1, Math.floor(monthCount));
  const points: MonthlyTrendPoint[] = [];

  for (let offset = -(safeCount - 1); offset <= 0; offset += 1) {
    const ym = shiftYearMonth({ year: endYear, month: endMonth }, offset);
    const monthStr = formatYearMonth(ym.year, ym.month);
    const report = calculateMonthlyReport(monthStr, jobs, entries);
    const shortLabel = new Date(Date.UTC(ym.year, ym.month - 1, 1)).toLocaleDateString('en-US', {
      month: 'short',
      timeZone: 'UTC',
    });
    points.push({
      year: ym.year,
      month: ym.month,
      monthStr,
      shortLabel,
      totalPay: report.grandTotalPay,
      totalNetMinutes: report.totalNetMinutes,
      isSelected: offset === 0,
    });
  }

  return points;
}

export function formatYen(amount: number): string {
  return `¥${Math.round(amount).toLocaleString('en-US')}`;
}
