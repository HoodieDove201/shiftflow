import { describe, expect, it } from 'vitest';
import type { Job, ShiftEntry } from '../types/models';
import {
  calculateDaySummary,
  calculateMonthlyReport,
  calculateRollingMonthlyTrend,
  calculateShiftMinutes,
} from './salary';

function makeJob(overrides: Partial<Job> = {}): Job {
  const now = '2026-12-01T00:00:00.000Z';
  return {
    id: 'job-1',
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
    name: 'GrillRon',
    iconType: 'food',
    iconValue: 'grill',
    color: '#2563EB',
    periodType: 'long_term',
    paymentType: 'hourly',
    salary: 1200,
    lateNightEnabled: true,
    transportEnabled: false,
    transportPerDay: 0,
    transportMonthlyCap: null,
    startDate: '2026-01-01',
    endDate: null,
    isArchived: false,
    notes: '',
    sortOrder: 0,
    ...overrides,
  };
}

function makeEntry(overrides: Partial<ShiftEntry> = {}): ShiftEntry {
  const now = '2026-12-01T00:00:00.000Z';
  return {
    id: `entry-${Math.random()}`,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
    date: '2026-12-02',
    jobId: 'job-1',
    templateId: null,
    title: 'G Morning',
    color: '#2563EB',
    isPaidLeave: false,
    paidLeaveHours: null,
    paidLeavePayOverride: null,
    isAllDay: false,
    startTime: '10:15',
    endTime: '16:00',
    breakMinutes: 45,
    location: '',
    notes: '',
    ...overrides,
  };
}

describe('salary calculations', () => {
  it('deducts break minutes accurately from daytime shift', () => {
    const res = calculateShiftMinutes('10:15', '16:00', 45);
    expect(res.grossMinutes).toBe(345);
    expect(res.netMinutes).toBe(300); // 5 hours
    expect(res.netLateNightMinutes).toBe(0);
  });

  it('calculates overnight 22:00-03:00 late-night minutes and +25% bonus', () => {
    const res = calculateShiftMinutes('22:00', '03:00', 0);
    expect(res.grossMinutes).toBe(300);
    expect(res.netLateNightMinutes).toBe(300);

    // Mixed shift: 19:00-01:00 with 60m break -> break taken from daytime first (19-22 = 180m -> 120m day, 180m night)
    const mixed = calculateShiftMinutes('19:00', '01:00', 60);
    expect(mixed.netDayMinutes).toBe(120);
    expect(mixed.netLateNightMinutes).toBe(180);

    const job = makeJob({ salary: 1200, lateNightEnabled: true });
    const report = calculateMonthlyReport('2026-12', [job], [
      makeEntry({ startTime: '19:00', endTime: '01:00', breakMinutes: 60 }),
    ]);
    // Base: 5h * 1200 = 6000; Late-night bonus: 3h * 1200 * 0.25 = 900
    expect(report.jobs[0].basePay).toBe(6000);
    expect(report.jobs[0].lateNightBonus).toBe(900);
    expect(report.grandTotalPay).toBe(6900);
  });

  it('caps transportation allowance at monthly limit and excludes 有給 from commuted days', () => {
    const job = makeJob({
      salary: 1000,
      lateNightEnabled: false,
      transportEnabled: true,
      transportPerDay: 500,
      transportMonthlyCap: 8000,
    });

    // 20 worked days (10,000 raw transport -> capped at 8,000) + 2 有給 days (excluded from transport)
    const entries: ShiftEntry[] = [];
    for (let d = 1; d <= 20; d += 1) {
      entries.push(
        makeEntry({
          id: `work-${d}`,
          date: `2026-12-${String(d).padStart(2, '0')}`,
          startTime: '10:00',
          endTime: '16:00',
          breakMinutes: 0,
        })
      );
    }
    entries.push(
      makeEntry({
        id: 'paid-1',
        date: '2026-12-21',
        isPaidLeave: true,
        paidLeaveHours: 6,
      }),
      makeEntry({
        id: 'paid-2',
        date: '2026-12-22',
        isPaidLeave: true,
        paidLeavePayOverride: 5500,
      })
    );

    const cappedReport = calculateMonthlyReport('2026-12', [job], entries);
    expect(cappedReport.jobs[0].commutedDays).toBe(20);
    expect(cappedReport.jobs[0].rawTransportTotal).toBe(10000);
    expect(cappedReport.jobs[0].transportTotal).toBe(8000);
    expect(cappedReport.jobs[0].isTransportCapped).toBe(true);
    expect(cappedReport.jobs[0].paidLeavePay).toBe(6000 + 5500);

    // Under cap: 10 days * 500 = 5,000
    const underCap = calculateMonthlyReport('2026-12', [job], entries.slice(0, 10));
    expect(underCap.jobs[0].transportTotal).toBe(5000);
    expect(underCap.jobs[0].isTransportCapped).toBe(false);
  });

  it('supports daily and monthly payment types', () => {
    const dailyJob = makeJob({ id: 'daily-j', paymentType: 'daily', salary: 9500, lateNightEnabled: false });
    const monthlyJob = makeJob({ id: 'month-j', paymentType: 'monthly', salary: 180000, lateNightEnabled: false });

    const report = calculateMonthlyReport('2026-12', [dailyJob, monthlyJob], [
      // Two shifts on the same day count as 1 worked day for daily rate
      makeEntry({ id: 'd1', jobId: 'daily-j', date: '2026-12-03', startTime: '09:00', endTime: '12:00', breakMinutes: 0 }),
      makeEntry({ id: 'd2', jobId: 'daily-j', date: '2026-12-03', startTime: '13:00', endTime: '17:00', breakMinutes: 0 }),
      makeEntry({ id: 'd3', jobId: 'daily-j', date: '2026-12-04', startTime: '09:00', endTime: '17:00', breakMinutes: 0 }),
    ]);

    const dailyRes = report.jobs.find((j) => j.job.id === 'daily-j')!;
    const monthlyRes = report.jobs.find((j) => j.job.id === 'month-j')!;
    expect(dailyRes.basePay).toBe(19000);
    expect(monthlyRes.basePay).toBe(180000);

    // Day summary must deduplicate daily base pay across multiple shifts for the same job on one day
    const daySummary = calculateDaySummary(
      [
        makeEntry({ id: 'd1', jobId: 'daily-j', date: '2026-12-03', startTime: '09:00', endTime: '12:00', breakMinutes: 0 }),
        makeEntry({ id: 'd2', jobId: 'daily-j', date: '2026-12-03', startTime: '13:00', endTime: '17:00', breakMinutes: 0 }),
      ],
      new Map([[dailyJob.id, dailyJob]])
    );
    expect(daySummary.totalNetMinutes).toBe(420);
    expect(daySummary.totalDayPay).toBe(9500);
  });

  it('integrates shift-linked paid leave salary into totals without counting commuted days', () => {
    const hourlyJob = makeJob({
      id: 'hourly-paid',
      paymentType: 'hourly',
      salary: 1200,
      lateNightEnabled: false,
      transportEnabled: true,
      transportPerDay: 500,
      transportMonthlyCap: null,
    });
    // 10:15-16:00 with 45m break = 5h net -> ¥6,000 paid leave salary
    const paidShift = makeEntry({
      id: 'pl-shift',
      jobId: 'hourly-paid',
      date: '2026-12-10',
      isPaidLeave: true,
      paidLeaveHours: null,
      paidLeavePayOverride: null,
      startTime: '10:15',
      endTime: '16:00',
      breakMinutes: 45,
    });
    const hourlyReport = calculateMonthlyReport('2026-12', [hourlyJob], [paidShift]);
    expect(hourlyReport.jobs[0].paidLeaveCount).toBe(1);
    expect(hourlyReport.jobs[0].netMinutes).toBe(300);
    expect(hourlyReport.totalNetMinutes).toBe(300);
    expect(hourlyReport.jobs[0].paidLeavePay).toBe(6000);
    expect(hourlyReport.jobs[0].commutedDays).toBe(0);
    expect(hourlyReport.jobs[0].transportTotal).toBe(0);
    expect(hourlyReport.grandTotalPay).toBe(6000);

    const daySum = calculateDaySummary([paidShift], new Map([[hourlyJob.id, hourlyJob]]));
    expect(daySum.totalNetMinutes).toBe(300);
    expect(daySum.totalDayPay).toBe(6000);

    // Explicit paidLeaveHours also counts toward total report hours
    const manualHoursPaidLeave = makeEntry({
      id: 'pl-manual-hours',
      jobId: 'hourly-paid',
      date: '2026-12-12',
      isPaidLeave: true,
      paidLeaveHours: 6,
      paidLeavePayOverride: null,
      startTime: null,
      endTime: null,
      breakMinutes: 0,
    });
    const manualHoursReport = calculateMonthlyReport('2026-12', [hourlyJob], [manualHoursPaidLeave]);
    expect(manualHoursReport.totalNetMinutes).toBe(360);
    expect(manualHoursReport.jobs[0].paidLeavePay).toBe(7200);
    expect(manualHoursReport.jobs[0].commutedDays).toBe(0);

    // Daily-rate job paid leave counts daily salary & shift hours, excludes transport
    const dailyJob = makeJob({
      id: 'daily-paid',
      paymentType: 'daily',
      salary: 9500,
      lateNightEnabled: false,
      transportEnabled: true,
      transportPerDay: 600,
    });
    const dailyPaidShift = makeEntry({
      id: 'pl-daily',
      jobId: 'daily-paid',
      date: '2026-12-11',
      isPaidLeave: true,
      paidLeaveHours: null,
      paidLeavePayOverride: null,
      startTime: '09:00',
      endTime: '17:00',
      breakMinutes: 60,
    });
    const dailyReport = calculateMonthlyReport('2026-12', [dailyJob], [dailyPaidShift]);
    expect(dailyReport.jobs[0].netMinutes).toBe(420);
    expect(dailyReport.jobs[0].paidLeavePay).toBe(9500);
    expect(dailyReport.jobs[0].commutedDays).toBe(0);
    expect(dailyReport.jobs[0].transportTotal).toBe(0);
    expect(dailyReport.grandTotalPay).toBe(9500);
  });

  it('builds a 5-month rolling trend ending at the selected month across year boundaries', () => {
    const job = makeJob({ id: 'trend-job', salary: 1000, lateNightEnabled: false });
    const entries = [
      makeEntry({
        id: 't-sep',
        jobId: 'trend-job',
        date: '2026-09-10',
        startTime: '10:00',
        endTime: '14:00',
        breakMinutes: 0,
      }),
      makeEntry({
        id: 't-dec-work',
        jobId: 'trend-job',
        date: '2026-12-05',
        startTime: '10:00',
        endTime: '15:00',
        breakMinutes: 0,
      }),
      makeEntry({
        id: 't-dec-pl',
        jobId: 'trend-job',
        date: '2026-12-06',
        isPaidLeave: true,
        startTime: '10:00',
        endTime: '13:00',
        breakMinutes: 0,
      }),
      makeEntry({
        id: 't-jan',
        jobId: 'trend-job',
        date: '2027-01-03',
        startTime: '10:00',
        endTime: '16:00',
        breakMinutes: 0,
      }),
    ];

    const trend = calculateRollingMonthlyTrend(2027, 1, [job], entries, 5);
    expect(trend.map((p) => p.monthStr)).toEqual([
      '2026-09',
      '2026-10',
      '2026-11',
      '2026-12',
      '2027-01',
    ]);
    expect(trend.map((p) => p.shortLabel)).toEqual(['Sep', 'Oct', 'Nov', 'Dec', 'Jan']);
    expect(trend.map((p) => p.isSelected)).toEqual([false, false, false, false, true]);
    expect(trend[0].totalPay).toBe(4000);
    expect(trend[0].totalNetMinutes).toBe(240);
    expect(trend[1].totalPay).toBe(0);
    expect(trend[3].totalPay).toBe(8000);
    expect(trend[3].totalNetMinutes).toBe(480); // 5h worked + 3h 有給
    expect(trend[4].totalPay).toBe(6000);
    expect(trend[4].totalNetMinutes).toBe(360);
  });
});
