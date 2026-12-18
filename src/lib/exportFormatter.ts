import type {
  ExportDateFormat,
  ExportPreset,
  ExportTimeFormat,
  Job,
  ShiftEntry,
  ShiftTemplate,
} from '../types/models';
import { calculateShiftMinutes, formatMinutesToHoursLabel } from './salary';

const JP_DAYS = ['日', '月', '火', '水', '木', '金', '土'] as const;
const EN_DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;
const EN_MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;
const EN_MONTHS_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

export interface NextMonthSpilloverRange {
  enabled: boolean;
  startDay: number;
  endDay: number;
}

export interface FormatShiftExportInput {
  month: string; // YYYY-MM
  job: Job | null; // null = All Jobs
  preset: ExportPreset;
  entries: ShiftEntry[];
  templatesById?: Map<string, ShiftTemplate>;
  nextMonthRange?: NextMonthSpilloverRange;
}

export function toFullwidthDigits(text: string): string {
  return text.replace(/[0-9]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) + 0xfee0));
}

function getDaysInMonth(year: number, monthNum: number): number {
  return new Date(Date.UTC(year, monthNum, 0)).getUTCDate();
}

function getNextMonthString(month: string): string {
  const [y, m] = month.split('-').map(Number);
  if (m === 12) return `${y + 1}-01`;
  return `${y}-${String(m + 1).padStart(2, '0')}`;
}

function formatDateLabel(
  year: number,
  monthNum: number,
  day: number,
  dateFormat: ExportDateFormat
): string {
  const dow = new Date(Date.UTC(year, monthNum - 1, day)).getUTCDay();
  const jpDow = JP_DAYS[dow];
  const enDow = EN_DAYS[dow];

  switch (dateFormat) {
    case 'day_only':
      return String(day);
    case 'M/D(ddd_jp)':
      return `${monthNum}/${day}(${jpDow})`;
    case 'M月D日(ddd_jp)':
      return `${monthNum}月${day}日(${jpDow})`;
    case 'MM/DD(ddd_jp)':
      return `${String(monthNum).padStart(2, '0')}/${String(day).padStart(2, '0')}(${jpDow})`;
    case 'MMM D (ddd_en)':
      return `${EN_MONTHS_SHORT[monthNum - 1]} ${day} (${enDow})`;
  }
}

function formatJpClock(timeStr: string, hoursOnly: boolean, fullwidth: boolean): string {
  const [hStr, mStr] = timeStr.split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  const raw = hoursOnly || m === 0 ? `${h}時` : `${h}時${m}分`;
  return fullwidth ? toFullwidthDigits(raw) : raw;
}

function formatEntryTimeRange(
  entry: ShiftEntry,
  preset: ExportPreset,
  template?: ShiftTemplate
): string {
  if (template?.exportTimeOverride && template.exportTimeOverride.trim().length > 0) {
    const raw = template.exportTimeOverride.trim();
    return preset.useFullwidthDigits ? toFullwidthDigits(raw) : raw;
  }

  if (entry.isAllDay) {
    return preset.timeFormat === 'jp_hours_only' || preset.timeFormat === 'jp_exact'
      ? '終日'
      : 'All Day';
  }

  const start = entry.startTime ?? '00:00';
  const end = entry.endTime ?? '00:00';

  const tf: ExportTimeFormat = preset.timeFormat;
  if (tf === 'jp_hours_only') {
    return `${formatJpClock(start, true, preset.useFullwidthDigits)}から${formatJpClock(
      end,
      true,
      preset.useFullwidthDigits
    )}まで`;
  }
  if (tf === 'jp_exact') {
    return `${formatJpClock(start, false, preset.useFullwidthDigits)}から${formatJpClock(
      end,
      false,
      preset.useFullwidthDigits
    )}まで`;
  }
  if (tf === 'tilde') {
    return `${start}〜${end}`;
  }
  const sep = preset.timeSeparator ?? '-';
  return `${start}${sep}${end}`;
}

function formatHeader(month: string, job: Job | null, preset: ExportPreset): string {
  const [yearStr, monthStr] = month.split('-');
  const yearNum = Number(yearStr);
  const monthNum = Number(monthStr);
  const monthNumStr = String(monthNum);
  const monthJp = `${monthNumStr}月`;
  const monthEn = EN_MONTHS[monthNum - 1] ?? monthStr;
  const jobName = job ? job.name : 'All Jobs';

  const rendered = preset.headerTemplate
    .replaceAll('{year}', String(yearNum))
    .replaceAll('{month_num}', monthNumStr)
    .replaceAll('{month_jp}', monthJp)
    .replaceAll('{month_en}', monthEn)
    .replaceAll('{job}', jobName);

  // Match Japanese full-width month style (e.g. １２月のシフト) when fullwidth digits is enabled
  // and the header is in Japanese (contains 月 or Japanese text).
  if (preset.useFullwidthDigits && (preset.timeFormat === 'jp_hours_only' || preset.timeFormat === 'jp_exact')) {
    return toFullwidthDigits(rendered);
  }
  return rendered;
}

function buildMonthLines(
  year: number,
  monthNum: number,
  startDay: number,
  endDay: number,
  entriesByDate: Map<string, ShiftEntry[]>,
  preset: ExportPreset,
  templatesById?: Map<string, ShiftTemplate>
): { lines: string[]; shiftCount: number; paidLeaveCount: number; netMinutes: number } {
  const lines: string[] = [];
  let shiftCount = 0;
  let paidLeaveCount = 0;
  let netMinutes = 0;

  const isJapaneseManagerDayOnly =
    preset.dateFormat === 'day_only' &&
    (preset.timeFormat === 'jp_hours_only' || preset.timeFormat === 'jp_exact');
  // In the user's screenshot, day numbers are separated from Japanese text by spaces (e.g. "2  １６時から２２時まで" or ideographic space).
  // Using two spaces or full-width space keeps alignment super crisp on LINE & notes apps.
  const gap = isJapaneseManagerDayOnly ? '　' : ' ';

  for (let day = startDay; day <= endDay; day += 1) {
    const dateStr = `${year}-${String(monthNum).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    const dayEntries = (entriesByDate.get(dateStr) ?? []).slice().sort((a, b) => {
      if (a.isPaidLeave !== b.isPaidLeave) return a.isPaidLeave ? -1 : 1;
      return (a.startTime ?? '').localeCompare(b.startTime ?? '');
    });

    const dateLabel = formatDateLabel(year, monthNum, day, preset.dateFormat);

    if (dayEntries.length === 0) {
      if (preset.dayListMode === 'all_blank_off') {
        lines.push(dateLabel);
      } else if (preset.dayListMode === 'all_labeled_off') {
        const offText = preset.offDayLabel.trim() || '休み';
        lines.push(`${dateLabel}${gap}${offText}`);
      }
      continue;
    }

    // Strict Paid Leave rule:
    // Whenever a day has paid leave, ALWAYS export strictly as "{date}{gap}有給"
    // — never append shift title, times, or break.
    const hasPaidLeave = dayEntries.some((e) => e.isPaidLeave);
    const nonPaidEntries = dayEntries.filter((e) => !e.isPaidLeave);

    if (hasPaidLeave && nonPaidEntries.length === 0) {
      paidLeaveCount += dayEntries.length;
      lines.push(`${dateLabel}${gap}有給`);
      continue;
    }

    const parts: string[] = [];
    for (const entry of dayEntries) {
      if (entry.isPaidLeave) {
        paidLeaveCount += 1;
        parts.push('有給');
        continue;
      }

      shiftCount += 1;
      const tmpl = entry.templateId ? templatesById?.get(entry.templateId) : undefined;
      netMinutes += calculateShiftMinutes(
        entry.startTime,
        entry.endTime,
        entry.breakMinutes,
        entry.isAllDay
      ).netMinutes;

      let item = formatEntryTimeRange(entry, preset, tmpl);
      if (preset.includeShiftTitle && entry.title.trim()) {
        item = `${entry.title.trim()} ${item}`;
      }
      if (preset.includeBreak && entry.breakMinutes > 0) {
        const isJpLabel =
          preset.timeFormat === 'jp_hours_only' ||
          preset.timeFormat === 'jp_exact' ||
          preset.dateFormat === 'M/D(ddd_jp)' ||
          preset.dateFormat === 'M月D日(ddd_jp)' ||
          preset.dateFormat === 'MM/DD(ddd_jp)';
        const brk = isJpLabel
          ? `(休憩${entry.breakMinutes}分)`
          : `(break ${entry.breakMinutes}m)`;
        item = `${item} ${brk}`;
      }
      parts.push(item);
    }

    lines.push(`${dateLabel}${gap}${parts.join(' / ')}`);
  }

  return { lines, shiftCount, paidLeaveCount, netMinutes };
}

export function formatShiftExport({
  month,
  job,
  preset,
  entries,
  templatesById,
  nextMonthRange,
}: FormatShiftExportInput): string {
  const [yearNum, monthNum] = month.split('-').map(Number);
  const lastDay = getDaysInMonth(yearNum, monthNum);

  const filteredEntries = entries.filter((e) => {
    if (e.deletedAt) return false;
    if (job && e.jobId !== job.id) return false;
    return true;
  });

  const entriesByDate = new Map<string, ShiftEntry[]>();
  for (const e of filteredEntries) {
    const list = entriesByDate.get(e.date) ?? [];
    list.push(e);
    entriesByDate.set(e.date, list);
  }

  const header = formatHeader(month, job, preset);
  const mainResult = buildMonthLines(
    yearNum,
    monthNum,
    1,
    lastDay,
    entriesByDate,
    preset,
    templatesById
  );

  const sections: string[] = [];
  if (header.trim()) {
    sections.push(header.trim());
  }
  if (mainResult.lines.length > 0) {
    sections.push(mainResult.lines.join('\n'));
  }

  let totalShifts = mainResult.shiftCount;
  let totalPaidLeave = mainResult.paidLeaveCount;
  let totalNetMinutes = mainResult.netMinutes;

  if (nextMonthRange?.enabled) {
    const nextMonth = getNextMonthString(month);
    const [nextY, nextM] = nextMonth.split('-').map(Number);
    const nextMaxDay = getDaysInMonth(nextY, nextM);
    const startD = Math.max(1, Math.min(nextMaxDay, Math.floor(nextMonthRange.startDay)));
    const endD = Math.max(startD, Math.min(nextMaxDay, Math.floor(nextMonthRange.endDay)));

    const nextResult = buildMonthLines(
      nextY,
      nextM,
      startD,
      endD,
      entriesByDate,
      preset,
      templatesById
    );
    totalShifts += nextResult.shiftCount;
    totalPaidLeave += nextResult.paidLeaveCount;
    totalNetMinutes += nextResult.netMinutes;

    const prefix = preset.nextMonthPrefix || '->';
    const nextHeader = `${prefix}${nextM}月`;
    const nextBlock =
      nextResult.lines.length > 0 ? `${nextHeader}\n${nextResult.lines.join('\n')}` : nextHeader;
    sections.push(nextBlock);
  }

  if (preset.includeSummary) {
    const isJp = preset.timeFormat === 'jp_hours_only' || preset.timeFormat === 'jp_exact';
    if (isJp) {
      const hoursLabel = formatMinutesToHoursLabel(totalNetMinutes);
      const yuukyuPart = totalPaidLeave > 0 ? ` / 有給 ${totalPaidLeave}日` : '';
      sections.push(`合計: ${totalShifts}回 (${hoursLabel})${yuukyuPart}`);
    } else {
      const hoursLabel = formatMinutesToHoursLabel(totalNetMinutes);
      const yuukyuPart = totalPaidLeave > 0 ? ` · 有給 ${totalPaidLeave}` : '';
      sections.push(`Total: ${totalShifts} shifts (${hoursLabel})${yuukyuPart}`);
    }
  }

  if (preset.footerText.trim()) {
    sections.push(preset.footerText.trim());
  }

  return sections.join('\n\n');
}
