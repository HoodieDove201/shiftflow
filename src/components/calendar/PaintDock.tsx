import { ListFilter, Plus, X } from 'lucide-react';
import { getColorOption, renderBadgeIcon } from '../../lib/icons';
import type { Job, ShiftTemplate } from '../../types/models';

export type PaintBrush =
  | { kind: 'template'; template: ShiftTemplate }
  | { kind: 'paid_leave'; job: Job }
  | null;

interface PaintDockProps {
  open: boolean;
  jobs: Job[];
  templates: ShiftTemplate[];
  activeBrush: PaintBrush;
  paidLeaveJobId: string;
  onChangePaidLeaveJobId: (jobId: string) => void;
  onSelectBrush: (brush: PaintBrush) => void;
  onOpenNewTemplate: () => void;
  onClose: () => void;
}

export function PaintDock({
  open,
  jobs,
  templates,
  activeBrush,
  paidLeaveJobId,
  onChangePaidLeaveJobId,
  onSelectBrush,
  onOpenNewTemplate,
  onClose,
}: PaintDockProps) {
  if (!open) return null;

  const jobsById = new Map(jobs.map((j) => [j.id, j]));
  const paidLeaveJob = jobsById.get(paidLeaveJobId) ?? jobs[0] ?? null;

  const activeJobName =
    activeBrush?.kind === 'template'
      ? jobsById.get(activeBrush.template.jobId)?.name ?? ''
      : activeBrush?.kind === 'paid_leave'
      ? activeBrush.job.name
      : 'Tap shift to delete';

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-[calc(58px+env(safe-area-inset-bottom))] lg:bottom-4 lg:left-[72px] z-30 flex flex-col items-center px-3">
      {/* Floating Job Name Pill & Close Button Row */}
      <div className="w-full max-w-xl flex items-center justify-between mb-2">
        <div className="w-9" />
        <div className="pointer-events-auto px-4 py-1 rounded-full bg-[var(--bg-elevated)]/95 border border-[var(--border-strong)] text-xs font-semibold text-[var(--text-primary)] shadow-lg backdrop-blur-md">
          {activeJobName}
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Exit Paint Mode"
          className="pointer-events-auto w-9 h-9 rounded-full bg-[var(--dock-bg)] text-[var(--dock-fg)] shadow-lg flex items-center justify-center hover:scale-105 transition cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* High-Contrast SuperShift-Style Picker Dock */}
      <div className="pointer-events-auto w-full max-w-xl rounded-3xl bg-[var(--dock-bg)] text-[var(--dock-fg)] shadow-2xl border border-black/10 px-2.5 py-2 flex items-center gap-1.5">
        <div className="w-8 h-12 rounded-2xl flex items-center justify-center opacity-50 shrink-0">
          <ListFilter className="w-4 h-4" />
        </div>

        <div className="flex-1 min-w-0 flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5">
          {templates.map((tmpl) => {
            const isSelected =
              activeBrush?.kind === 'template' && activeBrush.template.id === tmpl.id;
            const c = getColorOption(tmpl.color);

            return (
              <button
                key={tmpl.id}
                type="button"
                onClick={() =>
                  onSelectBrush(isSelected ? null : { kind: 'template', template: tmpl })
                }
                className={`shrink-0 rounded-2xl px-2.5 py-1.5 flex items-center gap-2 transition cursor-pointer ${
                  isSelected
                    ? 'ring-2 ring-blue-500 bg-black/8'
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
                  <div className="flex flex-col text-left text-[11px] font-semibold tabular-nums leading-tight pr-1 opacity-85">
                    <span>{tmpl.isAllDay ? 'All' : tmpl.startTime}</span>
                    <span>{tmpl.isAllDay ? 'Day' : tmpl.endTime}</span>
                  </div>
                )}
              </button>
            );
          })}

          {/* Dedicated 有給 Stamp Chip */}
          {paidLeaveJob && (
            <div className="shrink-0 flex items-center gap-1">
              <button
                type="button"
                onClick={() => {
                  const isSelected = activeBrush?.kind === 'paid_leave';
                  onSelectBrush(isSelected ? null : { kind: 'paid_leave', job: paidLeaveJob });
                }}
                className={`rounded-2xl px-2.5 py-1.5 flex flex-col items-center gap-1 transition cursor-pointer ${
                  activeBrush?.kind === 'paid_leave'
                    ? 'ring-2 ring-teal-500 bg-teal-500/15'
                    : 'hover:bg-black/5'
                }`}
              >
                <span className="w-8 h-8 rounded-full bg-teal-500 text-white font-bold text-[10px] flex items-center justify-center shadow-sm">
                  有給
                </span>
                <span className="text-[11px] font-semibold leading-none max-w-[64px] truncate">
                  {jobs.length > 1 ? paidLeaveJob.name : '有給'}
                </span>
              </button>
              {jobs.length > 1 && (
                <select
                  aria-label="Paid leave workplace"
                  value={paidLeaveJob.id}
                  onChange={(e) => {
                    const nextJob = jobsById.get(e.target.value);
                    onChangePaidLeaveJobId(e.target.value);
                    if (nextJob && activeBrush?.kind === 'paid_leave') {
                      onSelectBrush({ kind: 'paid_leave', job: nextJob });
                    }
                  }}
                  className="h-7 max-w-[74px] rounded-lg bg-black/10 px-1.5 text-[10px] font-semibold focus:outline-none"
                >
                  {jobs.map((j) => (
                    <option key={j.id} value={j.id} className="text-black">
                      {j.name}
                    </option>
                  ))}
                </select>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={onOpenNewTemplate}
            className="shrink-0 rounded-2xl px-2.5 py-1.5 flex flex-col items-center gap-1 hover:bg-black/5 transition cursor-pointer"
          >
            <span className="w-8 h-8 rounded-full bg-black/10 flex items-center justify-center">
              <Plus className="w-4 h-4" />
            </span>
            <span className="text-[11px] font-medium leading-none">New Shift</span>
          </button>
        </div>
      </div>
    </div>
  );
}
