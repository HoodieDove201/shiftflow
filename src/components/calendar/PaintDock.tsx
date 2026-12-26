import { useEffect, useState } from 'react';
import { Clock, ListFilter, X } from 'lucide-react';
import { TimeSelect } from '../common/TimeSelect';
import { getColorOption, renderBadgeIcon } from '../../lib/icons';
import type { Job, ShiftTemplate } from '../../types/models';

export type PaintBrush = {
  kind: 'template';
  template: ShiftTemplate;
  isPaidLeave?: boolean;
  customStartTime?: string;
  customEndTime?: string;
  customBreakMinutes?: number;
} | null;

interface PaintDockProps {
  open: boolean;
  jobs: Job[];
  templates: ShiftTemplate[];
  activeBrush: PaintBrush;
  onSelectBrush: (brush: PaintBrush) => void;
  onClose: () => void;
}

export function isCustomBrush(
  brush: PaintBrush
): brush is NonNullable<PaintBrush> {
  if (!brush) return false;
  const tmpl = brush.template;
  return (
    (brush.customStartTime !== undefined && brush.customStartTime !== tmpl.startTime) ||
    (brush.customEndTime !== undefined && brush.customEndTime !== tmpl.endTime) ||
    (brush.customBreakMinutes !== undefined && brush.customBreakMinutes !== tmpl.breakMinutes)
  );
}

export function PaintDock({
  open,
  jobs,
  templates,
  activeBrush,
  onSelectBrush,
  onClose,
}: PaintDockProps) {
  const [customOpen, setCustomOpen] = useState(false);
  const selectedTemplateId = activeBrush?.template.id ?? null;

  useEffect(() => {
    setCustomOpen(false);
  }, [open, selectedTemplateId]);

  if (!open) return null;

  const jobsById = new Map(jobs.map((j) => [j.id, j]));
  const isCustomized = isCustomBrush(activeBrush);
  const isPaidLeaveActive = Boolean(activeBrush?.isPaidLeave);

  const activeJobName = activeBrush
    ? jobsById.get(activeBrush.template.jobId)?.name ?? ''
    : '';
  const pillLabel = activeBrush
    ? isPaidLeaveActive
      ? activeJobName
        ? `${activeJobName} · 有給`
        : '有給'
      : activeJobName
    : 'Tap shift to delete';

  return (
    <div className="shrink-0 w-full bg-[var(--bg-canvas)] border-t border-[var(--border-subtle)] px-2.5 pt-1.5 pb-2 flex flex-col items-center z-20">
      {/* Job Name Pill & Close Button Row */}
      <div className="w-full max-w-xl flex items-center justify-between mb-1.5">
        <div className="w-8" />
        <div
          className={`px-3.5 py-0.5 rounded-full bg-[var(--bg-elevated)] border text-xs font-semibold shadow-sm ${
            isPaidLeaveActive
              ? 'border-teal-500/50 text-[var(--paid-leave)]'
              : 'border-[var(--border-strong)] text-[var(--text-primary)]'
          }`}
        >
          {pillLabel}
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Exit Paint Mode"
          className="w-8 h-8 rounded-full bg-[var(--dock-bg)] text-[var(--dock-fg)] shadow-md flex items-center justify-center hover:scale-105 transition cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Inline Custom Time Editor Card */}
      {customOpen && activeBrush && (
        <div className="w-full max-w-xl mb-1.5 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-strong)] p-3 shadow-xl">
          <div className="flex items-center justify-between gap-2 mb-2.5">
            <span className="text-xs font-semibold text-[var(--text-primary)] truncate">
              Custom Time · {activeBrush.template.title}
            </span>
            <div className="flex items-center gap-1.5 shrink-0">
              {isCustomized && (
                <button
                  type="button"
                  onClick={() =>
                    onSelectBrush({
                      kind: 'template',
                      template: activeBrush.template,
                      isPaidLeave: activeBrush.isPaidLeave,
                    })
                  }
                  className="h-7 px-2.5 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[11px] font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  Reset
                </button>
              )}
              <button
                type="button"
                onClick={() => setCustomOpen(false)}
                className="h-7 px-3 rounded-lg bg-blue-600 text-white text-[11px] font-semibold hover:bg-blue-500 cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <div className="flex flex-col gap-1">
              <span className="text-[10px] font-semibold text-[var(--text-secondary)]">Start</span>
              <TimeSelect
                label="Start time"
                value={activeBrush.customStartTime ?? activeBrush.template.startTime}
                onChange={(nextVal) =>
                  onSelectBrush({
                    kind: 'template',
                    template: activeBrush.template,
                    isPaidLeave: activeBrush.isPaidLeave,
                    customStartTime: nextVal,
                    customEndTime: activeBrush.customEndTime ?? activeBrush.template.endTime,
                    customBreakMinutes:
                      activeBrush.customBreakMinutes ?? activeBrush.template.breakMinutes,
                  })
                }
                variant="elevated"
                compact
              />
            </div>

            <div className="flex flex-col gap-1">
              <span className="text-[10px] font-semibold text-[var(--text-secondary)]">End</span>
              <TimeSelect
                label="End time"
                value={activeBrush.customEndTime ?? activeBrush.template.endTime}
                onChange={(nextVal) =>
                  onSelectBrush({
                    kind: 'template',
                    template: activeBrush.template,
                    isPaidLeave: activeBrush.isPaidLeave,
                    customStartTime: activeBrush.customStartTime ?? activeBrush.template.startTime,
                    customEndTime: nextVal,
                    customBreakMinutes:
                      activeBrush.customBreakMinutes ?? activeBrush.template.breakMinutes,
                  })
                }
                variant="elevated"
                compact
              />
            </div>

            <label className="flex flex-col gap-1">
              <span className="text-[10px] font-semibold text-[var(--text-secondary)]">
                Break (m)
              </span>
              <input
                type="number"
                min="0"
                step="5"
                value={activeBrush.customBreakMinutes ?? activeBrush.template.breakMinutes}
                onChange={(e) => {
                  const parsed = Math.max(0, Number(e.target.value) || 0);
                  onSelectBrush({
                    kind: 'template',
                    template: activeBrush.template,
                    isPaidLeave: activeBrush.isPaidLeave,
                    customStartTime: activeBrush.customStartTime ?? activeBrush.template.startTime,
                    customEndTime: activeBrush.customEndTime ?? activeBrush.template.endTime,
                    customBreakMinutes: parsed,
                  });
                }}
                className="h-9 w-full rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] px-2 text-xs font-semibold tabular-nums text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </label>
          </div>
        </div>
      )}

      {/* High-Contrast SuperShift-Style Picker Dock */}
      <div className="w-full max-w-xl rounded-3xl bg-[var(--dock-bg)] text-[var(--dock-fg)] shadow-xl border border-black/10 px-2.5 py-1.5 flex items-center gap-1.5">
        <div className="w-8 h-12 rounded-2xl flex items-center justify-center opacity-50 shrink-0">
          <ListFilter className="w-4 h-4" />
        </div>

        <div className="flex-1 min-w-0 flex items-center gap-1.5 overflow-x-auto no-scrollbar px-1 py-1">
          {templates.map((tmpl) => {
            const isSelected = activeBrush?.template.id === tmpl.id;
            const c = getColorOption(tmpl.color);
            const hasCustom = isSelected && isCustomized;
            const showTimed = isSelected && (hasCustom || !tmpl.isAllDay);
            const displayStart =
              isSelected && showTimed
                ? activeBrush.customStartTime ?? tmpl.startTime
                : 'All';
            const displayEnd =
              isSelected && showTimed
                ? activeBrush.customEndTime ?? tmpl.endTime
                : 'Day';

            return (
              <button
                key={tmpl.id}
                type="button"
                onClick={() =>
                  onSelectBrush(isSelected ? null : { kind: 'template', template: tmpl })
                }
                className={`shrink-0 rounded-2xl px-2.5 py-1.5 flex items-center gap-2 transition cursor-pointer ${
                  isSelected
                    ? isPaidLeaveActive
                      ? 'ring-2 ring-inset ring-teal-500 bg-teal-500/12'
                      : 'ring-2 ring-inset ring-blue-500 bg-black/8'
                    : 'hover:bg-black/5'
                }`}
              >
                <div className="flex flex-col items-center gap-1 min-w-[46px]">
                  <span
                    className="w-8 h-8 rounded-full flex items-center justify-center shadow-sm"
                    style={{ backgroundColor: c.hex, color: c.textHex }}
                  >
                    {renderBadgeIcon(tmpl.iconType, tmpl.iconValue, 'w-4 h-4')}
                  </span>
                  <span className="text-[11px] font-semibold leading-tight py-0.5 max-w-[66px] truncate">
                    {tmpl.title}
                  </span>
                </div>

                {isSelected && (
                  <div
                    className={`flex flex-col text-left text-[11px] font-semibold tabular-nums leading-tight pr-1 ${
                      isPaidLeaveActive
                        ? 'text-teal-700'
                        : hasCustom
                        ? 'text-blue-600'
                        : 'opacity-85'
                    }`}
                  >
                    {isPaidLeaveActive && (
                      <span className="text-[9px] font-bold leading-none mb-0.5 text-teal-600">
                        有給
                      </span>
                    )}
                    <span>{displayStart}</span>
                    <span>{displayEnd}</span>
                  </div>
                )}
              </button>
            );
          })}

          {/* Contextual Paid Leave Switch & Custom Time Button — shown only when a shift is selected */}
          {activeBrush && (
            <>
              <button
                type="button"
                role="switch"
                aria-checked={isPaidLeaveActive}
                aria-label="Paid Leave (有給)"
                onClick={() =>
                  onSelectBrush({
                    ...activeBrush,
                    isPaidLeave: !isPaidLeaveActive,
                  })
                }
                className={`shrink-0 rounded-2xl px-2.5 py-1.5 flex flex-col items-center gap-1 transition cursor-pointer ${
                  isPaidLeaveActive
                    ? 'ring-2 ring-inset ring-teal-500 bg-teal-500/15 text-teal-700'
                    : 'hover:bg-black/5'
                }`}
              >
                <span className="h-8 flex items-center justify-center">
                  <span
                    className={`relative w-9 h-5 rounded-full transition-colors ${
                      isPaidLeaveActive ? 'bg-teal-500' : 'bg-black/20'
                    }`}
                  >
                    <span
                      className={`absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-white shadow transition-transform ${
                        isPaidLeaveActive ? 'translate-x-4' : 'translate-x-0'
                      }`}
                    />
                  </span>
                </span>
                <span className="text-[11px] font-semibold leading-none">有給</span>
              </button>

              <button
                type="button"
                onClick={() => setCustomOpen((prev) => !prev)}
                aria-expanded={customOpen}
                className={`shrink-0 rounded-2xl px-2.5 py-1.5 flex flex-col items-center gap-1 transition cursor-pointer ${
                  customOpen || isCustomized
                    ? 'ring-2 ring-inset ring-blue-500 bg-blue-500/15 text-blue-600'
                    : 'hover:bg-black/5'
                }`}
              >
                <span
                  className={`w-8 h-8 rounded-full flex items-center justify-center ${
                    customOpen || isCustomized
                      ? 'bg-blue-600 text-white'
                      : 'bg-black/10'
                  }`}
                >
                  <Clock className="w-4 h-4" />
                </span>
                <span className="text-[11px] font-semibold leading-none">Custom</span>
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
