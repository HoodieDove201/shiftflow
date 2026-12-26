import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Check, Copy, Plus, Save, Share2, Trash2 } from 'lucide-react';
import {
  db,
  ensureDefaultExportPreset,
  saveExportPreset,
  softDeleteExportPreset,
} from '../db/database';
import { formatYearMonth, isJobActive } from '../lib/dateUtils';
import { formatShiftExport } from '../lib/exportFormatter';
import { isNativePlatform, shareShiftText } from '../lib/native/platform';
import { HeaderSyncActions } from '../components/layout/HeaderSyncActions';
import type {
  DayListMode,
  ExportDateFormat,
  ExportPreset,
  ExportTimeFormat,
} from '../types/models';

const HEADER_TOKENS = ['{year}', '{month_num}', '{month_jp}', '{month_en}', '{job}'] as const;

interface ExportPageProps {
  onOpenSettings: () => void;
}

export function ExportPage({ onOpenSettings }: ExportPageProps) {
  const [month, setMonth] = useState(() => {
    const now = new Date();
    return formatYearMonth(now.getFullYear(), now.getMonth() + 1);
  });
  const [selectedPresetId, setSelectedPresetId] = useState<string>('');
  const [selectedJobId, setSelectedJobId] = useState<string>('');

  // Editable draft fields (persisted into presets via Save/New)
  const [presetName, setPresetName] = useState('Manager Format');
  const [headerTemplate, setHeaderTemplate] = useState('{month_num}月のシフト');
  const [dayListMode, setDayListMode] = useState<DayListMode>('all_blank_off');
  const [dateFormat, setDateFormat] = useState<ExportDateFormat>('day_only');
  const [timeFormat, setTimeFormat] = useState<ExportTimeFormat>('jp_hours_only');
  const [timeSeparator, setTimeSeparator] = useState('-');
  const [useFullwidthDigits, setUseFullwidthDigits] = useState(true);
  const [includeShiftTitle, setIncludeShiftTitle] = useState(false);
  const [includeBreak, setIncludeBreak] = useState(false);
  const [offDayLabel, setOffDayLabel] = useState('休み');
  const [includeSummary, setIncludeSummary] = useState(false);
  const [nextMonthPrefix, setNextMonthPrefix] = useState('->');
  const [footerText, setFooterText] = useState('どうぞよろしくお願いいたします。');

  // Next month spillover range (optional)
  const [nextMonthEnabled, setNextMonthEnabled] = useState(false);
  const [nextStartDay, setNextStartDay] = useState(1);
  const [nextEndDay, setNextEndDay] = useState(6);

  // Live editable output
  const [manualOutput, setManualOutput] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const copiedTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
      if (copiedTimerRef.current !== null) window.clearTimeout(copiedTimerRef.current);
    };
  }, []);

  const jobs = useLiveQuery(async () => {
    const rows = await db.jobs.toArray();
    return rows.filter((j) => !j.deletedAt).sort((a, b) => a.sortOrder - b.sortOrder);
  }, []);

  const templates = useLiveQuery(async () => {
    const rows = await db.shiftTemplates.toArray();
    return rows.filter((t) => !t.deletedAt);
  }, []);

  const entries = useLiveQuery(async () => {
    const rows = await db.shiftEntries.toArray();
    return rows.filter((e) => !e.deletedAt);
  }, []);

  const presets = useLiveQuery(async () => {
    const rows = await db.exportPresets.toArray();
    return rows.filter((p) => !p.deletedAt).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }, []);

  useEffect(() => {
    void ensureDefaultExportPreset();
  }, []);

  const applyPresetToDraft = useCallback(
    (p: ExportPreset) => {
      setSelectedPresetId(p.id);
      setPresetName(p.name);
      const availableJobs = jobs ?? [];
      const fallbackJob = availableJobs.find(isJobActive) ?? availableJobs[0];
      const nextJobId =
        p.jobId && (jobs === undefined || availableJobs.some((j) => j.id === p.jobId))
          ? p.jobId
          : fallbackJob?.id ?? '';
      setSelectedJobId(nextJobId);
      setHeaderTemplate(p.headerTemplate);
      setDayListMode(p.dayListMode);
      setDateFormat(p.dateFormat);
      setTimeFormat(p.timeFormat);
      setTimeSeparator(p.timeSeparator);
      setUseFullwidthDigits(p.useFullwidthDigits);
      setIncludeShiftTitle(p.includeShiftTitle);
      setIncludeBreak(p.includeBreak);
      setOffDayLabel(p.offDayLabel);
      setIncludeSummary(p.includeSummary);
      setNextMonthPrefix(p.nextMonthPrefix);
      setFooterText(p.footerText);
      setManualOutput(null);
    },
    [jobs]
  );

  useEffect(() => {
    if (jobs === undefined) return;
    if (jobs.length === 0) {
      if (selectedJobId !== '') setSelectedJobId('');
      return;
    }
    const exists = jobs.some((j) => j.id === selectedJobId);
    if (!selectedJobId || !exists) {
      const preferred = jobs.find(isJobActive) ?? jobs[0];
      setSelectedJobId(preferred.id);
    }
  }, [jobs, selectedJobId]);

  useEffect(() => {
    if (presets && presets.length > 0 && !selectedPresetId) {
      applyPresetToDraft(presets[0]);
    }
  }, [applyPresetToDraft, presets, selectedPresetId]);

  const activeJob = useMemo(
    () => (jobs ?? []).find((j) => j.id === selectedJobId) ?? null,
    [jobs, selectedJobId]
  );

  const templatesById = useMemo(
    () => new Map((templates ?? []).map((t) => [t.id, t])),
    [templates]
  );

  const draftPreset: ExportPreset = useMemo(
    () => ({
      id: selectedPresetId || 'draft',
      createdAt: '',
      updatedAt: '',
      deletedAt: null,
      name: presetName,
      jobId: selectedJobId || null,
      headerTemplate,
      dayListMode,
      dateFormat,
      timeFormat,
      timeSeparator,
      useFullwidthDigits,
      includeShiftTitle,
      includeBreak,
      offDayLabel,
      includeSummary,
      nextMonthPrefix,
      footerText,
    }),
    [
      dateFormat,
      dayListMode,
      footerText,
      headerTemplate,
      includeBreak,
      includeShiftTitle,
      includeSummary,
      nextMonthPrefix,
      offDayLabel,
      presetName,
      selectedJobId,
      selectedPresetId,
      timeFormat,
      timeSeparator,
      useFullwidthDigits,
    ]
  );

  const generatedText = useMemo(
    () =>
      formatShiftExport({
        month,
        job: activeJob,
        preset: draftPreset,
        entries: activeJob ? entries ?? [] : [],
        templatesById,
        nextMonthRange: nextMonthEnabled
          ? { enabled: true, startDay: nextStartDay, endDay: nextEndDay }
          : undefined,
      }),
    [activeJob, draftPreset, entries, month, nextEndDay, nextMonthEnabled, nextStartDay, templatesById]
  );

  // Reset manual edits whenever generator inputs change
  useEffect(() => {
    setManualOutput(null);
  }, [generatedText]);

  const displayOutput = manualOutput ?? generatedText;

  const showToast = (msg: string) => {
    setStatusNotice(msg);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setStatusNotice(null);
      toastTimerRef.current = null;
    }, 2200);
  };

  const handleSavePreset = async (asNew: boolean) => {
    const cleanName = presetName.trim() || 'Custom Format';
    const currentPreset = (presets ?? []).find((p) => p.id === selectedPresetId);
    const saved = await saveExportPreset({
      id: asNew ? undefined : currentPreset?.id,
      createdAt: asNew ? undefined : currentPreset?.createdAt,
      name: asNew ? `${cleanName}${currentPreset ? ' (Copy)' : ''}` : cleanName,
      jobId: selectedJobId || null,
      headerTemplate,
      dayListMode,
      dateFormat,
      timeFormat,
      timeSeparator,
      useFullwidthDigits,
      includeShiftTitle,
      includeBreak,
      offDayLabel,
      includeSummary,
      nextMonthPrefix,
      footerText,
    });
    setSelectedPresetId(saved.id);
    setPresetName(saved.name);
    showToast(asNew ? 'Saved new export format!' : 'Format saved!');
  };

  const handleDeletePreset = async () => {
    if (!selectedPresetId || (presets?.length ?? 0) <= 1) return;
    await softDeleteExportPreset(selectedPresetId);
    const remaining = (presets ?? []).filter((p) => p.id !== selectedPresetId);
    if (remaining[0]) {
      applyPresetToDraft(remaining[0]);
    }
    showToast('Preset deleted.');
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(displayOutput);
      setCopied(true);
      showToast('Copied shift text to clipboard!');
      if (copiedTimerRef.current !== null) {
        window.clearTimeout(copiedTimerRef.current);
      }
      copiedTimerRef.current = window.setTimeout(() => {
        setCopied(false);
        copiedTimerRef.current = null;
      }, 1800);
    } catch {
      showToast('Select text manually to copy.');
    }
  };

  const handleShare = async () => {
    if (isNativePlatform()) {
      const shared = await shareShiftText(`${month} Shift`, displayOutput);
      if (shared) return;
    }
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: `${month} Shift`,
          text: displayOutput,
        });
        return;
      } catch {
        // User cancelled or share unsupported; fall back to copy
      }
    }
    await handleCopy();
  };

  return (
    <div className="flex-1 min-h-0 overflow-y-auto px-4 pt-3 pb-4 safe-top sm:px-6 sm:py-6">
      <div className="max-w-5xl mx-auto space-y-5 pb-12">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight">Export Shifts</h1>
            <p className="text-xs text-[var(--text-secondary)] mt-0.5 hidden sm:block">
              Customize &amp; save your manager format · paid leave always exports as 有給
            </p>
          </div>
          <div className="flex items-center gap-2">
            {statusNotice && (
              <span className="px-2.5 py-1 rounded-full bg-teal-500/15 text-[var(--paid-leave)] text-[11px] font-semibold">
                {statusNotice}
              </span>
            )}
            <HeaderSyncActions onOpenSettings={onOpenSettings} />
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left Controls */}
          <div className="lg:col-span-6 space-y-4">
            {/* Month, Job & Preset Bar */}
            <section className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-4 space-y-3">
              <div className="grid grid-cols-2 gap-2.5">
                <label className="block text-[11px] font-medium text-[var(--text-secondary)]">
                  Month
                  <input
                    type="month"
                    value={month}
                    onChange={(e) => setMonth(e.target.value)}
                    className="mt-1 w-full h-10 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-strong)] px-3 text-xs text-[var(--text-primary)]"
                  />
                </label>
                <label className="block text-[11px] font-medium text-[var(--text-secondary)]">
                  Job
                  <select
                    value={selectedJobId}
                    disabled={(jobs ?? []).length === 0}
                    onChange={(e) => setSelectedJobId(e.target.value)}
                    className="mt-1 w-full h-10 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-strong)] px-2.5 text-xs text-[var(--text-primary)] disabled:opacity-50"
                  >
                    {(jobs ?? []).length === 0 ? (
                      <option value="">No jobs added</option>
                    ) : (
                      (jobs ?? []).map((j) => (
                        <option key={j.id} value={j.id}>
                          {j.name}
                        </option>
                      ))
                    )}
                  </select>
                </label>
              </div>

              <div className="pt-2 border-t border-[var(--border-subtle)] space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                    Saved Format Preset
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => void handleSavePreset(false)}
                      className="h-7 px-2.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Save className="w-3 h-3" />
                      <span>Save</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleSavePreset(true)}
                      className="h-7 px-2.5 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-strong)] text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Plus className="w-3 h-3" />
                      <span>New</span>
                    </button>
                    {(presets?.length ?? 0) > 1 && (
                      <button
                        type="button"
                        onClick={() => void handleDeletePreset()}
                        aria-label="Delete preset"
                        className="h-7 w-7 rounded-lg bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-red-400 flex items-center justify-center cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <select
                    aria-label="Select preset"
                    value={selectedPresetId}
                    onChange={(e) => {
                      const found = (presets ?? []).find((p) => p.id === e.target.value);
                      if (found) applyPresetToDraft(found);
                    }}
                    className="h-9 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-strong)] px-2.5 text-xs"
                  >
                    {(presets ?? []).map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    aria-label="Preset name"
                    value={presetName}
                    onChange={(e) => setPresetName(e.target.value)}
                    placeholder="Preset name"
                    className="h-9 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-strong)] px-3 text-xs"
                  />
                </div>
              </div>
            </section>

            {/* Editable Format Controls */}
            <section className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-4 space-y-3.5">
              {/* Editable Month Header */}
              <div className="space-y-1.5">
                <label className="block text-[11px] font-medium text-[var(--text-secondary)]">
                  Month Header
                  <input
                    type="text"
                    value={headerTemplate}
                    onChange={(e) => setHeaderTemplate(e.target.value)}
                    className="mt-1 w-full h-10 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-strong)] px-3 text-xs"
                  />
                </label>
                <div className="flex flex-wrap gap-1">
                  {HEADER_TOKENS.map((tok) => (
                    <button
                      key={tok}
                      type="button"
                      onClick={() => setHeaderTemplate((prev) => `${prev}${tok}`)}
                      className="px-2 py-0.5 rounded-md bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[10px] font-mono text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                    >
                      {tok}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <label className="block text-[11px] font-medium text-[var(--text-secondary)]">
                  Day List Mode
                  <select
                    value={dayListMode}
                    onChange={(e) => setDayListMode(e.target.value as DayListMode)}
                    className="mt-1 w-full h-10 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-strong)] px-2.5 text-xs"
                  >
                    <option value="all_blank_off">All days (blank off-days)</option>
                    <option value="all_labeled_off">All days (with off label)</option>
                    <option value="shifts_only">Worked &amp; 有給 days only</option>
                  </select>
                </label>

                <label className="block text-[11px] font-medium text-[var(--text-secondary)]">
                  Date Style
                  <select
                    value={dateFormat}
                    onChange={(e) => setDateFormat(e.target.value as ExportDateFormat)}
                    className="mt-1 w-full h-10 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-strong)] px-2.5 text-xs"
                  >
                    <option value="day_only">1, 2, 3 (Day number)</option>
                    <option value="M/D(ddd_jp)">1/5(月)</option>
                    <option value="M月D日(ddd_jp)">1月5日(月)</option>
                    <option value="MM/DD(ddd_jp)">01/05(月)</option>
                    <option value="MMM D (ddd_en)">Jan 5 (Mon)</option>
                  </select>
                </label>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <label className="block text-[11px] font-medium text-[var(--text-secondary)]">
                  Time Style
                  <select
                    value={timeFormat}
                    onChange={(e) => setTimeFormat(e.target.value as ExportTimeFormat)}
                    className="mt-1 w-full h-10 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-strong)] px-2.5 text-xs"
                  >
                    <option value="jp_hours_only">１６時から２２時まで (Hours)</option>
                    <option value="jp_exact">１０時１５分から１６時まで (Exact)</option>
                    <option value="colon">10:15-16:00</option>
                    <option value="tilde">10:15〜16:00</option>
                  </select>
                </label>

                <label className="flex items-center justify-between rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] px-3 h-10 mt-4.5 text-xs cursor-pointer">
                  <span>Full-width JP digits</span>
                  <input
                    type="checkbox"
                    checked={useFullwidthDigits}
                    onChange={(e) => setUseFullwidthDigits(e.target.checked)}
                    className="w-4 h-4 accent-blue-500"
                  />
                </label>
              </div>

              {(dayListMode === 'all_labeled_off' || timeFormat === 'colon') && (
                <div className="grid grid-cols-2 gap-2.5">
                  {dayListMode === 'all_labeled_off' && (
                    <label className="block text-[11px] font-medium text-[var(--text-secondary)]">
                      Off-Day Label
                      <input
                        type="text"
                        value={offDayLabel}
                        onChange={(e) => setOffDayLabel(e.target.value)}
                        className="mt-1 w-full h-10 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-strong)] px-3 text-xs"
                      />
                    </label>
                  )}
                  {timeFormat === 'colon' && (
                    <label className="block text-[11px] font-medium text-[var(--text-secondary)]">
                      Time Separator
                      <select
                        value={timeSeparator}
                        onChange={(e) => setTimeSeparator(e.target.value)}
                        className="mt-1 w-full h-10 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-strong)] px-2.5 text-xs"
                      >
                        <option value="-">10:15-16:00</option>
                        <option value=" - ">10:15 - 16:00</option>
                        <option value="~">10:15~16:00</option>
                      </select>
                    </label>
                  )}
                </div>
              )}

              <div className="flex flex-wrap gap-3 text-xs pt-1">
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeShiftTitle}
                    onChange={(e) => setIncludeShiftTitle(e.target.checked)}
                    className="w-3.5 h-3.5 accent-blue-500"
                  />
                  <span>Shift Title</span>
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeBreak}
                    onChange={(e) => setIncludeBreak(e.target.checked)}
                    className="w-3.5 h-3.5 accent-blue-500"
                  />
                  <span>Break Time</span>
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeSummary}
                    onChange={(e) => setIncludeSummary(e.target.checked)}
                    className="w-3.5 h-3.5 accent-blue-500"
                  />
                  <span>Summary Total</span>
                </label>
              </div>

              {/* Next Month Spillover */}
              <div className="rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] p-3 space-y-2">
                <label className="flex items-center justify-between text-xs font-medium cursor-pointer">
                  <span>Include Next-Month Spillover (e.g. -&gt;1月)</span>
                  <input
                    type="checkbox"
                    checked={nextMonthEnabled}
                    onChange={(e) => setNextMonthEnabled(e.target.checked)}
                    className="w-4 h-4 accent-blue-500"
                  />
                </label>
                {nextMonthEnabled && (
                  <div className="grid grid-cols-3 gap-2 pt-1">
                    <label className="text-[10px] text-[var(--text-secondary)]">
                      Prefix
                      <input
                        type="text"
                        value={nextMonthPrefix}
                        onChange={(e) => setNextMonthPrefix(e.target.value)}
                        className="mt-1 w-full h-8 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-strong)] px-2 text-xs"
                      />
                    </label>
                    <label className="text-[10px] text-[var(--text-secondary)]">
                      Start Day
                      <input
                        type="number"
                        min={1}
                        max={31}
                        value={nextStartDay}
                        onChange={(e) => setNextStartDay(Math.max(1, Number(e.target.value) || 1))}
                        className="mt-1 w-full h-8 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-strong)] px-2 text-xs tabular-nums"
                      />
                    </label>
                    <label className="text-[10px] text-[var(--text-secondary)]">
                      End Day
                      <input
                        type="number"
                        min={1}
                        max={31}
                        value={nextEndDay}
                        onChange={(e) => setNextEndDay(Math.max(1, Number(e.target.value) || 1))}
                        className="mt-1 w-full h-8 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-strong)] px-2 text-xs tabular-nums"
                      />
                    </label>
                  </div>
                )}
              </div>

              {/* Editable Text at the End */}
              <label className="block text-[11px] font-medium text-[var(--text-secondary)]">
                Text at the End
                <textarea
                  rows={2}
                  value={footerText}
                  onChange={(e) => setFooterText(e.target.value)}
                  placeholder="どうぞよろしくお願いいたします。"
                  className="mt-1 w-full rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-strong)] p-3 text-xs focus:outline-none focus:border-blue-500"
                />
              </label>
            </section>
          </div>

          {/* Right Live Preview & Actions */}
          <div className="lg:col-span-6 space-y-3 lg:sticky lg:top-4">
            <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                  Message Preview (Editable)
                </span>
                <span className="px-2 py-0.5 rounded-full bg-teal-500/15 text-[var(--paid-leave)] text-[10px] font-semibold">
                  Paid Leave → 有給
                </span>
              </div>

              <textarea
                aria-label="Shift export message preview"
                rows={18}
                value={displayOutput}
                onChange={(e) => setManualOutput(e.target.value)}
                className="w-full rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] p-3.5 text-xs font-mono leading-relaxed text-[var(--text-primary)] focus:outline-none focus:border-blue-500"
              />

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => void handleCopy()}
                  className="h-11 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer"
                >
                  {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                  <span>{copied ? 'Copied!' : 'Copy'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleShare()}
                  className="h-11 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-strong)] hover:bg-[var(--bg-hover)] text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Share2 className="w-4 h-4" />
                  <span>Share</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
