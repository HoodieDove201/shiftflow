import { AlertCircle, Clock, CloudOff, Loader2, RefreshCw, Settings } from 'lucide-react';
import { useSync } from '../../context/SyncContext';

interface HeaderSyncActionsProps {
  onOpenSettings: () => void;
}

export function HeaderSyncActions({ onOpenSettings }: HeaderSyncActionsProps) {
  const { account, syncStatus, syncCountdownSec, hasUnsyncedChanges, syncNow } = useSync();

  const renderCompactSync = () => {
    if (!account) {
      return (
        <button
          type="button"
          onClick={onOpenSettings}
          className="inline-flex items-center gap-1 rounded-full px-2 py-1 text-[10px] font-medium bg-[var(--bg-surface)] border border-[var(--border-strong)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
          title="Connect Google Drive Sync"
        >
          <CloudOff className="w-3 h-3" />
          <span>Local</span>
        </button>
      );
    }

    if (syncStatus === 'pending') {
      const secs = syncCountdownSec ?? 10;
      return (
        <button
          type="button"
          onClick={() => void syncNow(true)}
          className="inline-flex items-center gap-1 rounded-full px-2 py-1 text-[10px] font-semibold tabular-nums bg-blue-500/15 text-blue-400 hover:bg-blue-500/25 cursor-pointer"
          title={`Syncing in ${secs}s — tap to sync now`}
        >
          <Clock className="w-3 h-3" />
          <span>{secs}s</span>
        </button>
      );
    }

    if (syncStatus === 'syncing') {
      return (
        <button
          type="button"
          onClick={onOpenSettings}
          className="inline-flex items-center gap-1 rounded-full px-2 py-1 text-[10px] font-medium bg-blue-500/15 text-blue-400 hover:bg-blue-500/25 cursor-pointer"
          title="Syncing — tap to view or cancel"
        >
          <Loader2 className="w-3 h-3 animate-spin" />
          <span>Syncing</span>
        </button>
      );
    }

    if (syncStatus === 'error') {
      return (
        <button
          type="button"
          onClick={onOpenSettings}
          className="inline-flex items-center gap-1 rounded-full px-2 py-1 text-[10px] font-medium bg-red-500/15 text-red-400 hover:bg-red-500/25 cursor-pointer"
          title="Sync failed — tap to inspect or retry"
        >
          <AlertCircle className="w-3 h-3" />
          <span>Error</span>
        </button>
      );
    }

    if (syncStatus === 'needs_reconnect') {
      return (
        <button
          type="button"
          onClick={() => void syncNow(true)}
          className={`inline-flex items-center gap-1 rounded-full px-2 py-1 text-[10px] font-medium bg-amber-500/15 text-amber-400 hover:bg-amber-500/25 cursor-pointer ${
            hasUnsyncedChanges ? 'ring-1 ring-amber-400/50' : ''
          }`}
          title="Tap to refresh Google session and sync shifts"
        >
          <RefreshCw className="w-3 h-3" />
          <span>{hasUnsyncedChanges ? 'Tap to Sync' : 'Reconnect'}</span>
        </button>
      );
    }

    if (syncStatus === 'offline') {
      return (
        <button
          type="button"
          onClick={() => void syncNow(true)}
          className="inline-flex items-center gap-1 rounded-full px-2 py-1 text-[10px] font-medium bg-[var(--bg-surface)] border border-[var(--border-strong)] text-[var(--text-secondary)] cursor-pointer"
          title={`${account.email} (Offline)`}
        >
          <CloudOff className="w-3 h-3" />
          <span>Offline</span>
        </button>
      );
    }

    // synced / idle: ultra-compact glowing emerald dot pill
    return (
      <button
        type="button"
        onClick={() => void syncNow(true)}
        aria-label="Synced with Google Drive"
        title={`Synced with ${account.email} — tap to refresh`}
        className="w-7 h-7 rounded-full bg-emerald-500/15 hover:bg-emerald-500/25 flex items-center justify-center cursor-pointer transition"
      >
        <span className="w-2 h-2 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.65)]" />
      </button>
    );
  };

  return (
    <div className="lg:hidden flex items-center gap-1.5 shrink-0">
      {renderCompactSync()}
      <button
        type="button"
        onClick={onOpenSettings}
        aria-label="Settings"
        className="w-8 h-8 rounded-full flex items-center justify-center bg-[var(--bg-surface)] border border-[var(--border-strong)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer transition"
      >
        <Settings className="w-3.5 h-3.5" />
      </button>
    </div>
  );
}
