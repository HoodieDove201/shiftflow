import { useCallback, useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { ChevronLeft, ChevronRight, Pencil } from 'lucide-react';
import { useSync } from '../context/SyncContext';
import { db, saveShiftEntry, softDeleteShiftEntry } from '../db/database';
import {
  compareShiftEntries,
  formatMonthHeading,
  formatYearMonth,
  getLocalTodayStr,
  isJobActive,
  shiftYearMonth,
} from '../lib/dateUtils';
import { triggerLightHaptic } from '../lib/native/platform';
import { calculateMonthlyReport, formatYen } from '../lib/salary';
import { CalendarGrid } from '../components/calendar/CalendarGrid';
import { DayDetailPanel } from '../components/calendar/DayDetailSheet';
import { isCustomBrush, PaintDock, type PaintBrush } from '../components/calendar/PaintDock';
import { HeaderSyncActions } from '../components/layout/HeaderSyncActions';
import type { DayNote, ShiftEntry } from '../types/models';

interface CalendarPageProps {
  onNavigateToJobs: () => void;
  onOpenSettings: () => void;
}

export function CalendarPage({ onNavigateToJobs, onOpenSettings }: CalendarPageProps) {
  const { colorWeekends } = useSync();
  const todayStr = getLocalTodayStr();
  const [viewDate, setViewDate] = useState(() => {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() + 1 };
  });
  const [selectedDate, setSelectedDate] = useState<string | null>(todayStr);
  const [mobileSheetDate, setMobileSheetDate] = useState<string | null>(null);
  const [paintMode, setPaintMode] = useState(false);
  const [activeBrush, setActiveBrush] = useState<PaintBrush>(null);
  const [paidLeaveJobId, setPaidLeaveJobId] = useState('');

  const jobs = useLiveQuery(async () => {
    const rows = await db.jobs.toArray();
    return rows.filter(isJobActive).sort((a, b) => a.sortOrder - b.sortOrder);
  }, []);

  const allJobsIncludingArchived = useLiveQuery(async () => {
    const rows = await db.jobs.toArray();
    return rows.filter((j) => !j.deletedAt).sort((a, b) => a.sortOrder - b.sortOrder);
  }, []);

  const templates = useLiveQuery(async () => {
    const rows = await db.shiftTemplates.toArray();
    return rows.filter((t) => !t.deletedAt && !t.isArchived).sort((a, b) => a.sortOrder - b.sortOrder);
  }, []);

  const entries = useLiveQuery(async () => {
    const rows = await db.shiftEntries.toArray();
    return rows.filter((e) => !e.deletedAt);
  }, []);

  const dayNotes = useLiveQuery(async () => {
    const rows = await db.dayNotes.toArray();
    return rows.filter((n) => !n.deletedAt);
  }, []);

  const activeJobs = useMemo(() => jobs ?? [], [jobs]);
  const allJobs = allJobsIncludingArchived ?? [];
  const activeJobIdSet = useMemo(() => new Set(activeJobs.map((j) => j.id)), [activeJobs]);
  const activeTemplates = useMemo(
    () => (templates ?? []).filter((t) => activeJobIdSet.has(t.jobId)),
    [activeJobIdSet, templates]
  );
  const allEntries = entries ?? [];
  const allNotes = dayNotes ?? [];

  useEffect(() => {
    if (activeJobs.length === 0) return;
    if (!paidLeaveJobId || !activeJobIdSet.has(paidLeaveJobId)) {
      setPaidLeaveJobId(activeJobs[0].id);
    }
  }, [activeJobIdSet, activeJobs, paidLeaveJobId]);

  const togglePaintMode = useCallback(
    (next?: boolean) => {
      setPaintMode((prev) => {
        const target = next ?? !prev;
        if (target && !prev) {
          if (activeJobs.length === 0) {
            onNavigateToJobs();
            return false;
          }
          setMobileSheetDate(null);
          if (activeTemplates.length > 0) {
            setActiveBrush({ kind: 'template', template: activeTemplates[0] });
          } else {
            setActiveBrush({ kind: 'paid_leave', job: activeJobs[0] });
          }
        }
        return target;
      });
    },
    [activeJobs, activeTemplates, onNavigateToJobs]
  );

  useEffect(() => {
    if (!paintMode || activeBrush?.kind !== 'template') return;
    const latest = activeTemplates.find((t) => t.id === activeBrush.template.id);
    if (!latest) {
      setActiveBrush(null);
      return;
    }
    if (latest.updatedAt !== activeBrush.template.updatedAt) {
      setActiveBrush({ ...activeBrush, template: latest });
    }
  }, [activeBrush, activeTemplates, paintMode]);

  const entriesByDate = useMemo(() => {
    const map = new Map<string, ShiftEntry[]>();
    for (const e of allEntries) {
      const list = map.get(e.date) ?? [];
      list.push(e);
      map.set(e.date, list);
    }
    for (const list of map.values()) {
      list.sort(compareShiftEntries);
    }
    return map;
  }, [allEntries]);

  const notesByDate = useMemo(() => {
    const map = new Map<string, DayNote[]>();
    for (const n of allNotes) {
      const list = map.get(n.date) ?? [];
      list.push(n);
      map.set(n.date, list);
    }
    return map;
  }, [allNotes]);

  const shiftMonth = (delta: number) => {
    setViewDate((prev) => shiftYearMonth(prev, delta));
  };

  const jumpToToday = () => {
    const now = new Date();
    setViewDate({ year: now.getFullYear(), month: now.getMonth() + 1 });
    setSelectedDate(todayStr);
  };

  // Desktop keyboard shortcuts
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;

      if (e.key === 'ArrowLeft') {
        shiftMonth(-1);
      } else if (e.key === 'ArrowRight') {
        shiftMonth(1);
      } else if (e.key === 'e' || e.key === 'E') {
        togglePaintMode();
      } else if (e.key === 'Escape') {
        setPaintMode(false);
        setMobileSheetDate(null);
      } else if (paintMode && e.key >= '1' && e.key <= '9') {
        const idx = Number(e.key) - 1;
        if (activeTemplates[idx]) {
          setActiveBrush({ kind: 'template', template: activeTemplates[idx] });
        }
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [activeTemplates, paintMode, togglePaintMode]);

  const handleSelectDate = async (dateStr: string) => {
    setSelectedDate(dateStr);

    if (!paintMode) {
      if (window.innerWidth < 1024) {
        setMobileSheetDate(dateStr);
      }
      return;
    }

    const dayList = entriesByDate.get(dateStr) ?? [];

    if (!activeBrush) {
      // Deselected brush: tapping a day with 1 shift removes it; if multiple, user can tap specific pill
      if (dayList.length === 1) {
        triggerLightHaptic();
        await softDeleteShiftEntry(dayList[0].id);
      }
      return;
    }

    if (activeBrush.kind === 'template') {
      const tmpl = activeBrush.template;
      const isCustom = isCustomBrush(activeBrush);
      const effectiveStart = activeBrush.customStartTime ?? tmpl.startTime;
      const effectiveEnd = activeBrush.customEndTime ?? tmpl.endTime;
      const effectiveBreak = activeBrush.customBreakMinutes ?? tmpl.breakMinutes;
      const effectiveIsAllDay = isCustom ? false : tmpl.isAllDay;

      const existingSame = isCustom
        ? dayList.find(
            (e) =>
              !e.isPaidLeave &&
              e.jobId === tmpl.jobId &&
              e.title === tmpl.title &&
              e.startTime === effectiveStart &&
              e.endTime === effectiveEnd &&
              e.breakMinutes === effectiveBreak
          )
        : dayList.find((e) => !e.isPaidLeave && e.templateId === tmpl.id);

      triggerLightHaptic();
      if (existingSame) {
        await softDeleteShiftEntry(existingSame.id);
      } else {
        await saveShiftEntry({
          date: dateStr,
          jobId: tmpl.jobId,
          templateId: isCustom ? null : tmpl.id,
          title: tmpl.title,
          color: tmpl.color,
          isPaidLeave: false,
          paidLeaveHours: null,
          paidLeavePayOverride: null,
          isAllDay: effectiveIsAllDay,
          startTime: effectiveIsAllDay ? null : effectiveStart,
          endTime: effectiveIsAllDay ? null : effectiveEnd,
          breakMinutes: effectiveBreak,
          location: tmpl.location,
          notes: '',
        });
      }
      return;
    }

    if (activeBrush.kind === 'paid_leave') {
      const targetJob = activeBrush.job;
      const existingPaid = dayList.find((e) => e.isPaidLeave && e.jobId === targetJob.id);
      triggerLightHaptic();
      if (existingPaid) {
        await softDeleteShiftEntry(existingPaid.id);
      } else {
        await saveShiftEntry({
          date: dateStr,
          jobId: targetJob.id,
          templateId: null,
          title: '有給',
          color: '#14B8A6',
          isPaidLeave: true,
          paidLeaveHours: null,
          paidLeavePayOverride: null,
          isAllDay: false,
          startTime: null,
          endTime: null,
          breakMinutes: 0,
          location: '',
          notes: '',
        });
      }
    }
  };

  const monthHeading = formatMonthHeading(viewDate.year, viewDate.month);

  const monthStr = formatYearMonth(viewDate.year, viewDate.month);
  const monthlyPay = useMemo(() => {
    if (!allJobs.length || !allEntries.length) return 0;
    return calculateMonthlyReport(monthStr, allJobs, allEntries).grandTotalPay;
  }, [allEntries, allJobs, monthStr]);

  return (
    <div className="flex-1 min-h-0 flex overflow-hidden relative">
      {/* Main Calendar Pane */}
      <div className="flex-1 min-w-0 min-h-0 flex flex-col">
        {/* Single-Row Native Header (Layout 1 — Merged Minimalist, logo-free) */}
        <div className="px-3 sm:px-5 py-2 safe-top flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)] shrink-0">
          <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
            <button
              type="button"
              onClick={() => shiftMonth(-1)}
              aria-label="Previous month"
              className="hidden lg:flex w-8 h-8 rounded-full bg-[var(--bg-surface)] border border-[var(--border-subtle)] items-center justify-center hover:bg-[var(--bg-elevated)] cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <h1 className="text-[19px] sm:text-xl font-bold tracking-tight lg:min-w-[92px] text-left lg:text-center truncate">
              {monthHeading}
            </h1>
            {monthlyPay > 0 && (
              <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-[var(--success-text)] text-[10px] font-semibold tabular-nums shrink-0">
                {formatYen(monthlyPay)}
              </span>
            )}
            <button
              type="button"
              onClick={() => shiftMonth(1)}
              aria-label="Next month"
              className="hidden lg:flex w-8 h-8 rounded-full bg-[var(--bg-surface)] border border-[var(--border-subtle)] items-center justify-center hover:bg-[var(--bg-elevated)] cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={jumpToToday}
              className="h-7 lg:h-8 px-2.5 lg:px-3 rounded-full bg-[var(--bg-surface)] border border-[var(--border-strong)] text-[11px] lg:text-xs font-semibold hover:bg-[var(--bg-elevated)] cursor-pointer"
            >
              Today
            </button>
            <HeaderSyncActions onOpenSettings={onOpenSettings} />
            <button
              type="button"
              onClick={() => togglePaintMode()}
              className={`hidden lg:inline-flex items-center gap-1.5 h-8 px-3.5 rounded-full text-xs font-semibold transition cursor-pointer ${
                paintMode
                  ? 'bg-blue-600 text-white'
                  : 'bg-[var(--bg-surface)] border border-[var(--border-subtle)] hover:bg-[var(--bg-elevated)]'
              }`}
            >
              <Pencil className="w-3.5 h-3.5" />
              <span>{paintMode ? 'Done Painting' : 'Paint Mode (E)'}</span>
            </button>
          </div>
        </div>

        <CalendarGrid
          year={viewDate.year}
          month={viewDate.month}
          todayStr={todayStr}
          selectedDate={selectedDate}
          paintMode={paintMode}
          deselectEraseMode={paintMode && activeBrush == null}
          colorWeekends={colorWeekends}
          entriesByDate={entriesByDate}
          notesByDate={notesByDate}
          onSelectDate={(d) => void handleSelectDate(d)}
          onRemoveEntryInPaint={(entry) => {
            triggerLightHaptic();
            void softDeleteShiftEntry(entry.id);
          }}
          onSwipeMonth={shiftMonth}
        />

        {/* Paint Mode In-Flow Bottom Picker Dock (never blocks calendar dates) */}
        <PaintDock
          open={paintMode}
          jobs={activeJobs}
          templates={activeTemplates}
          activeBrush={activeBrush}
          paidLeaveJobId={paidLeaveJobId}
          onChangePaidLeaveJobId={setPaidLeaveJobId}
          onSelectBrush={setActiveBrush}
          onClose={() => setPaintMode(false)}
        />
      </div>

      {/* Desktop Right Inspector Pane */}
      <aside className="hidden lg:block w-[360px] border-l border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-y-auto p-5 shrink-0">
        {allJobs.length === 0 ? (
          <div className="rounded-2xl bg-[var(--bg-elevated)] p-5 text-center space-y-3">
            <p className="text-sm font-semibold">Welcome to ShiftFlow</p>
            <p className="text-xs text-[var(--text-secondary)]">
              Add your first part-time job to start painting shifts onto the calendar.
            </p>
            <button
              type="button"
              onClick={onNavigateToJobs}
              className="h-9 px-4 rounded-xl bg-blue-600 text-white text-xs font-semibold cursor-pointer"
            >
              Add Part-Time Job
            </button>
          </div>
        ) : (
          <DayDetailPanel
            dateStr={selectedDate}
            jobs={allJobs}
            templates={activeTemplates}
            entries={selectedDate ? entriesByDate.get(selectedDate) ?? [] : []}
            notes={selectedDate ? notesByDate.get(selectedDate) ?? [] : []}
          />
        )}
      </aside>

      {/* Mobile Floating Pencil FAB (Design C blue gradient above capsule dock) */}
      {!paintMode && (
        <button
          type="button"
          aria-label="Enter Paint Mode"
          onClick={() => togglePaintMode(true)}
          className="lg:hidden fixed right-4 bottom-[calc(82px+env(safe-area-inset-bottom))] z-20 w-13 h-13 rounded-full bg-gradient-to-br from-blue-500 to-blue-600 text-white shadow-xl shadow-blue-500/30 flex items-center justify-center hover:scale-105 active:scale-95 transition cursor-pointer"
        >
          <Pencil className="w-5 h-5" />
        </button>
      )}

      {/* Mobile Day Detail Bottom Sheet */}
      {mobileSheetDate && !paintMode && (
        <div
          className="lg:hidden fixed inset-0 z-40 bg-black/60 backdrop-blur-xs flex items-end"
          onClick={() => setMobileSheetDate(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-h-[82dvh] overflow-y-auto rounded-t-3xl bg-[var(--bg-surface)] border-t border-[var(--border-subtle)] p-5 safe-bottom"
          >
            <DayDetailPanel
              dateStr={mobileSheetDate}
              jobs={allJobs}
              templates={activeTemplates}
              entries={entriesByDate.get(mobileSheetDate) ?? []}
              notes={notesByDate.get(mobileSheetDate) ?? []}
              isMobileSheet
              onClose={() => setMobileSheetDate(null)}
            />
          </div>
        </div>
      )}
    </div>
  );
}
