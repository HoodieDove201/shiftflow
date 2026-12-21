import { useEffect, useState } from 'react';
import { Copy, Trash2, X } from 'lucide-react';
import { saveShiftTemplate, softDeleteShiftTemplate } from '../../db/database';
import { SHIFT_COLORS, WORKPLACE_ICONS, getColorOption, renderBadgeIcon } from '../../lib/icons';
import { calculateShiftMinutes, formatMinutesToHoursLabel } from '../../lib/salary';
import type { Job, ShiftTemplate, TemplateIconType } from '../../types/models';

interface ShiftTemplateModalProps {
  open: boolean;
  initialTemplate: ShiftTemplate | null;
  defaultJobId: string;
  jobs: Job[];
  defaultSortOrder: number;
  onClose: () => void;
}

const BREAK_PRESETS = [0, 15, 30, 45, 60];

export function ShiftTemplateModal({
  open,
  initialTemplate,
  defaultJobId,
  jobs,
  defaultSortOrder,
  onClose,
}: ShiftTemplateModalProps) {
  const [jobId, setJobId] = useState(defaultJobId);
  const [title, setTitle] = useState('');
  const [iconType, setIconType] = useState<TemplateIconType>('time');
  const [iconValue, setIconValue] = useState('sun');
  const [color, setColor] = useState(SHIFT_COLORS[0].hex);
  const [isAllDay, setIsAllDay] = useState(false);
  const [startTime, setStartTime] = useState('10:15');
  const [endTime, setEndTime] = useState('16:00');
  const [breakMinutes, setBreakMinutes] = useState(0);
  const [location, setLocation] = useState('');
  const [exportTimeOverride, setExportTimeOverride] = useState('');
  const [isArchived, setIsArchived] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setConfirmDelete(false);
    if (initialTemplate) {
      setJobId(initialTemplate.jobId);
      setTitle(initialTemplate.title);
      setIconType(initialTemplate.iconType);
      setIconValue(initialTemplate.iconValue);
      setColor(initialTemplate.color);
      setIsAllDay(initialTemplate.isAllDay);
      setStartTime(initialTemplate.startTime);
      setEndTime(initialTemplate.endTime);
      setBreakMinutes(initialTemplate.breakMinutes);
      setLocation(initialTemplate.location);
      setExportTimeOverride(initialTemplate.exportTimeOverride ?? '');
      setIsArchived(initialTemplate.isArchived);
    } else {
      const linkedJob = jobs.find((j) => j.id === defaultJobId) ?? jobs[0];
      setJobId(linkedJob?.id ?? '');
      setTitle('');
      setIconType('time');
      setIconValue('sun');
      setColor(linkedJob?.color ?? SHIFT_COLORS[0].hex);
      setIsAllDay(false);
      setStartTime('10:15');
      setEndTime('16:00');
      setBreakMinutes(0);
      setLocation('');
      setExportTimeOverride('');
      setIsArchived(false);
    }
  }, [defaultJobId, initialTemplate, jobs, open]);

  if (!open) return null;

  const duration = calculateShiftMinutes(startTime, endTime, breakMinutes, isAllDay);
  const selectedColor = getColorOption(color);

  const handleSave = async (asCopy = false) => {
    if (!jobId) {
      setError('Select a linked part-time job.');
      return;
    }
    const cleanTitle = title.trim();
    if (!cleanTitle) {
      setError('Shift title is required.');
      return;
    }

    await saveShiftTemplate({
      id: asCopy ? undefined : initialTemplate?.id,
      createdAt: asCopy ? undefined : initialTemplate?.createdAt,
      jobId,
      title: asCopy ? `${cleanTitle} (Copy)` : cleanTitle,
      iconType,
      iconValue,
      color,
      isAllDay,
      startTime,
      endTime,
      breakMinutes: Math.max(0, Math.round(breakMinutes)),
      location: location.trim(),
      exportTimeOverride: exportTimeOverride.trim() || null,
      isArchived,
      sortOrder: initialTemplate?.sortOrder ?? defaultSortOrder,
    });
    onClose();
  };

  const handleDelete = async () => {
    if (!initialTemplate) return;
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    await softDeleteShiftTemplate(initialTemplate.id);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4">
      <div className="w-full sm:max-w-lg max-h-[92dvh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-5 sm:p-6 space-y-5 safe-bottom">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div
              className="w-10 h-10 rounded-full flex items-center justify-center shrink-0"
              style={{ backgroundColor: selectedColor.hex, color: selectedColor.textHex }}
            >
              {renderBadgeIcon(iconType, iconValue, 'w-5 h-5')}
            </div>
            <div>
              <h2 className="text-lg font-bold">
                {initialTemplate ? 'Edit Shift Template' : 'New Shift Template'}
              </h2>
              <p className="text-xs text-[var(--text-secondary)]">
                Net work: {formatMinutesToHoursLabel(duration.netMinutes)}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            {initialTemplate && (
              <button
                type="button"
                onClick={() => void handleSave(true)}
                title="Duplicate template"
                className="w-9 h-9 rounded-full bg-[var(--bg-elevated)] flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <Copy className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="w-9 h-9 rounded-full bg-[var(--bg-elevated)] flex items-center justify-center text-[var(--text-secondary)] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {error && (
          <div className="rounded-xl bg-red-500/15 border border-red-500/30 px-3 py-2 text-xs text-[var(--error-text)]">
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-[var(--text-secondary)]">Title</span>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. G Morning, Sushi"
              className="w-full h-11 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-strong)] px-3.5 text-sm focus:outline-none focus:border-blue-500"
            />
          </label>
          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-[var(--text-secondary)]">Work Place</span>
            <select
              value={jobId}
              onChange={(e) => setJobId(e.target.value)}
              className="w-full h-11 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-strong)] px-3 text-sm focus:outline-none focus:border-blue-500"
            >
              {jobs.map((j) => (
                <option key={j.id} value={j.id}>
                  {j.name}
                </option>
              ))}
            </select>
          </label>
        </div>

        {/* Icon & Color */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[var(--text-secondary)]">Badge Icon</span>
            <div className="inline-flex rounded-lg bg-[var(--bg-elevated)] p-0.5 border border-[var(--border-subtle)] text-xs">
              {(['time', 'food', 'monogram'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => {
                    setIconType(mode);
                    if (mode === 'monogram') {
                      setIconValue((title || 'S').slice(0, 2).toUpperCase());
                    } else if (mode === 'time') {
                      setIconValue('sun');
                    } else {
                      setIconValue('grill');
                    }
                  }}
                  className={`px-2.5 py-1 rounded-md capitalize cursor-pointer ${
                    iconType === mode
                      ? 'bg-blue-600 text-white font-medium'
                      : 'text-[var(--text-secondary)]'
                  }`}
                >
                  {mode === 'monogram' ? 'Text' : mode}
                </button>
              ))}
            </div>
          </div>

          {iconType === 'monogram' ? (
            <input
              type="text"
              maxLength={2}
              value={iconValue}
              onChange={(e) => setIconValue(e.target.value.toUpperCase())}
              placeholder="MC"
              className="w-24 h-10 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-strong)] px-3 text-center font-bold uppercase"
            />
          ) : (
            <div className="flex flex-wrap gap-1.5 p-2 rounded-2xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)]">
              {WORKPLACE_ICONS.filter((i) =>
                iconType === 'time' ? i.category === 'time' : i.category !== 'time'
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  title={item.label}
                  onClick={() => setIconValue(item.id)}
                  className={`w-9 h-9 rounded-xl flex items-center justify-center cursor-pointer ${
                    iconValue === item.id
                      ? 'ring-2 ring-blue-500 bg-blue-500/20 text-[var(--text-primary)]'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
                  }`}
                >
                  {item.render('w-4 h-4')}
                </button>
              ))}
            </div>
          )}

          <div className="flex flex-wrap gap-2 pt-1">
            {SHIFT_COLORS.map((c) => (
              <button
                key={c.id}
                type="button"
                aria-label={c.label}
                onClick={() => setColor(c.hex)}
                className={`w-7 h-7 rounded-full cursor-pointer ${
                  color === c.hex ? 'ring-2 ring-white ring-offset-2 ring-offset-[var(--bg-surface)] scale-110' : ''
                }`}
                style={{ backgroundColor: c.hex }}
              />
            ))}
          </div>
        </div>

        {/* Times & Break */}
        <div className="rounded-2xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] p-4 space-y-3">
          <label className="flex items-center justify-between text-xs font-semibold cursor-pointer">
            <span>All Day Shift</span>
            <input
              type="checkbox"
              checked={isAllDay}
              onChange={(e) => setIsAllDay(e.target.checked)}
              className="w-4 h-4 accent-blue-500"
            />
          </label>

          {!isAllDay && (
            <div className="grid grid-cols-2 gap-3">
              <label className="block text-[11px] text-[var(--text-secondary)]">
                Start Time
                <input
                  type="time"
                  value={startTime}
                  onChange={(e) => setStartTime(e.target.value)}
                  className="mt-1 w-full h-10 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-strong)] px-3 text-sm tabular-nums"
                />
              </label>
              <label className="block text-[11px] text-[var(--text-secondary)]">
                End Time
                <input
                  type="time"
                  value={endTime}
                  onChange={(e) => setEndTime(e.target.value)}
                  className="mt-1 w-full h-10 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-strong)] px-3 text-sm tabular-nums"
                />
              </label>
            </div>
          )}

          <div className="space-y-1.5">
            <span className="text-[11px] text-[var(--text-secondary)]">Break Time (minutes)</span>
            <div className="flex flex-wrap items-center gap-1.5">
              {BREAK_PRESETS.map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setBreakMinutes(m)}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-medium cursor-pointer ${
                    breakMinutes === m
                      ? 'bg-blue-600 text-white'
                      : 'bg-[var(--bg-surface)] text-[var(--text-secondary)] border border-[var(--border-subtle)]'
                  }`}
                >
                  {m}m
                </button>
              ))}
              <input
                type="number"
                min="0"
                step="5"
                value={breakMinutes}
                onChange={(e) => setBreakMinutes(Math.max(0, Number(e.target.value) || 0))}
                className="w-20 h-8 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-strong)] px-2 text-xs tabular-nums"
              />
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="block space-y-1">
            <span className="text-xs font-medium text-[var(--text-secondary)]">Location (Optional)</span>
            <input
              type="text"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              placeholder="e.g. Shibuya Branch"
              className="w-full h-10 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-strong)] px-3 text-xs"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-xs font-medium text-[var(--text-secondary)]">
              Export Text Override (Optional)
            </span>
            <input
              type="text"
              value={exportTimeOverride}
              onChange={(e) => setExportTimeOverride(e.target.value)}
              placeholder="e.g. １０時から１６時まで"
              className="w-full h-10 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-strong)] px-3 text-xs"
            />
          </label>
        </div>

        <label className="flex items-center justify-between text-xs text-[var(--text-secondary)] cursor-pointer">
          <span>Archive template</span>
          <input
            type="checkbox"
            checked={isArchived}
            onChange={(e) => setIsArchived(e.target.checked)}
            className="w-4 h-4 accent-blue-500"
          />
        </label>

        <div className="flex items-center gap-2 pt-1">
          {initialTemplate && (
            <button
              type="button"
              onClick={() => void handleDelete()}
              className={`h-11 px-4 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
                confirmDelete
                  ? 'bg-red-600 text-white'
                  : 'bg-red-500/15 text-red-400 hover:bg-red-500/25'
              }`}
            >
              <Trash2 className="w-4 h-4" />
              <span>{confirmDelete ? 'Confirm' : 'Delete'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => void handleSave(false)}
            className="flex-1 h-11 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold cursor-pointer"
          >
            {initialTemplate ? 'Save Shift' : 'Create Shift'}
          </button>
        </div>
      </div>
    </div>
  );
}
