import { type FormEvent, useEffect, useState } from 'react';
import { Trash2, X } from 'lucide-react';
import { saveJob, softDeleteJob } from '../../db/database';
import { getLocalTodayStr } from '../../lib/dateUtils';
import {
  SHIFT_COLORS,
  WORKPLACE_ICONS,
  deriveMonogram,
  getColorOption,
  renderBadgeIcon,
} from '../../lib/icons';
import type { Job, JobIconType, PaymentType, PeriodType } from '../../types/models';

interface JobModalProps {
  open: boolean;
  initialJob: Job | null;
  defaultSortOrder: number;
  onClose: () => void;
}

export function JobModal({ open, initialJob, defaultSortOrder, onClose }: JobModalProps) {
  const [name, setName] = useState('');
  const [iconType, setIconType] = useState<JobIconType>('food');
  const [iconValue, setIconValue] = useState('grill');
  const [color, setColor] = useState(SHIFT_COLORS[0].hex);
  const [periodType, setPeriodType] = useState<PeriodType>('long_term');
  const [paymentType, setPaymentType] = useState<PaymentType>('hourly');
  const [salary, setSalary] = useState('1200');
  const [lateNightEnabled, setLateNightEnabled] = useState(true);
  const [transportEnabled, setTransportEnabled] = useState(false);
  const [transportPerDay, setTransportPerDay] = useState('500');
  const [transportMonthlyCap, setTransportMonthlyCap] = useState('');
  const [startDate, setStartDate] = useState('2026-01-01');
  const [currentlyWorking, setCurrentlyWorking] = useState(true);
  const [endDate, setEndDate] = useState('');
  const [isArchived, setIsArchived] = useState(false);
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setConfirmDelete(false);
    if (initialJob) {
      setName(initialJob.name);
      setIconType(initialJob.iconType);
      setIconValue(initialJob.iconValue);
      setColor(initialJob.color);
      setPeriodType(initialJob.periodType);
      setPaymentType(initialJob.paymentType);
      setSalary(String(initialJob.salary));
      setLateNightEnabled(initialJob.lateNightEnabled);
      setTransportEnabled(initialJob.transportEnabled);
      setTransportPerDay(String(initialJob.transportPerDay || 0));
      setTransportMonthlyCap(
        initialJob.transportMonthlyCap != null ? String(initialJob.transportMonthlyCap) : ''
      );
      setStartDate(initialJob.startDate);
      setCurrentlyWorking(initialJob.endDate == null);
      setEndDate(initialJob.endDate ?? '');
      setIsArchived(initialJob.isArchived);
      setNotes(initialJob.notes);
    } else {
      const today = getLocalTodayStr();
      setName('');
      setIconType('food');
      setIconValue('grill');
      setColor(SHIFT_COLORS[0].hex);
      setPeriodType('long_term');
      setPaymentType('hourly');
      setSalary('1200');
      setLateNightEnabled(true);
      setTransportEnabled(false);
      setTransportPerDay('500');
      setTransportMonthlyCap('');
      setStartDate(today);
      setCurrentlyWorking(true);
      setEndDate('');
      setIsArchived(false);
      setNotes('');
    }
  }, [initialJob, open]);

  if (!open) return null;

  const selectedColor = getColorOption(color);
  const foodAndWorkIcons = WORKPLACE_ICONS.filter((i) => i.category !== 'time');

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName) {
      setError('Work place name is required.');
      return;
    }
    const parsedSalary = Number(salary);
    if (!Number.isFinite(parsedSalary) || parsedSalary < 0) {
      setError('Enter a valid salary amount.');
      return;
    }
    if (!startDate) {
      setError('Start date is required.');
      return;
    }
    if (!currentlyWorking && !endDate) {
      setError('Enter an end date or check "Currently working".');
      return;
    }
    if (!currentlyWorking && endDate < startDate) {
      setError('End date cannot be earlier than start date.');
      return;
    }

    const parsedTransportPerDay = transportEnabled ? Math.max(0, Number(transportPerDay) || 0) : 0;
    const parsedCap =
      transportEnabled && transportMonthlyCap.trim() !== ''
        ? Math.max(0, Number(transportMonthlyCap) || 0)
        : null;

    await saveJob({
      id: initialJob?.id,
      createdAt: initialJob?.createdAt,
      name: trimmedName,
      iconType,
      iconValue: iconType === 'monogram' ? (iconValue || deriveMonogram(trimmedName)).slice(0, 2).toUpperCase() : iconValue,
      color,
      periodType,
      paymentType,
      salary: Math.round(parsedSalary),
      lateNightEnabled,
      transportEnabled,
      transportPerDay: Math.round(parsedTransportPerDay),
      transportMonthlyCap: parsedCap != null ? Math.round(parsedCap) : null,
      startDate,
      endDate: currentlyWorking ? null : endDate,
      isArchived,
      notes: notes.trim(),
      sortOrder: initialJob?.sortOrder ?? defaultSortOrder,
    });
    onClose();
  };

  const handleDelete = async () => {
    if (!initialJob) return;
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    await softDeleteJob(initialJob.id);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4">
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="w-full sm:max-w-lg max-h-[92dvh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-5 sm:p-6 space-y-5 safe-bottom"
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div
              className="w-10 h-10 rounded-full flex items-center justify-center shrink-0"
              style={{ backgroundColor: selectedColor.hex, color: selectedColor.textHex }}
            >
              {renderBadgeIcon(iconType, iconValue, 'w-5 h-5')}
            </div>
            <h2 className="text-lg font-bold">{initialJob ? 'Edit Part-Time Job' : 'Add Part-Time Job'}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="w-9 h-9 rounded-full bg-[var(--bg-elevated)] flex items-center justify-center text-[var(--text-secondary)] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {error && (
          <div className="rounded-xl bg-red-500/15 border border-red-500/30 px-3 py-2 text-xs text-[var(--error-text)]">
            {error}
          </div>
        )}

        <label className="block space-y-1.5">
          <span className="text-xs font-medium text-[var(--text-secondary)]">Work Place Name</span>
          <input
            type="text"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              if (iconType === 'monogram' && !initialJob) {
                setIconValue(deriveMonogram(e.target.value));
              }
            }}
            placeholder="e.g. GrillRon, Sushi, McDonald's"
            className="w-full h-11 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-strong)] px-3.5 text-sm focus:outline-none focus:border-blue-500"
          />
        </label>

        {/* Icon Picker */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[var(--text-secondary)]">Icon</span>
            <div className="inline-flex rounded-lg bg-[var(--bg-elevated)] p-0.5 border border-[var(--border-subtle)] text-xs">
              <button
                type="button"
                onClick={() => {
                  setIconType('food');
                  if (iconValue.length <= 2) setIconValue('grill');
                }}
                className={`px-2.5 py-1 rounded-md cursor-pointer ${
                  iconType === 'food' ? 'bg-blue-600 text-white font-medium' : 'text-[var(--text-secondary)]'
                }`}
              >
                Food &amp; Work
              </button>
              <button
                type="button"
                onClick={() => {
                  setIconType('monogram');
                  setIconValue(deriveMonogram(name || 'JB'));
                }}
                className={`px-2.5 py-1 rounded-md cursor-pointer ${
                  iconType === 'monogram' ? 'bg-blue-600 text-white font-medium' : 'text-[var(--text-secondary)]'
                }`}
              >
                Letters
              </button>
            </div>
          </div>

          {iconType === 'food' ? (
            <div className="grid grid-cols-6 sm:grid-cols-8 gap-2 p-2.5 rounded-2xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)]">
              {foodAndWorkIcons.map((item) => {
                const selected = iconValue === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    title={item.label}
                    onClick={() => setIconValue(item.id)}
                    className={`h-10 rounded-xl flex items-center justify-center transition cursor-pointer ${
                      selected
                        ? 'ring-2 ring-blue-500 bg-blue-500/20 text-[var(--text-primary)]'
                        : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {item.render('w-5 h-5')}
                  </button>
                );
              })}
            </div>
          ) : (
            <input
              type="text"
              maxLength={2}
              value={iconValue}
              onChange={(e) => setIconValue(e.target.value.toUpperCase())}
              placeholder="MC"
              className="w-28 h-11 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-strong)] px-3.5 text-center font-bold tracking-wider uppercase focus:outline-none focus:border-blue-500"
            />
          )}
        </div>

        {/* Color Picker */}
        <div className="space-y-2">
          <span className="text-xs font-medium text-[var(--text-secondary)]">Color</span>
          <div className="flex flex-wrap gap-2">
            {SHIFT_COLORS.map((c) => (
              <button
                key={c.id}
                type="button"
                aria-label={c.label}
                onClick={() => setColor(c.hex)}
                className={`w-8 h-8 rounded-full transition cursor-pointer ${
                  color === c.hex ? 'ring-2 ring-white ring-offset-2 ring-offset-[var(--bg-surface)] scale-110' : ''
                }`}
                style={{ backgroundColor: c.hex }}
              />
            ))}
          </div>
        </div>

        {/* Period Type */}
        <div className="space-y-2">
          <span className="text-xs font-medium text-[var(--text-secondary)]">Period Type</span>
          <div className="grid grid-cols-2 gap-2">
            {([
              { id: 'long_term', label: 'Long term' },
              { id: 'short_term', label: 'Short term' },
            ] as const).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setPeriodType(opt.id)}
                className={`h-10 rounded-xl border text-xs font-semibold cursor-pointer ${
                  periodType === opt.id
                    ? 'border-blue-500 bg-blue-500/15 text-blue-400'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Payment Type & Salary */}
        <div className="space-y-2">
          <span className="text-xs font-medium text-[var(--text-secondary)]">Payment Type &amp; Salary</span>
          <div className="grid grid-cols-3 gap-2">
            {([
              { id: 'hourly', label: 'Hourly' },
              { id: 'daily', label: 'Daily' },
              { id: 'monthly', label: 'Monthly' },
            ] as const).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setPaymentType(opt.id)}
                className={`h-10 rounded-xl border text-xs font-semibold cursor-pointer ${
                  paymentType === opt.id
                    ? 'border-blue-500 bg-blue-500/15 text-blue-400'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
          <div className="relative">
            <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm text-[var(--text-secondary)]">
              ¥
            </span>
            <input
              type="number"
              min="0"
              step="1"
              value={salary}
              onChange={(e) => setSalary(e.target.value)}
              className="w-full h-11 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-strong)] pl-8 pr-20 text-sm tabular-nums focus:outline-none focus:border-blue-500"
            />
            <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-xs text-[var(--text-secondary)]">
              / {paymentType === 'hourly' ? 'hr' : paymentType === 'daily' ? 'day' : 'month'}
            </span>
          </div>
        </div>

        {/* Extras: Late Night + Transportation with Monthly Cap */}
        <div className="rounded-2xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] p-4 space-y-3">
          <label className="flex items-center justify-between gap-3 cursor-pointer">
            <div>
              <div className="text-xs font-semibold">Late-night +25% (22:00–05:00)</div>
              <div className="text-[11px] text-[var(--text-secondary)]">
                Automatically add midnight premium to overnight hours
              </div>
            </div>
            <input
              type="checkbox"
              checked={lateNightEnabled}
              onChange={(e) => setLateNightEnabled(e.target.checked)}
              className="w-4 h-4 accent-blue-500"
            />
          </label>

          <div className="border-t border-[var(--border-subtle)] pt-3 space-y-2.5">
            <label className="flex items-center justify-between gap-3 cursor-pointer">
              <div>
                <div className="text-xs font-semibold">Transportation Fee (交通費)</div>
                <div className="text-[11px] text-[var(--text-secondary)]">
                  Paid per commuted shift day (excludes 有給)
                </div>
              </div>
              <input
                type="checkbox"
                checked={transportEnabled}
                onChange={(e) => setTransportEnabled(e.target.checked)}
                className="w-4 h-4 accent-blue-500"
              />
            </label>

            {transportEnabled && (
              <div className="grid grid-cols-2 gap-2.5 pt-1">
                <label className="block text-[11px] text-[var(--text-secondary)]">
                  Per day (¥)
                  <input
                    type="number"
                    min="0"
                    value={transportPerDay}
                    onChange={(e) => setTransportPerDay(e.target.value)}
                    placeholder="500"
                    className="mt-1 w-full h-10 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-strong)] px-3 text-xs tabular-nums text-[var(--text-primary)] focus:outline-none focus:border-blue-500"
                  />
                </label>
                <label className="block text-[11px] text-[var(--text-secondary)]">
                  Monthly Cap (¥ max)
                  <input
                    type="number"
                    min="0"
                    value={transportMonthlyCap}
                    onChange={(e) => setTransportMonthlyCap(e.target.value)}
                    placeholder="8000 (optional)"
                    className="mt-1 w-full h-10 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-strong)] px-3 text-xs tabular-nums text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-blue-500"
                  />
                </label>
              </div>
            )}
          </div>
        </div>

        {/* Job History Dates */}
        <div className="rounded-2xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] p-4 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold">Employment History Dates</span>
            <label className="flex items-center gap-2 text-xs text-[var(--text-secondary)] cursor-pointer">
              <input
                type="checkbox"
                checked={currentlyWorking}
                onChange={(e) => setCurrentlyWorking(e.target.checked)}
                className="w-4 h-4 accent-blue-500"
              />
              <span>Currently working</span>
            </label>
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <label className="block text-[11px] text-[var(--text-secondary)]">
              Start Date
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="mt-1 w-full h-10 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-strong)] px-3 text-xs text-[var(--text-primary)]"
              />
            </label>
            <label className="block text-[11px] text-[var(--text-secondary)]">
              End Date
              <input
                type="date"
                disabled={currentlyWorking}
                value={currentlyWorking ? '' : endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="mt-1 w-full h-10 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-strong)] px-3 text-xs text-[var(--text-primary)] disabled:opacity-40"
              />
            </label>
          </div>
          <label className="flex items-center justify-between pt-1 text-xs text-[var(--text-secondary)] cursor-pointer">
            <span>Archive job (hide from calendar quick-add)</span>
            <input
              type="checkbox"
              checked={isArchived}
              onChange={(e) => setIsArchived(e.target.checked)}
              className="w-4 h-4 accent-blue-500"
            />
          </label>
        </div>

        <label className="block space-y-1.5">
          <span className="text-xs font-medium text-[var(--text-secondary)]">Notes (Optional)</span>
          <textarea
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Station, uniform notes, manager contact..."
            className="w-full rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-strong)] p-3 text-xs focus:outline-none focus:border-blue-500"
          />
        </label>

        <div className="flex items-center gap-2 pt-1">
          {initialJob && (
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
              <span>{confirmDelete ? 'Confirm Delete' : 'Delete'}</span>
            </button>
          )}
          <button
            type="submit"
            className="flex-1 h-11 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold cursor-pointer"
          >
            {initialJob ? 'Save Changes' : 'Add Job'}
          </button>
        </div>
      </form>
    </div>
  );
}
