import React, { useEffect, useState } from 'react';
import { CalendarPlus, Pencil, Plus, StickyNote, Trash2, X } from 'lucide-react';
import {
  saveDayNote,
  saveShiftEntry,
  softDeleteDayNote,
  softDeleteShiftEntry,
} from '../../db/database';
import { isJobActive } from '../../lib/dateUtils';
import { SHIFT_COLORS, getColorOption } from '../../lib/icons';
import { getJapaneseHoliday } from '../../lib/jpHolidays';
import {
  calculateDaySummary,
  calculateShiftMinutes,
  formatMinutesToHoursLabel,
  formatYen,
} from '../../lib/salary';
import type { DayNote, Job, ShiftEntry, ShiftTemplate } from '../../types/models';

interface DayDetailPanelProps {
  dateStr: string | null;
  jobs: Job[];
  templates: ShiftTemplate[];
  entries: ShiftEntry[];
  notes: DayNote[];
  isMobileSheet?: boolean;
  onClose?: () => void;
}

export function DayDetailPanel({
  dateStr,
  jobs,
  templates,
  entries,
  notes,
  isMobileSheet = false,
  onClose,
}: DayDetailPanelProps) {
  const [editingEntry, setEditingEntry] = useState<ShiftEntry | null>(null);
  const [noteInput, setNoteInput] = useState('');
  const [noteColor, setNoteColor] = useState('#10B981');
  const [addingCustom, setAddingCustom] = useState(false);

  // Entry editor state
  const [jobId, setJobId] = useState('');
  const [title, setTitle] = useState('');
  const [color, setColor] = useState(SHIFT_COLORS[0].hex);
  const [isPaidLeave, setIsPaidLeave] = useState(false);
  const [paidLeaveHours, setPaidLeaveHours] = useState('');
  const [paidLeavePayOverride, setPaidLeavePayOverride] = useState('');
  const [isAllDay, setIsAllDay] = useState(false);
  const [startTime, setStartTime] = useState('10:15');
  const [endTime, setEndTime] = useState('16:00');
  const [breakMinutes, setBreakMinutes] = useState(0);
  const [location, setLocation] = useState('');
  const [entryNotes, setEntryNotes] = useState('');

  useEffect(() => {
    setEditingEntry(null);
    setAddingCustom(false);
  }, [dateStr]);

  if (!dateStr) {
    return (
      <div className="p-6 text-center text-xs text-[var(--text-secondary)]">
        Select any day on the calendar to inspect or edit shifts.
      </div>
    );
  }

  const jobsById = new Map(jobs.map((j) => [j.id, j]));
  const holiday = getJapaneseHoliday(dateStr);

  const [y, m, d] = dateStr.split('-').map(Number);
  const formattedHeading = new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });

  const { totalNetMinutes, totalDayPay } = calculateDaySummary(entries, jobsById);

  const openEntryEditor = (entry: ShiftEntry) => {
    setAddingCustom(false);
    setEditingEntry(entry);
    setJobId(entry.jobId);
    setTitle(entry.title);
    setColor(entry.color);
    setIsPaidLeave(entry.isPaidLeave);
    setPaidLeaveHours(entry.paidLeaveHours != null ? String(entry.paidLeaveHours) : '');
    setPaidLeavePayOverride(
      entry.paidLeavePayOverride != null ? String(entry.paidLeavePayOverride) : ''
    );
    setIsAllDay(entry.isAllDay);
    setStartTime(entry.startTime ?? '10:15');
    setEndTime(entry.endTime ?? '16:00');
    setBreakMinutes(entry.breakMinutes);
    setLocation(entry.location);
    setEntryNotes(entry.notes);
  };

  const openNewCustomEntry = () => {
    const firstJob = jobs[0];
    if (!firstJob) return;
    setEditingEntry(null);
    setAddingCustom(true);
    setJobId(firstJob.id);
    setTitle(firstJob.name);
    setColor(firstJob.color);
    setIsPaidLeave(false);
    setPaidLeaveHours('');
    setPaidLeavePayOverride('');
    setIsAllDay(false);
    setStartTime('10:00');
    setEndTime('16:00');
    setBreakMinutes(0);
    setLocation('');
    setEntryNotes('');
  };

  const handleSaveEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!jobId) return;
    await saveShiftEntry({
      id: editingEntry?.id,
      createdAt: editingEntry?.createdAt,
      date: dateStr,
      jobId,
      templateId: editingEntry?.templateId ?? null,
      title: isPaidLeave ? '有給' : title.trim() || jobsById.get(jobId)?.name || 'Shift',
      color: isPaidLeave ? '#14B8A6' : color,
      isPaidLeave,
      paidLeaveHours:
        isPaidLeave && paidLeaveHours.trim() !== '' ? Number(paidLeaveHours) || 0 : null,
      paidLeavePayOverride:
        isPaidLeave && paidLeavePayOverride.trim() !== ''
          ? Number(paidLeavePayOverride) || 0
          : null,
      isAllDay: isPaidLeave ? false : isAllDay,
      startTime: isPaidLeave || isAllDay ? null : startTime,
      endTime: isPaidLeave || isAllDay ? null : endTime,
      breakMinutes: isPaidLeave ? 0 : Math.max(0, breakMinutes),
      location: location.trim(),
      notes: entryNotes.trim(),
    });
    setEditingEntry(null);
    setAddingCustom(false);
  };

  const handleStampTemplate = async (tmpl: ShiftTemplate) => {
    await saveShiftEntry({
      date: dateStr,
      jobId: tmpl.jobId,
      templateId: tmpl.id,
      title: tmpl.title,
      color: tmpl.color,
      isPaidLeave: false,
      paidLeaveHours: null,
      paidLeavePayOverride: null,
      isAllDay: tmpl.isAllDay,
      startTime: tmpl.isAllDay ? null : tmpl.startTime,
      endTime: tmpl.isAllDay ? null : tmpl.endTime,
      breakMinutes: tmpl.breakMinutes,
      location: tmpl.location,
      notes: '',
    });
  };

  const handleStampPaidLeave = async (targetJob: Job) => {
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
  };

  const handleAddNote = async (e: React.FormEvent) => {
    e.preventDefault();
    const txt = noteInput.trim();
    if (!txt) return;
    await saveDayNote({ date: dateStr, text: txt, color: noteColor });
    setNoteInput('');
  };

  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="text-lg font-bold tracking-tight">{formattedHeading}</h3>
          <div className="text-xs text-[var(--text-secondary)] flex flex-wrap items-center gap-2 mt-0.5 tabular-nums">
            <span>
              {entries.length} shift{entries.length === 1 ? '' : 's'}
            </span>
            {totalNetMinutes > 0 && <span>· {formatMinutesToHoursLabel(totalNetMinutes)}</span>}
            {totalDayPay > 0 && (
              <span className="text-[var(--success-text)] font-semibold">
                · {formatYen(totalDayPay)}
              </span>
            )}
          </div>
          {holiday && (
            <div className="mt-1.5 inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-red-500/15 text-[11px] font-medium text-[var(--holiday-text)]">
              <span>{holiday.nameEn}</span>
              <span>({holiday.nameJp})</span>
            </div>
          )}
        </div>
        {isMobileSheet && onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close day detail"
            className="w-8 h-8 rounded-full bg-[var(--bg-elevated)] flex items-center justify-center text-[var(--text-secondary)] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Placed Shifts */}
      <div className="space-y-2">
        {entries.length === 0 && !editingEntry && !addingCustom && (
          <div className="rounded-2xl bg-[var(--bg-elevated)]/60 border border-dashed border-[var(--border-subtle)] p-4 text-center text-xs text-[var(--text-secondary)]">
            No shifts scheduled on this day yet.
          </div>
        )}

        {entries.map((entry) => {
          const job = jobsById.get(entry.jobId);
          const dur = calculateShiftMinutes(
            entry.startTime,
            entry.endTime,
            entry.breakMinutes,
            entry.isAllDay
          );
          const colorOpt = getColorOption(entry.color);

          return (
            <div
              key={entry.id}
              className="rounded-2xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] p-3 flex items-center justify-between gap-2.5"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <span
                  className="w-2.5 h-8 rounded-full shrink-0"
                  style={{ backgroundColor: entry.isPaidLeave ? 'var(--paid-leave)' : colorOpt.hex }}
                />
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="font-semibold text-sm truncate">
                      {entry.isPaidLeave ? '有給 (Paid Leave)' : entry.title}
                    </span>
                    {job && (
                      <span className="text-[11px] text-[var(--text-secondary)] truncate">
                        · {job.name}
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-[var(--text-secondary)] tabular-nums">
                    {entry.isPaidLeave ? (
                      <span>Exports strictly as &quot;有給&quot;</span>
                    ) : entry.isAllDay ? (
                      <span>All Day</span>
                    ) : (
                      <span>
                        {entry.startTime} – {entry.endTime} ·{' '}
                        {formatMinutesToHoursLabel(dur.netMinutes)}
                        {entry.breakMinutes > 0 ? ` (${entry.breakMinutes}m break)` : ''}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => openEntryEditor(entry)}
                  aria-label="Edit placed shift"
                  className="w-8 h-8 rounded-full bg-[var(--bg-surface)] flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  <Pencil className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => void softDeleteShiftEntry(entry.id)}
                  aria-label="Delete placed shift"
                  className="w-8 h-8 rounded-full bg-[var(--bg-surface)] flex items-center justify-center text-[var(--text-secondary)] hover:text-red-400 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Inline Shift Editor */}
      {(editingEntry || addingCustom) && (
        <form
          onSubmit={(e) => void handleSaveEntry(e)}
          className="rounded-2xl bg-[var(--bg-elevated)] border border-blue-500/40 p-3.5 space-y-3"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold">
              {editingEntry ? 'Modify Shift Details' : 'Custom Shift'}
            </span>
            <button
              type="button"
              onClick={() => {
                setEditingEntry(null);
                setAddingCustom(false);
              }}
              className="text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              Cancel
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <label className="block text-[11px] text-[var(--text-secondary)]">
              Work Place
              <select
                value={jobId}
                onChange={(e) => setJobId(e.target.value)}
                className="mt-1 w-full h-9 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-strong)] px-2 text-xs text-[var(--text-primary)]"
              >
                {jobs.map((j) => (
                  <option key={j.id} value={j.id}>
                    {j.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-[11px] text-[var(--text-secondary)]">
              Title
              <input
                type="text"
                disabled={isPaidLeave}
                value={isPaidLeave ? '有給' : title}
                onChange={(e) => setTitle(e.target.value)}
                className="mt-1 w-full h-9 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-strong)] px-2.5 text-xs text-[var(--text-primary)] disabled:opacity-50"
              />
            </label>
          </div>

          <label className="flex items-center justify-between rounded-xl bg-[var(--bg-surface)] px-3 py-2 text-xs font-medium cursor-pointer">
            <span>Mark as Paid Leave (有給)</span>
            <input
              type="checkbox"
              checked={isPaidLeave}
              onChange={(e) => setIsPaidLeave(e.target.checked)}
              className="w-4 h-4 accent-teal-500"
            />
          </label>

          {isPaidLeave ? (
            <div className="grid grid-cols-2 gap-2">
              <label className="block text-[11px] text-[var(--text-secondary)]">
                Paid Hours (optional)
                <input
                  type="number"
                  min="0"
                  step="0.5"
                  value={paidLeaveHours}
                  onChange={(e) => setPaidLeaveHours(e.target.value)}
                  placeholder="e.g. 5"
                  className="mt-1 w-full h-9 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-strong)] px-2.5 text-xs tabular-nums"
                />
              </label>
              <label className="block text-[11px] text-[var(--text-secondary)]">
                Pay Override ¥ (opt.)
                <input
                  type="number"
                  min="0"
                  value={paidLeavePayOverride}
                  onChange={(e) => setPaidLeavePayOverride(e.target.value)}
                  placeholder="e.g. 6000"
                  className="mt-1 w-full h-9 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-strong)] px-2.5 text-xs tabular-nums"
                />
              </label>
            </div>
          ) : (
            <>
              <label className="flex items-center justify-between rounded-xl bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium cursor-pointer">
                <span>All Day Shift</span>
                <input
                  type="checkbox"
                  checked={isAllDay}
                  onChange={(e) => setIsAllDay(e.target.checked)}
                  className="w-4 h-4 accent-blue-500"
                />
              </label>

              {isAllDay ? (
                <label className="block text-[11px] text-[var(--text-secondary)]">
                  Break (min)
                  <input
                    type="number"
                    min="0"
                    step="5"
                    value={breakMinutes}
                    onChange={(e) => setBreakMinutes(Math.max(0, Number(e.target.value) || 0))}
                    className="mt-1 w-full h-9 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-strong)] px-2 text-xs tabular-nums"
                  />
                </label>
              ) : (
                <div className="grid grid-cols-3 gap-2">
                  <label className="block text-[11px] text-[var(--text-secondary)]">
                    Start
                    <input
                      type="time"
                      value={startTime}
                      onChange={(e) => setStartTime(e.target.value)}
                      className="mt-1 w-full h-9 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-strong)] px-2 text-xs tabular-nums"
                    />
                  </label>
                  <label className="block text-[11px] text-[var(--text-secondary)]">
                    End
                    <input
                      type="time"
                      value={endTime}
                      onChange={(e) => setEndTime(e.target.value)}
                      className="mt-1 w-full h-9 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-strong)] px-2 text-xs tabular-nums"
                    />
                  </label>
                  <label className="block text-[11px] text-[var(--text-secondary)]">
                    Break (min)
                    <input
                      type="number"
                      min="0"
                      step="5"
                      value={breakMinutes}
                      onChange={(e) => setBreakMinutes(Math.max(0, Number(e.target.value) || 0))}
                      className="mt-1 w-full h-9 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-strong)] px-2 text-xs tabular-nums"
                    />
                  </label>
                </div>
              )}

              <input
                type="text"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="Location (optional)"
                className="w-full h-9 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-strong)] px-2.5 text-xs"
              />
            </>
          )}

          <input
            type="text"
            value={entryNotes}
            onChange={(e) => setEntryNotes(e.target.value)}
            placeholder="Shift notes (optional)"
            className="w-full h-9 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-strong)] px-2.5 text-xs"
          />

          <button
            type="submit"
            className="w-full h-9 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold cursor-pointer"
          >
            Save Shift Changes
          </button>
        </form>
      )}

      {/* Quick Stamp Chips */}
      {!editingEntry && !addingCustom && jobs.length > 0 && (
        <div className="space-y-2 pt-1 border-t border-[var(--border-subtle)]">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
              Quick Add to This Day
            </span>
            <button
              type="button"
              onClick={openNewCustomEntry}
              className="text-[11px] font-semibold text-blue-400 hover:text-blue-300 inline-flex items-center gap-1 cursor-pointer"
            >
              <CalendarPlus className="w-3.5 h-3.5" />
              <span>Custom</span>
            </button>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {templates.map((tmpl) => (
              <button
                key={tmpl.id}
                type="button"
                onClick={() => void handleStampTemplate(tmpl)}
                className="px-2.5 py-1.5 rounded-full text-xs font-semibold text-white flex items-center gap-1.5 hover:opacity-90 cursor-pointer"
                style={{ backgroundColor: getColorOption(tmpl.color).hex, color: getColorOption(tmpl.color).textHex }}
              >
                <Plus className="w-3 h-3" />
                <span>{tmpl.title}</span>
              </button>
            ))}
            {(() => {
              const activePaidJobs = jobs.filter(isJobActive);
              return activePaidJobs.map((j) => (
                <button
                  key={`yuukyu-${j.id}`}
                  type="button"
                  onClick={() => void handleStampPaidLeave(j)}
                  className="px-2.5 py-1.5 rounded-full text-xs font-semibold bg-teal-500/15 text-[var(--paid-leave)] border border-teal-500/35 hover:bg-teal-500/25 cursor-pointer"
                >
                  + 有給 {activePaidJobs.length > 1 ? `(${j.name})` : ''}
                </button>
              ));
            })()}
          </div>
        </div>
      )}

      {/* Day Notes */}
      <div className="space-y-2 pt-2 border-t border-[var(--border-subtle)]">
        <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
          <StickyNote className="w-3.5 h-3.5" />
          <span>Day Notes</span>
        </div>
        {notes.map((note) => (
          <div
            key={note.id}
            className="flex items-center justify-between gap-2 rounded-xl bg-[var(--bg-elevated)] px-3 py-2 text-xs"
          >
            <div className="flex items-center gap-2 min-w-0">
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{ backgroundColor: note.color || '#10B981' }}
              />
              <span className="truncate">{note.text}</span>
            </div>
            <button
              type="button"
              onClick={() => void softDeleteDayNote(note.id)}
              className="text-[var(--text-muted)] hover:text-red-400 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        ))}
        <form onSubmit={(e) => void handleAddNote(e)} className="flex items-center gap-1.5">
          <input
            type="text"
            value={noteInput}
            onChange={(e) => setNoteInput(e.target.value)}
            placeholder="Add note (e.g. First day)..."
            className="flex-1 min-w-0 h-9 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] px-3 text-xs focus:outline-none focus:border-blue-500"
          />
          <button
            type="button"
            aria-label="Toggle note dot color"
            onClick={() =>
              setNoteColor((c) => (c === '#10B981' ? '#3B82F6' : c === '#3B82F6' ? '#F59E0B' : '#10B981'))
            }
            className="w-7 h-7 rounded-full border border-white/20 shrink-0 cursor-pointer"
            style={{ backgroundColor: noteColor }}
          />
          <button
            type="submit"
            className="h-9 px-3 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-strong)] text-xs font-semibold hover:bg-[var(--bg-hover)] cursor-pointer"
          >
            Add
          </button>
        </form>
      </div>
    </div>
  );
}
