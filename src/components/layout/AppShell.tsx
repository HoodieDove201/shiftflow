import type { ComponentType, ReactNode } from 'react';
import {
  BarChart3,
  Briefcase,
  CalendarDays,
  Clock,
  Cloud,
  FileOutput,
  Settings,
} from 'lucide-react';
import { useSync } from '../../context/SyncContext';
import type { AppTab } from '../../types/models';

interface AppShellProps {
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
  onOpenSettings: () => void;
  children: ReactNode;
}

const NAV_ITEMS: Array<{
  id: AppTab;
  label: string;
  icon: ComponentType<{ className?: string }>;
}> = [
  { id: 'calendar', label: 'Calendar', icon: CalendarDays },
  { id: 'shifts', label: 'Shifts', icon: Clock },
  { id: 'jobs', label: 'Jobs', icon: Briefcase },
  { id: 'export', label: 'Export', icon: FileOutput },
  { id: 'reports', label: 'Reports', icon: BarChart3 },
];

export function AppShell({
  activeTab,
  onSelectTab,
  onOpenSettings,
  children,
}: AppShellProps) {
  const { account, syncStatus, syncNow } = useSync();

  return (
    <div className="h-dvh w-full flex flex-col lg:flex-row bg-[var(--bg-canvas)] text-[var(--text-primary)] overflow-hidden">
      {/* Desktop Left Navigation Rail (logo-free) */}
      <aside className="hidden lg:flex lg:w-[72px] lg:flex-col lg:items-center lg:justify-between border-r border-[var(--border-subtle)] bg-[var(--bg-surface)] py-3 shrink-0">
        <nav className="flex flex-col items-center gap-1.5 w-full px-1.5 pt-1" aria-label="Primary">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`w-full py-2.5 rounded-xl flex flex-col items-center gap-1 text-[10px] font-medium transition cursor-pointer ${
                  active
                    ? 'bg-blue-500/15 text-blue-400 font-semibold'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Icon className="w-5 h-5" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="flex flex-col items-center gap-3">
          <button
            type="button"
            onClick={() => void syncNow(true)}
            title={
              account
                ? `${account.email} (${syncStatus})`
                : 'Google Drive Sync (Local Only)'
            }
            className="w-10 h-10 rounded-xl flex items-center justify-center hover:bg-[var(--bg-elevated)] transition relative cursor-pointer"
          >
            <Cloud className="w-5 h-5 text-[var(--text-secondary)]" />
            <span
              className={`absolute top-2 right-2 w-2 h-2 rounded-full ${
                syncStatus === 'synced' || syncStatus === 'idle'
                  ? 'bg-emerald-400'
                  : syncStatus === 'syncing' || syncStatus === 'pending'
                  ? 'bg-blue-400 animate-pulse'
                  : syncStatus === 'error'
                  ? 'bg-red-400'
                  : syncStatus === 'needs_reconnect'
                  ? 'bg-amber-400'
                  : 'bg-zinc-500'
              }`}
            />
          </button>
          <button
            type="button"
            onClick={onOpenSettings}
            aria-label="Settings"
            className="w-10 h-10 rounded-xl flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] transition cursor-pointer"
          >
            <Settings className="w-5 h-5" />
          </button>
        </div>
      </aside>

      {/* Main Content Area (single-row headers live inside each page) */}
      <div className="flex-1 min-w-0 min-h-0 flex flex-col">
        <main className="flex-1 min-h-0 overflow-hidden flex flex-col">{children}</main>

        {/* Mobile Floating Capsule Dock (Design C — S23 Ultra thumb zone) */}
        <div className="lg:hidden px-3 pt-1 pb-2 bg-[var(--bg-canvas)] safe-bottom shrink-0">
          <nav
            aria-label="Mobile Navigation"
            className="mx-auto max-w-md rounded-full bg-[var(--dock-nav-bg)] border border-[var(--border-strong)] shadow-2xl backdrop-blur-xl grid grid-cols-5 p-1"
          >
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectTab(item.id)}
                  className={`py-1.5 rounded-full flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition cursor-pointer ${
                    active
                      ? 'text-blue-400 bg-blue-500/15 font-semibold'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <Icon className="w-[18px] h-[18px]" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>
      </div>
    </div>
  );
}
