import { useEffect, useRef, useState } from 'react';
import {
  CalendarDays,
  Check,
  Cloud,
  LogOut,
  Moon,
  RefreshCw,
  Sun,
  X,
} from 'lucide-react';
import { useSync } from '../../context/SyncContext';
import { isNativeAndroid } from '../../lib/native/platform';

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
    syncCountdownSec,
    lastSyncAt,
    errorMessage,
    calendarSyncEnabled,
    setCalendarSyncEnabled,
    calendarSyncStatus,
    calendarSyncProgress,
    calendarLastSyncAt,
    calendarErrorMessage,
    syncCalendarNow,
    cancelCalendarSync,
    theme,
    setTheme,
    colorWeekends,
    setColorWeekends,
    saveClientId,
    connectGoogle,
    syncNow,
    cancelSync,
    signOut,
  } = useSync();

  const [clientIdInput, setClientIdInput] = useState(clientId);
  const [savedClientNotice, setSavedClientNotice] = useState(false);
  const savedNoticeTimerRef = useRef<number | null>(null);
  const hideClientIdSetup = hasEnvClientId || isNativeAndroid();

  useEffect(() => {
    setClientIdInput(clientId);
  }, [clientId, open]);

  useEffect(() => {
    return () => {
      if (savedNoticeTimerRef.current !== null) {
        window.clearTimeout(savedNoticeTimerRef.current);
      }
    };
  }, []);

  if (!open) return null;

  const handleSaveClientId = async () => {
    await saveClientId(clientIdInput);
    setSavedClientNotice(true);
    if (savedNoticeTimerRef.current !== null) {
      window.clearTimeout(savedNoticeTimerRef.current);
    }
    savedNoticeTimerRef.current = window.setTimeout(() => {
      setSavedClientNotice(false);
      savedNoticeTimerRef.current = null;
    }, 2000);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-sm p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-lg max-h-[90dvh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-5 sm:p-6 space-y-5 safe-bottom"
      >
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

          <div className="pt-2 border-t border-[var(--border-subtle)] flex items-center justify-between gap-3">
            <div>
              <div className="text-xs font-semibold">Highlight Sat &amp; Sun in Red</div>
              <div className="text-[11px] text-[var(--text-secondary)]">
                Color Saturday and Sunday dates in red on the calendar
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={colorWeekends}
              aria-label="Highlight Sat and Sun in Red"
              onClick={() => setColorWeekends(!colorWeekends)}
              className={`relative w-11 h-6 rounded-full transition cursor-pointer shrink-0 ${
                colorWeekends ? 'bg-rose-500' : 'bg-zinc-600'
              }`}
            >
              <span
                className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${
                  colorWeekends ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>
        </section>

        {/* Google Drive Sync */}
        <section className="rounded-2xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
              Google Drive Sync
            </div>
            <span className="text-xs text-[var(--text-secondary)] capitalize">
              {syncStatus === 'pending' && syncCountdownSec !== null
                ? `Syncing in ${syncCountdownSec}s`
                : syncStatus.replace('_', ' ')}
            </span>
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
                onClick={() => void connectGoogle(hideClientIdSetup ? undefined : clientIdInput)}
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

          {!hideClientIdSetup && (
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

        {/* Google Calendar Sync */}
        {account && (
          <section className="rounded-2xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                <CalendarDays className="w-3.5 h-3.5" />
                <span>Google Calendar</span>
              </div>
              <span className="text-xs text-[var(--text-secondary)] capitalize">
                {calendarSyncStatus === 'disabled'
                  ? 'Off'
                  : calendarSyncStatus === 'needs_permission'
                  ? 'Permission needed'
                  : calendarSyncStatus.replace('_', ' ')}
              </span>
            </div>

            <div className="flex items-center justify-between gap-3">
              <div>
                <div className="text-xs font-semibold">Link to Google Calendar</div>
                <div className="text-[11px] text-[var(--text-secondary)]">
                  Mirror shifts &amp; 有給 to a dedicated &quot;ShiftFlow&quot; calendar
                </div>
                {calendarLastSyncAt && calendarSyncEnabled && (
                  <div className="text-[11px] text-[var(--text-muted)] mt-0.5">
                    Last synced: {new Date(calendarLastSyncAt).toLocaleString()}
                  </div>
                )}
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={calendarSyncEnabled}
                aria-label="Link to Google Calendar"
                onClick={() => setCalendarSyncEnabled(!calendarSyncEnabled)}
                className={`relative w-11 h-6 rounded-full transition cursor-pointer shrink-0 ${
                  calendarSyncEnabled ? 'bg-blue-500' : 'bg-zinc-600'
                }`}
              >
                <span
                  className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${
                    calendarSyncEnabled ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>

            {calendarErrorMessage && (
              <div className="rounded-xl bg-amber-500/15 border border-amber-500/30 px-3 py-2 text-xs text-[var(--warning-text)]">
                {calendarErrorMessage}
              </div>
            )}

            {calendarSyncEnabled && (
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={calendarSyncStatus === 'syncing'}
                  onClick={() => void syncCalendarNow()}
                  className={`flex-1 min-w-[140px] h-10 rounded-xl text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-70 disabled:cursor-not-allowed ${
                    calendarSyncStatus === 'needs_permission'
                      ? 'bg-amber-500 hover:bg-amber-400 text-zinc-950'
                      : 'bg-[var(--bg-surface)] border border-[var(--border-strong)] hover:bg-[var(--bg-hover)] text-[var(--text-primary)]'
                  }`}
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${
                      calendarSyncStatus === 'syncing' ? 'animate-spin' : ''
                    }`}
                  />
                  <span>
                    {calendarSyncStatus === 'syncing'
                      ? calendarSyncProgress && calendarSyncProgress.total > 0
                        ? `Syncing Calendar (${calendarSyncProgress.done}/${calendarSyncProgress.total})...`
                        : 'Syncing Calendar...'
                      : calendarSyncStatus === 'needs_permission'
                      ? 'Grant Calendar Access'
                      : 'Sync Calendar Now'}
                  </span>
                </button>
                {calendarSyncStatus === 'syncing' && (
                  <button
                    type="button"
                    onClick={cancelCalendarSync}
                    className="h-10 px-3.5 rounded-xl border border-amber-500/40 bg-amber-500/15 text-xs font-medium text-amber-400 hover:bg-amber-500/25 cursor-pointer"
                  >
                    Cancel / Reset
                  </button>
                )}
              </div>
            )}
          </section>
        )}
      </div>
    </div>
  );
}
