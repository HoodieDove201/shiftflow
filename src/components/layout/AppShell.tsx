import React from 'react';
import {
  AlertCircle,
  BarChart3,
  Briefcase,
  CalendarDays,
  Clock,
  Cloud,
  CloudOff,
  FileOutput,
  Loader2,
  RefreshCw,
  Settings,
} from 'lucide-react';
import { useSync } from '../../context/SyncContext';
import type { AppTab } from '../../types/models';

interface AppShellProps {
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
  onOpenSettings: () => void;
  children: React.ReactNode;
}

const NAV_ITEMS: Array<{ id: AppTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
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
  const { account, syncStatus, hasUnsyncedChanges, syncNow } = useSync();

  const renderSyncPill = () => {
    if (!account) {
      return (
        <button
          type="button"
          onClick={onOpenSettings}
          className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
          title="Connect Google Drive Sync"
        >
          <CloudOff className="w-3.5 h-3.5" />
          <span>Local</span>
        </button>
      );
    }

    if (syncStatus === 'syncing' || syncStatus === 'pending') {
      return (
        <button
          type="button"
          onClick={
            syncStatus === 'pending' ? () => void syncNow(true) : onOpenSettings
          }
          className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium bg-blue-500/15 text-blue-400 hover:bg-blue-500/25 cursor-pointer"
          title={
            syncStatus === 'pending'
              ? 'Saving changes to Google Drive...'
              : 'Syncing — tap to view or cancel'
          }
        >
          <Loader2 className="w-3.5 h-3.5 animate-spin" />
          <span>{syncStatus === 'pending' ? 'Saving...' : 'Syncing'}</span>
        </button>
      );
    }

    if (syncStatus === 'error') {
      return (
        <button
          type="button"
          onClick={onOpenSettings}
          className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium bg-red-500/15 text-red-400 hover:bg-red-500/25 cursor-pointer"
          title="Sync failed — tap to inspect or retry"
        >
          <AlertCircle className="w-3.5 h-3.5" />
          <span>Sync Error</span>
        </button>
      );
    }

    if (syncStatus === 'synced' || syncStatus === 'idle') {
      return (
        <button
          type="button"
          onClick={() => void syncNow(true)}
          className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium bg-emerald-500/15 text-emerald-400 hover:bg-emerald-500/25 cursor-pointer"
          title={`Synced with ${account.email} — tap to refresh`}
        >
          <Cloud className="w-3.5 h-3.5" />
          <span>{syncStatus === 'idle' ? 'Sync' : 'Synced'}</span>
        </button>
      );
    }

    if (syncStatus === 'needs_reconnect') {
      return (
        <button
          type="button"
          onClick={() => void syncNow(true)}
          className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium bg-amber-500/15 text-amber-400 hover:bg-amber-500/25 cursor-pointer ${
            hasUnsyncedChanges ? 'ring-1 ring-amber-400/50' : ''
          }`}
          title="Tap to refresh Google session and sync shifts"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>{hasUnsyncedChanges ? 'Tap to Sync' : 'Reconnect'}</span>
        </button>
      );
    }

    return (
      <button
        type="button"
        onClick={() => void syncNow(true)}
        className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium bg-[var(--bg-elevated)] text-[var(--text-secondary)] cursor-pointer"
        title={`${account.email} (Offline)`}
      >
        <CloudOff className="w-3.5 h-3.5" />
        <span>Offline</span>
      </button>
    );
  };

  return (
    <div className="h-dvh w-full flex flex-col lg:flex-row bg-[var(--bg-canvas)] text-[var(--text-primary)] overflow-hidden">
      {/* Desktop Left Navigation Rail */}
      <aside className="hidden lg:flex lg:w-[72px] lg:flex-col lg:items-center lg:justify-between border-r border-[var(--border-subtle)] bg-[var(--bg-surface)] py-4 shrink-0">
        <div className="flex flex-col items-center gap-5 w-full">
          <button
            type="button"
            onClick={() => onSelectTab('calendar')}
            className="w-11 h-11 rounded-2xl overflow-hidden shadow-md hover:scale-105 transition cursor-pointer"
            title="ShiftFlow"
          >
            <img src="/icon.svg" alt="ShiftFlow" className="w-full h-full" />
          </button>

          <nav className="flex flex-col items-center gap-1.5 w-full px-1.5" aria-label="Primary">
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
                      ? 'bg-blue-500/15 text-blue-400'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <Icon className="w-5 h-5" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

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

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 min-h-0 flex flex-col">
        {/* Mobile Top Bar (hidden on Calendar when full header is inside page? Keep compact universal header on mobile for quick sync & settings) */}
        <header className="lg:hidden flex items-center justify-between px-4 py-2.5 border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)] safe-top shrink-0">
          <div className="flex items-center gap-2.5">
            <img src="/icon.svg" alt="ShiftFlow" className="w-7 h-7 rounded-lg" />
            <span className="font-bold text-base tracking-tight">ShiftFlow</span>
          </div>
          <div className="flex items-center gap-2">
            {renderSyncPill()}
            <button
              type="button"
              onClick={onOpenSettings}
              aria-label="Settings"
              className="w-9 h-9 rounded-full flex items-center justify-center bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <Settings className="w-4 h-4" />
            </button>
          </div>
        </header>

        <main className="flex-1 min-h-0 overflow-hidden flex flex-col">{children}</main>

        {/* Mobile Bottom Tab Bar (S23 Ultra thumb zone) */}
        <nav
          aria-label="Mobile Navigation"
          className="lg:hidden grid grid-cols-5 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)]/95 backdrop-blur-md safe-bottom shrink-0"
        >
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`py-2 flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition cursor-pointer ${
                  active ? 'text-blue-400' : 'text-[var(--text-secondary)]'
                }`}
              >
                <Icon className="w-5 h-5" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>
      </div>
    </div>
  );
}
