import React, { useEffect, useState } from 'react';
import {
  Check,
  Cloud,
  Download,
  LogOut,
  Moon,
  RefreshCw,
  Sun,
  Upload,
  X,
} from 'lucide-react';
import { applySnapshotToLocalDb, exportLocalSnapshot } from '../../db/database';
import { getLocalTodayStr } from '../../lib/dateUtils';
import { useSync } from '../../context/SyncContext';
import type { SyncSnapshot } from '../../types/models';

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
}

export function SettingsModal({ open, onClose }: SettingsModalProps) {
  const {
    account,
    clientId,
    hasEnvClientId,
    syncStatus,
    lastSyncAt,
    errorMessage,
    theme,
    setTheme,
    saveClientId,
    connectGoogle,
    syncNow,
    cancelSync,
    signOut,
  } = useSync();

  const [clientIdInput, setClientIdInput] = useState(clientId);
  const [savedClientNotice, setSavedClientNotice] = useState(false);
  const [backupMessage, setBackupMessage] = useState<string | null>(null);

  useEffect(() => {
    setClientIdInput(clientId);
  }, [clientId, open]);

  if (!open) return null;

  const handleSaveClientId = async () => {
    await saveClientId(clientIdInput);
    setSavedClientNotice(true);
    window.setTimeout(() => setSavedClientNotice(false), 2000);
  };

  const handleExportJson = async () => {
    const snapshot = await exportLocalSnapshot();
    const blob = new Blob([JSON.stringify(snapshot, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `shiftflow-backup-${getLocalTodayStr()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setBackupMessage('JSON backup downloaded.');
  };

  const handleImportJson = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as SyncSnapshot;
      if (!parsed || parsed.schemaVersion !== 1 || !Array.isArray(parsed.jobs)) {
        throw new Error('Invalid ShiftFlow backup file.');
      }
      await applySnapshotToLocalDb(parsed, { notify: true });
      setBackupMessage('Backup restored into local database.');
    } catch (err) {
      setBackupMessage(err instanceof Error ? err.message : 'Failed to import backup.');
    } finally {
      event.target.value = '';
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-sm p-0 sm:p-4">
      <div className="w-full sm:max-w-lg max-h-[90dvh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-5 sm:p-6 space-y-5 safe-bottom">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold">Settings &amp; Sync</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="w-9 h-9 rounded-full bg-[var(--bg-elevated)] flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Theme Switch */}
        <section className="rounded-2xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] p-4 space-y-3">
          <div className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
            Appearance
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setTheme('dark')}
              className={`h-11 rounded-xl border text-sm font-medium flex items-center justify-center gap-2 transition cursor-pointer ${
                theme === 'dark'
                  ? 'border-blue-500 bg-blue-500/15 text-blue-400'
                  : 'border-[var(--border-subtle)] text-[var(--text-secondary)]'
              }`}
            >
              <Moon className="w-4 h-4" />
              <span>OLED Dark</span>
            </button>
            <button
              type="button"
              onClick={() => setTheme('light')}
              className={`h-11 rounded-xl border text-sm font-medium flex items-center justify-center gap-2 transition cursor-pointer ${
                theme === 'light'
                  ? 'border-blue-500 bg-blue-500/15 text-blue-500'
                  : 'border-[var(--border-subtle)] text-[var(--text-secondary)]'
              }`}
            >
              <Sun className="w-4 h-4" />
              <span>Light Mode</span>
            </button>
          </div>
        </section>

        {/* Google Drive Sync */}
        <section className="rounded-2xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
              Google Drive Sync
            </div>
            <span className="text-xs text-[var(--text-secondary)] capitalize">{syncStatus.replace('_', ' ')}</span>
          </div>

          {account ? (
            <div className="space-y-3">
              <div className="flex items-center gap-3">
                {account.picture ? (
                  <img
                    src={account.picture}
                    alt={account.name}
                    className="w-10 h-10 rounded-full border border-[var(--border-subtle)]"
                  />
                ) : (
                  <div className="w-10 h-10 rounded-full bg-blue-500/20 text-blue-400 flex items-center justify-center font-bold">
                    {account.name.slice(0, 1).toUpperCase()}
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <div className="font-semibold text-sm truncate">{account.name}</div>
                  <div className="text-xs text-[var(--text-secondary)] truncate">{account.email}</div>
                  {lastSyncAt && (
                    <div className="text-[11px] text-[var(--text-muted)] mt-0.5">
                      Last synced: {new Date(lastSyncAt).toLocaleString()}
                    </div>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={syncStatus === 'syncing'}
                  onClick={() => void syncNow(true)}
                  className="flex-1 min-w-[130px] h-10 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-70 text-white text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer disabled:cursor-not-allowed"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${syncStatus === 'syncing' ? 'animate-spin' : ''}`} />
                  <span>
                    {syncStatus === 'syncing'
                      ? 'Syncing...'
                      : syncStatus === 'needs_reconnect'
                      ? 'Reconnect & Sync'
                      : 'Sync Now'}
                  </span>
                </button>
                {syncStatus === 'syncing' && (
                  <button
                    type="button"
                    onClick={cancelSync}
                    className="h-10 px-3.5 rounded-xl border border-amber-500/40 bg-amber-500/15 text-xs font-medium text-amber-400 hover:bg-amber-500/25 cursor-pointer"
                  >
                    Cancel / Reset
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void signOut()}
                  className="h-10 px-3.5 rounded-xl border border-[var(--border-strong)] text-xs font-medium text-[var(--text-secondary)] hover:text-red-400 flex items-center gap-1.5 cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Sign Out</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <p className="text-xs text-[var(--text-secondary)]">
                Currently storing data locally on this device only. Connect your Google account to
                sync shifts across your S23 Ultra and PC.
              </p>
              <button
                type="button"
                onClick={() => void connectGoogle(hasEnvClientId ? undefined : clientIdInput)}
                className="w-full h-10 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer"
              >
                <Cloud className="w-4 h-4" />
                <span>Connect Google Account</span>
              </button>
            </div>
          )}

          {errorMessage && (
            <div className="rounded-xl bg-red-500/15 border border-red-500/30 px-3 py-2 text-xs text-[var(--error-text)]">
              {errorMessage}
            </div>
          )}

          {!hasEnvClientId && (
            <div className="pt-2 border-t border-[var(--border-subtle)] space-y-2">
              <label className="block text-[11px] text-[var(--text-secondary)]">
                Google OAuth Web Client ID
                <div className="mt-1 flex gap-2">
                  <input
                    type="text"
                    value={clientIdInput}
                    onChange={(e) => setClientIdInput(e.target.value)}
                    placeholder="1234567890-abc...apps.googleusercontent.com"
                    className="flex-1 min-w-0 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-strong)] px-3 py-1.5 text-xs text-[var(--text-primary)] focus:outline-none focus:border-blue-500"
                  />
                  <button
                    type="button"
                    onClick={() => void handleSaveClientId()}
                    className="px-3 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-strong)] text-xs font-medium hover:bg-[var(--bg-hover)] cursor-pointer flex items-center gap-1"
                  >
                    {savedClientNotice ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : 'Save'}
                  </button>
                </div>
              </label>
            </div>
          )}
        </section>

        {/* Manual Local Backup */}
        <section className="rounded-2xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] p-4 space-y-3">
          <div className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
            Local Backup (JSON)
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => void handleExportJson()}
              className="h-10 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] text-xs font-medium flex items-center justify-center gap-2 hover:bg-[var(--bg-hover)] cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export JSON</span>
            </button>
            <label className="h-10 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] text-xs font-medium flex items-center justify-center gap-2 hover:bg-[var(--bg-hover)] cursor-pointer">
              <Upload className="w-3.5 h-3.5" />
              <span>Import JSON</span>
              <input
                type="file"
                accept="application/json"
                onChange={(e) => void handleImportJson(e)}
                className="hidden"
              />
            </label>
          </div>
          {backupMessage && (
            <p className="text-xs text-[var(--paid-leave)]">{backupMessage}</p>
          )}
        </section>
      </div>
    </div>
  );
}
