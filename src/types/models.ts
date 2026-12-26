export type PeriodType = 'short_term' | 'long_term';
export type PaymentType = 'hourly' | 'daily' | 'monthly';
export type JobIconType = 'food' | 'monogram';
export type TemplateIconType = 'food' | 'monogram' | 'time';

export type DayListMode = 'all_blank_off' | 'all_labeled_off' | 'shifts_only';
export type ExportDateFormat =
  | 'day_only'
  | 'M/D(ddd_jp)'
  | 'M月D日(ddd_jp)'
  | 'MM/DD(ddd_jp)'
  | 'MMM D (ddd_en)';
export type ExportTimeFormat = 'jp_hours_only' | 'jp_exact' | 'colon' | 'tilde';

export interface SyncRecord {
  id: string;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

export interface Job extends SyncRecord {
  name: string;
  iconType: JobIconType;
  iconValue: string;
  color: string;
  periodType: PeriodType;
  paymentType: PaymentType;
  salary: number;
  lateNightEnabled: boolean;
  transportEnabled: boolean;
  transportPerDay: number;
  transportMonthlyCap: number | null;
  startDate: string; // YYYY-MM-DD
  endDate: string | null; // YYYY-MM-DD or null for Present
  isArchived: boolean;
  notes: string;
  sortOrder: number;
}

export interface ShiftTemplate extends SyncRecord {
  jobId: string;
  title: string;
  iconType: TemplateIconType;
  iconValue: string;
  color: string;
  isAllDay: boolean;
  startTime: string; // HH:mm
  endTime: string; // HH:mm
  breakMinutes: number;
  location: string;
  exportTimeOverride: string | null;
  isArchived: boolean;
  sortOrder: number;
}

export interface ShiftEntry extends SyncRecord {
  date: string; // YYYY-MM-DD
  jobId: string;
  templateId: string | null;
  title: string;
  color: string;
  isPaidLeave: boolean;
  paidLeaveHours: number | null;
  paidLeavePayOverride: number | null;
  isAllDay: boolean;
  startTime: string | null;
  endTime: string | null;
  breakMinutes: number;
  location: string;
  notes: string;
}

export interface DayNote extends SyncRecord {
  date: string; // YYYY-MM-DD
  text: string;
  color: string;
}

export interface ExportPreset extends SyncRecord {
  name: string;
  jobId: string | null;
  headerTemplate: string;
  dayListMode: DayListMode;
  dateFormat: ExportDateFormat;
  timeFormat: ExportTimeFormat;
  timeSeparator: string;
  useFullwidthDigits: boolean;
  includeShiftTitle: boolean;
  includeBreak: boolean;
  offDayLabel: string;
  includeSummary: boolean;
  nextMonthPrefix: string;
  footerText: string;
}

export interface GoogleAccountProfile {
  email: string;
  name: string;
  picture?: string;
}

export interface SyncSnapshot {
  schemaVersion: 1;
  updatedAt: string;
  googleCalendarId?: string | null;
  jobs: Job[];
  shiftTemplates: ShiftTemplate[];
  shiftEntries: ShiftEntry[];
  dayNotes: DayNote[];
  exportPresets: ExportPreset[];
}

export interface AppSetting {
  key: string;
  value: unknown;
}

export type ThemeMode = 'dark' | 'light';
export type AppTab = 'calendar' | 'shifts' | 'jobs' | 'export' | 'reports';
