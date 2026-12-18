import { describe, expect, it } from 'vitest';
import type { ExportPreset, Job, ShiftEntry } from '../types/models';
import { formatShiftExport } from './exportFormatter';

const now = '2026-12-01T00:00:00.000Z';

const baseJob: Job = {
  id: 'job-grill',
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
};

const managerPreset: ExportPreset = {
  id: 'preset-1',
  createdAt: now,
  updatedAt: now,
  deletedAt: null,
  name: 'Manager Format',
  jobId: 'job-grill',
  headerTemplate: '{month_num}月のシフト',
  dayListMode: 'all_blank_off',
  dateFormat: 'day_only',
  timeFormat: 'jp_hours_only',
  timeSeparator: '-',
  useFullwidthDigits: true,
  includeShiftTitle: false,
  includeBreak: false,
  offDayLabel: '休み',
  includeSummary: false,
  nextMonthPrefix: '->',
  footerText: 'どうぞよろしくお願いいたします。',
};

function entry(
  date: string,
  opts: Partial<ShiftEntry> = {}
): ShiftEntry {
  return {
    id: `e-${date}-${Math.random()}`,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
    date,
    jobId: 'job-grill',
    templateId: null,
    title: 'G Shift',
    color: '#2563EB',
    isPaidLeave: false,
    paidLeaveHours: null,
    paidLeavePayOverride: null,
    isAllDay: false,
    startTime: '10:00',
    endTime: '16:00',
    breakMinutes: 45,
    location: '',
    notes: '',
    ...opts,
  };
}

describe('formatShiftExport', () => {
  it('matches the exact Japanese manager shift format with 有給 and next-month spillover', () => {
    const entries: ShiftEntry[] = [
      entry('2026-12-02', { startTime: '16:00', endTime: '22:00' }),
      entry('2026-12-06', { startTime: '10:00', endTime: '16:00' }),
      entry('2026-12-09', { isPaidLeave: true, title: 'Paid Leave' }),
      entry('2026-12-13', { isPaidLeave: true, title: 'Paid Leave' }),
      entry('2026-12-14', { startTime: '16:00', endTime: '22:00' }),
      entry('2026-12-17', { startTime: '10:15', endTime: '16:00' }),
      entry('2027-01-04', { startTime: '16:00', endTime: '22:00' }),
      entry('2027-01-05', { startTime: '10:00', endTime: '16:00' }),
      entry('2027-01-06', { startTime: '16:00', endTime: '22:00' }),
    ];

    const out = formatShiftExport({
      month: '2026-12',
      job: baseJob,
      preset: managerPreset,
      entries,
      nextMonthRange: { enabled: true, startDay: 3, endDay: 6 },
    });

    expect(out.startsWith('１２月のシフト\n\n1\n2　１６時から２２時まで\n3\n4\n5\n6　１０時から１６時まで\n7\n8\n9　有給')).toBe(true);
    expect(out).toContain('\n13　有給\n14　１６時から２２時まで');
    expect(out).toContain('\n17　１０時から１６時まで');
    expect(out).toContain(
      '\n31\n\n->1月\n3\n4　１６時から２２時まで\n5　１０時から１６時まで\n6　１６時から２２時まで\n\nどうぞよろしくお願いいたします。'
    );
  });

  it('strictly exports paid leave as 有給 only even when title and break flags are enabled', () => {
    const strictPreset: ExportPreset = {
      ...managerPreset,
      dayListMode: 'shifts_only',
      dateFormat: 'M/D(ddd_jp)',
      timeFormat: 'colon',
      useFullwidthDigits: false,
      includeShiftTitle: true,
      includeBreak: true,
    };

    const entries: ShiftEntry[] = [
      entry('2027-01-05', { title: 'G Morning', startTime: '10:15', endTime: '16:00', breakMinutes: 45 }),
      entry('2027-01-10', { isPaidLeave: true, title: 'ShouldNotAppear', breakMinutes: 60 }),
    ];

    const out = formatShiftExport({
      month: '2027-01',
      job: baseJob,
      preset: strictPreset,
      entries,
    });

    expect(out).toContain('1/5(火) G Morning 10:15-16:00 (休憩45分)');
    expect(out).toContain('\n1/10(日) 有給\n');
    expect(out).not.toContain('ShouldNotAppear');
  });
});
