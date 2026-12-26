import { type TouchEvent, useEffect, useRef } from 'react';
import { getColorOption } from '../../lib/icons';
import { getJapaneseHoliday } from '../../lib/jpHolidays';
import { triggerLightHaptic } from '../../lib/native/platform';
import type { DayNote, ShiftEntry } from '../../types/models';

interface CalendarCell {
  dateStr: string; // YYYY-MM-DD
  day: number;
  inCurrentMonth: boolean;
}

interface CalendarGridProps {
  year: number;
  month: number; // 1..12
  todayStr: string;
  selectedDate: string | null;
  paintMode: boolean;
  deselectEraseMode: boolean;
  colorWeekends?: boolean;
  entriesByDate: Map<string, ShiftEntry[]>;
  notesByDate: Map<string, DayNote[]>;
  onSelectDate: (dateStr: string) => void;
  onRemoveEntryInPaint: (entry: ShiftEntry) => void;
  onSwipeMonth?: (delta: -1 | 1) => void;
}

const WEEKDAYS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'] as const;

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return `rgba(59, 130, 246, ${alpha})`;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  if ([r, g, b].some((n) => Number.isNaN(n))) return `rgba(59, 130, 246, ${alpha})`;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function buildMondayStartMonthCells(year: number, month: number): CalendarCell[] {
  const firstDowSun0 = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
  const leadingOffset = (firstDowSun0 + 6) % 7; // Monday=0 .. Sunday=6
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const totalCells = Math.ceil((leadingOffset + daysInMonth) / 7) * 7;

  const cells: CalendarCell[] = [];
  for (let i = 0; i < totalCells; i += 1) {
    const dt = new Date(Date.UTC(year, month - 1, 1 - leadingOffset + i));
    const y = dt.getUTCFullYear();
    const m = dt.getUTCMonth() + 1;
    const d = dt.getUTCDate();
    const dateStr = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    cells.push({
      dateStr,
      day: d,
      inCurrentMonth: y === year && m === month,
    });
  }
  return cells;
}

export function CalendarGrid({
  year,
  month,
  todayStr,
  selectedDate,
  paintMode,
  deselectEraseMode,
  colorWeekends = true,
  entriesByDate,
  notesByDate,
  onSelectDate,
  onRemoveEntryInPaint,
  onSwipeMonth,
}: CalendarGridProps) {
  const cells = buildMondayStartMonthCells(year, month);
  const weeksCount = cells.length / 7;
  const containerRef = useRef<HTMLDivElement | null>(null);
  const touchStartRef = useRef<{ x: number; y: number; time: number } | null>(null);
  const lastSwipeAtRef = useRef(0);
  const wheelAccumRef = useRef(0);
  const lastWheelEventAtRef = useRef(0);
  const lastWheelSwitchAtRef = useRef(0);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || !onSwipeMonth) return;

    const handleWheel = (e: WheelEvent) => {
      if (e.ctrlKey) return;
      const dominant = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
      if (dominant === 0) return;

      e.preventDefault();

      const now = Date.now();
      if (now - lastWheelSwitchAtRef.current < 380) {
        return;
      }

      if (now - lastWheelEventAtRef.current > 180) {
        wheelAccumRef.current = 0;
      }
      lastWheelEventAtRef.current = now;

      const scale = e.deltaMode === 1 ? 24 : e.deltaMode === 2 ? 400 : 1;
      wheelAccumRef.current += dominant * scale;

      if (Math.abs(wheelAccumRef.current) >= 40) {
        const delta: -1 | 1 = wheelAccumRef.current > 0 ? 1 : -1;
        wheelAccumRef.current = 0;
        lastWheelSwitchAtRef.current = now;
        onSwipeMonth(delta);
      }
    };

    el.addEventListener('wheel', handleWheel, { passive: false });
    return () => el.removeEventListener('wheel', handleWheel);
  }, [onSwipeMonth]);

  const handleTouchStart = (e: TouchEvent<HTMLDivElement>) => {
    if (!onSwipeMonth || e.touches.length !== 1) {
      touchStartRef.current = null;
      return;
    }
    const touch = e.touches[0];
    touchStartRef.current = { x: touch.clientX, y: touch.clientY, time: Date.now() };
  };

  const handleTouchEnd = (e: TouchEvent<HTMLDivElement>) => {
    if (!onSwipeMonth || !touchStartRef.current || e.changedTouches.length === 0) return;
    const start = touchStartRef.current;
    touchStartRef.current = null;
    const touch = e.changedTouches[0];
    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;
    const elapsed = Date.now() - start.time;

    if (elapsed <= 1200 && Math.abs(dy) >= 40 && Math.abs(dy) > Math.abs(dx) * 1.3) {
      lastSwipeAtRef.current = Date.now();
      triggerLightHaptic();
      // Swipe UP (dy < 0) => next month (+1); Swipe DOWN (dy > 0) => previous month (-1)
      onSwipeMonth(dy < 0 ? 1 : -1);
    }
  };

  return (
    <div
      ref={containerRef}
      className="flex-1 min-h-0 flex flex-col select-none overscroll-y-contain"
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
    >
      {/* Weekday Header */}
      <div className="grid grid-cols-7 border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)] shrink-0">
        {WEEKDAYS.map((w, idx) => (
          <div
            key={`${w}-${idx}`}
            className={`py-1.5 text-center text-[11px] font-semibold tracking-wider ${
              idx >= 5 && colorWeekends
                ? 'text-[var(--weekend-text)]'
                : idx >= 5
                ? 'text-[var(--text-secondary)]'
                : 'text-[var(--text-muted)]'
            }`}
          >
            {w}
          </div>
        ))}
      </div>

      {/* Month Grid */}
      <div
        className="flex-1 min-h-0 grid grid-cols-7"
        style={{ gridTemplateRows: `repeat(${weeksCount}, minmax(0, 1fr))` }}
      >
        {cells.map((cell, cellIdx) => {
          const isWeekend = cellIdx % 7 >= 5;
          const holiday = getJapaneseHoliday(cell.dateStr);
          const dayEntries = entriesByDate.get(cell.dateStr) ?? [];
          const dayNotes = notesByDate.get(cell.dateStr) ?? [];
          const isToday = cell.dateStr === todayStr;
          const isSelected = cell.dateStr === selectedDate && !paintMode;

          return (
            <div
              key={cell.dateStr}
              role="button"
              tabIndex={0}
              onClick={() => {
                if (Date.now() - lastSwipeAtRef.current < 350) return;
                onSelectDate(cell.dateStr);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onSelectDate(cell.dateStr);
                }
              }}
              style={
                holiday
                  ? { backgroundColor: 'var(--holiday-bg)' }
                  : undefined
              }
              className={`border-r border-b border-[var(--border-subtle)] px-0.5 py-1 sm:p-1.5 flex flex-col gap-0.5 overflow-hidden transition cursor-pointer ${
                !cell.inCurrentMonth ? 'opacity-35' : ''
              } ${isSelected ? 'ring-2 ring-inset ring-blue-400/90 bg-blue-500/10 relative z-10' : ''} ${
                !holiday && !isSelected ? 'hover:bg-[var(--bg-surface)]/70' : ''
              }`}
            >
              <div className="flex items-center justify-center sm:justify-between px-0.5 shrink-0">
                <span
                  className={`inline-flex items-center justify-center text-[11px] sm:text-xs font-semibold tabular-nums leading-none ${
                    isToday
                      ? 'w-5 h-5 rounded-full bg-blue-500 text-white'
                      : holiday
                      ? 'text-[var(--holiday-text)]'
                      : colorWeekends && isWeekend
                      ? 'text-[var(--weekend-text)]'
                      : 'text-[var(--text-primary)]'
                  }`}
                >
                  {cell.day}
                </span>
                {holiday && (
                  <span
                    className="hidden lg:inline text-[9px] font-medium truncate max-w-[75%] text-[var(--holiday-text)]"
                    title={`${holiday.nameEn} (${holiday.nameJp})`}
                  >
                    {holiday.nameEn}
                  </span>
                )}
              </div>

              {/* Shift Pills */}
              <div className="flex-1 min-h-0 flex flex-col gap-0.5 overflow-hidden">
                {dayEntries.slice(0, 3).map((entry) => {
                  const colorOpt = getColorOption(entry.color);

                  return (
                    <div
                      key={entry.id}
                      onClick={(e) => {
                        if (paintMode && deselectEraseMode) {
                          e.stopPropagation();
                          onRemoveEntryInPaint(entry);
                        }
                      }}
                      style={
                        entry.isPaidLeave
                          ? {
                              backgroundColor: 'rgba(20, 184, 166, 0.2)',
                              borderLeft: '3px solid #14b8a6',
                              color: 'var(--paid-leave)',
                            }
                          : {
                              backgroundColor: hexToRgba(colorOpt.hex, 0.2),
                              borderLeft: `3px solid ${colorOpt.hex}`,
                            }
                      }
                      className={`rounded-[5px] pl-1 pr-0.5 py-0.5 text-[10px] leading-[1.15] font-semibold truncate shrink-0 ${
                        entry.isPaidLeave ? '' : 'text-[var(--text-primary)]'
                      } ${
                        paintMode && deselectEraseMode ? 'ring-1 ring-white/40 hover:opacity-80' : ''
                      }`}
                    >
                      {entry.isPaidLeave ? (
                        <>
                          <div className="font-bold truncate">有給</div>
                          {entry.title && entry.title !== '有給' && (
                            <div className="text-[9px] opacity-80 truncate leading-tight">
                              {entry.title}
                            </div>
                          )}
                        </>
                      ) : (
                        <>
                          <div className="truncate">{entry.title}</div>
                          {!entry.isAllDay && entry.startTime && (
                            <div className="text-[9px] text-[var(--text-secondary)] tabular-nums leading-tight">
                              {entry.startTime}
                            </div>
                          )}
                        </>
                      )}
                    </div>
                  );
                })}

                {dayEntries.length > 3 && (
                  <div className="text-[9px] text-[var(--text-secondary)] text-center font-medium">
                    +{dayEntries.length - 3} more
                  </div>
                )}

                {/* SuperShift-style empty dashed slot hint in Paint Mode */}
                {paintMode && dayEntries.length === 0 && (
                  <div className="mt-0.5 h-6 sm:h-7 rounded border border-dashed border-[var(--border-strong)] opacity-60 shrink-0" />
                )}

                {/* Day Notes */}
                {dayNotes.slice(0, 2).map((note) => (
                  <div
                    key={note.id}
                    className="flex items-center gap-1 px-0.5 text-[9px] text-[var(--text-secondary)] truncate shrink-0"
                  >
                    <span
                      className="w-1.5 h-1.5 rounded-full shrink-0"
                      style={{ backgroundColor: note.color || '#10B981' }}
                    />
                    <span className="truncate">{note.text}</span>
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
