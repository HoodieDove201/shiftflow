import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { ChevronDown, ChevronRight, Plus } from 'lucide-react';
import { db } from '../db/database';
import { isJobActive } from '../lib/dateUtils';
import { getColorOption, renderBadgeIcon } from '../lib/icons';
import { calculateShiftMinutes, formatMinutesToHoursLabel } from '../lib/salary';
import { ShiftTemplateModal } from '../components/shifts/ShiftTemplateModal';
import { HeaderSyncActions } from '../components/layout/HeaderSyncActions';
import type { Job, ShiftTemplate } from '../types/models';

interface ShiftsPageProps {
  onOpenSettings: () => void;
}

export function ShiftsPage({ onOpenSettings }: ShiftsPageProps) {
  const [collapsedJobs, setCollapsedJobs] = useState<Record<string, boolean>>({});
  const [modalOpen, setModalOpen] = useState(false);
  const [editingTemplate, setEditingTemplate] = useState<ShiftTemplate | null>(null);
  const [targetJobId, setTargetJobId] = useState('');

  const jobs = useLiveQuery(async () => {
    const rows = await db.jobs.toArray();
    return rows.filter(isJobActive).sort((a, b) => a.sortOrder - b.sortOrder);
  }, []);

  const templates = useLiveQuery(async () => {
    const rows = await db.shiftTemplates.toArray();
    return rows.filter((t) => !t.deletedAt).sort((a, b) => a.sortOrder - b.sortOrder);
  }, []);

  const activeJobs = jobs ?? [];
  const allTemplates = templates ?? [];

  const grouped = useMemo(() => {
    const map = new Map<string, ShiftTemplate[]>();
    for (const j of activeJobs) {
      map.set(j.id, []);
    }
    for (const t of allTemplates) {
      if (t.isArchived) continue;
      const list = map.get(t.jobId);
      if (list) list.push(t);
    }
    return map;
  }, [activeJobs, allTemplates]);

  const toggleCollapse = (jobId: string) => {
    setCollapsedJobs((prev) => ({ ...prev, [jobId]: !prev[jobId] }));
  };

  const openCreateForJob = (job: Job) => {
    setEditingTemplate(null);
    setTargetJobId(job.id);
    setModalOpen(true);
  };

  const openEditTemplate = (tmpl: ShiftTemplate) => {
    setEditingTemplate(tmpl);
    setTargetJobId(tmpl.jobId);
    setModalOpen(true);
  };

  return (
    <div className="flex-1 min-h-0 overflow-y-auto px-4 pt-3 pb-4 safe-top sm:px-6 sm:py-6">
      <div className="max-w-3xl mx-auto space-y-5 pb-12">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight">Templates</h1>
            <p className="text-xs text-[var(--text-secondary)] mt-0.5 hidden sm:block">
              Saved shifts grouped by workplace for quick calendar painting
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            {activeJobs.length > 0 && (
              <button
                type="button"
                onClick={() => openCreateForJob(activeJobs[0])}
                className="h-8 px-3 rounded-full bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Shift</span>
              </button>
            )}
            <HeaderSyncActions onOpenSettings={onOpenSettings} />
          </div>
        </div>

        {activeJobs.length === 0 ? (
          <div className="rounded-3xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-8 text-center space-y-2">
            <p className="text-sm font-semibold">Add a Part-Time Job first</p>
            <p className="text-xs text-[var(--text-secondary)]">
              Open the <strong>Jobs</strong> tab to add a workplace (e.g. GrillRon or Sushi), then
              create shift templates here.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {activeJobs.map((job) => {
              const jobTemplates = grouped.get(job.id) ?? [];
              const collapsed = Boolean(collapsedJobs[job.id]);
              return (
                <section
                  key={job.id}
                  className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] overflow-hidden"
                >
                  <button
                    type="button"
                    onClick={() => toggleCollapse(job.id)}
                    className="w-full px-4 py-3.5 flex items-center justify-between hover:bg-[var(--bg-elevated)]/50 transition cursor-pointer"
                  >
                    <div className="flex items-center gap-2.5">
                      <span
                        className="w-6 h-6 rounded-full flex items-center justify-center"
                        style={{
                          backgroundColor: getColorOption(job.color).hex,
                          color: getColorOption(job.color).textHex,
                        }}
                      >
                        {renderBadgeIcon(job.iconType, job.iconValue, 'w-3.5 h-3.5')}
                      </span>
                      <span className="font-bold text-base">{job.name}</span>
                      <span className="text-xs text-[var(--text-muted)]">({jobTemplates.length})</span>
                    </div>
                    {collapsed ? (
                      <ChevronRight className="w-4 h-4 text-[var(--text-secondary)]" />
                    ) : (
                      <ChevronDown className="w-4 h-4 text-[var(--text-secondary)]" />
                    )}
                  </button>

                  {!collapsed && (
                    <div className="divide-y divide-[var(--border-subtle)] border-t border-[var(--border-subtle)]">
                      {jobTemplates.map((tmpl) => {
                        const c = getColorOption(tmpl.color);
                        const dur = calculateShiftMinutes(
                          tmpl.startTime,
                          tmpl.endTime,
                          tmpl.breakMinutes,
                          tmpl.isAllDay
                        );
                        return (
                          <button
                            key={tmpl.id}
                            type="button"
                            onClick={() => openEditTemplate(tmpl)}
                            className="w-full px-4 py-3 flex items-center justify-between gap-3 hover:bg-[var(--bg-elevated)]/60 transition text-left cursor-pointer"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <div
                                className="w-9 h-9 rounded-full flex items-center justify-center shrink-0"
                                style={{ backgroundColor: c.hex, color: c.textHex }}
                              >
                                {renderBadgeIcon(tmpl.iconType, tmpl.iconValue, 'w-4 h-4')}
                              </div>
                              <div className="min-w-0">
                                <div className="font-semibold text-sm truncate">{tmpl.title}</div>
                                <div className="text-xs text-[var(--text-secondary)] tabular-nums">
                                  {tmpl.isAllDay
                                    ? 'All Day'
                                    : `${tmpl.startTime} - ${tmpl.endTime}`}{' '}
                                  · {formatMinutesToHoursLabel(dur.netMinutes)}
                                  {tmpl.breakMinutes > 0 ? ` · ${tmpl.breakMinutes}m break` : ''}
                                  {tmpl.location ? ` · ${tmpl.location}` : ''}
                                </div>
                              </div>
                            </div>
                            <ChevronRight className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
                          </button>
                        );
                      })}

                      <button
                        type="button"
                        onClick={() => openCreateForJob(job)}
                        className="w-full px-4 py-3 flex items-center gap-3 text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]/60 transition cursor-pointer"
                      >
                        <span className="w-9 h-9 rounded-full bg-[var(--text-primary)] text-[var(--bg-canvas)] flex items-center justify-center shrink-0">
                          <Plus className="w-4 h-4" />
                        </span>
                        <span>Add Shift</span>
                      </button>
                    </div>
                  )}
                </section>
              );
            })}
          </div>
        )}
      </div>

      <ShiftTemplateModal
        open={modalOpen}
        initialTemplate={editingTemplate}
        defaultJobId={targetJobId || (activeJobs[0]?.id ?? '')}
        jobs={activeJobs}
        defaultSortOrder={allTemplates.length}
        onClose={() => setModalOpen(false)}
      />
    </div>
  );
}
