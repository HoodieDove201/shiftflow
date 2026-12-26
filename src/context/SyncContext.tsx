import {
  type ReactNode,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import {
  clearAllSyncedTables,
  exportLocalSnapshot,
  getSetting,
  onLocalDataMutated,
  setSetting,
} from '../db/database';
import {
  clearAccessToken,
  ensureFreshAccessToken,
  fetchGoogleProfile,
  getActiveAccessToken,
  getEnvGoogleClientId,
  requestGoogleAccessToken,
} from '../lib/gdrive/auth';
import { syncShiftsToGoogleCalendar } from '../lib/gdrive/calendarSync';
import { syncWithGoogleDrive } from '../lib/gdrive/sync';
import { isNativeAndroid, syncNativeStatusBar } from '../lib/native/platform';
import type { GoogleAccountProfile, ThemeMode } from '../types/models';

const SYNC_DEBOUNCE_MS = 10_000;

export type SyncStatus =
  | 'local'
  | 'idle'
  | 'pending'
  | 'syncing'
  | 'synced'
  | 'needs_reconnect'
  | 'offline'
  | 'error';

export type CalendarSyncStatus =
  | 'disabled'
  | 'idle'
  | 'syncing'
  | 'synced'
  | 'needs_permission'
  | 'error';

interface SyncContextValue {
  ready: boolean;
  onboardingDone: boolean;
  account: GoogleAccountProfile | null;
  clientId: string;
  hasEnvClientId: boolean;
  syncStatus: SyncStatus;
  syncCountdownSec: number | null;
  hasUnsyncedChanges: boolean;
  lastSyncAt: string | null;
  errorMessage: string | null;
  calendarSyncEnabled: boolean;
  setCalendarSyncEnabled: (enabled: boolean) => void;
  calendarSyncStatus: CalendarSyncStatus;
  calendarLastSyncAt: string | null;
  calendarErrorMessage: string | null;
  syncCalendarNow: () => Promise<void>;
  theme: ThemeMode;
  setTheme: (theme: ThemeMode) => void;
  colorWeekends: boolean;
  setColorWeekends: (enabled: boolean) => void;
  saveClientId: (clientId: string) => Promise<void>;
  connectGoogle: (overrideClientId?: string) => Promise<boolean>;
  continueOffline: () => Promise<void>;
  syncNow: (interactiveIfNeeded?: boolean) => Promise<void>;
  cancelSync: () => void;
  signOut: () => Promise<void>;
}

const SyncContext = createContext<SyncContextValue | null>(null);

export function SyncProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [onboardingDone, setOnboardingDone] = useState(false);
  const [account, setAccount] = useState<GoogleAccountProfile | null>(null);
  const [storedClientId, setStoredClientId] = useState('');
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('local');
  const [syncCountdownSec, setSyncCountdownSec] = useState<number | null>(null);
  const [hasUnsyncedChanges, setHasUnsyncedChanges] = useState(false);
  const [lastSyncAt, setLastSyncAt] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [calendarSyncEnabled, setCalendarSyncEnabledState] = useState(true);
  const [calendarSyncStatus, setCalendarSyncStatus] = useState<CalendarSyncStatus>('idle');
  const [calendarLastSyncAt, setCalendarLastSyncAt] = useState<string | null>(null);
  const [calendarErrorMessage, setCalendarErrorMessage] = useState<string | null>(null);
  const [theme, setThemeState] = useState<ThemeMode>('dark');
  const [colorWeekends, setColorWeekendsState] = useState(true);

  const envClientId = getEnvGoogleClientId();
  const effectiveClientId = envClientId || storedClientId;

  const isSyncingRef = useRef(false);
  const isCalendarSyncingRef = useRef(false);
  const calendarSyncEnabledRef = useRef(true);
  const pendingResyncRef = useRef(false);
  const hasUnsyncedChangesRef = useRef(false);
  const mutationSeqRef = useRef(0);
  const syncRunIdRef = useRef(0);
  const debounceRef = useRef<number | null>(null);
  const countdownIntervalRef = useRef<number | null>(null);
  const followUpTimerRef = useRef<number | null>(null);
  const lastSyncAtRef = useRef<string | null>(null);

  useEffect(() => {
    return () => {
      if (followUpTimerRef.current !== null) {
        window.clearTimeout(followUpTimerRef.current);
        followUpTimerRef.current = null;
      }
    };
  }, []);

  const clearPendingTimers = useCallback(() => {
    if (debounceRef.current !== null) {
      window.clearTimeout(debounceRef.current);
      debounceRef.current = null;
    }
    if (countdownIntervalRef.current !== null) {
      window.clearInterval(countdownIntervalRef.current);
      countdownIntervalRef.current = null;
    }
    setSyncCountdownSec(null);
  }, []);

  const runCalendarSyncWithToken = useCallback(async (token: string) => {
    if (!calendarSyncEnabledRef.current || isCalendarSyncingRef.current) return;
    isCalendarSyncingRef.current = true;
    setCalendarSyncStatus('syncing');
    setCalendarErrorMessage(null);
    try {
      const [snapshot, savedCalId, savedHashes] = await Promise.all([
        exportLocalSnapshot(),
        getSetting<string | null>('googleCalendarId', null),
        getSetting<Record<string, string>>('calendarSyncedHashes', {}),
      ]);

      const result = await syncShiftsToGoogleCalendar(token, {
        calendarId: savedCalId || snapshot.googleCalendarId || null,
        jobs: snapshot.jobs,
        entries: snapshot.shiftEntries,
        syncedHashes: savedHashes ?? {},
      });

      await Promise.all([
        setSetting('googleCalendarId', result.calendarId),
        setSetting('calendarSyncedHashes', result.syncedHashes),
        setSetting('calendarLastSyncAt', result.syncedAt),
      ]);

      if (result.createdCalendar) {
        // Propagate the newly created ShiftFlow calendar ID to Drive immediately
        // so the other device reuses the exact same secondary calendar.
        try {
          await syncWithGoogleDrive(token);
        } catch {
          // Will be propagated on the next Drive sync
        }
      }

      setCalendarLastSyncAt(result.syncedAt);
      setCalendarSyncStatus('synced');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Google Calendar sync failed.';
      if (msg === 'CALENDAR_SCOPE_MISSING') {
        setCalendarSyncStatus('needs_permission');
        setCalendarErrorMessage('Tap "Grant Calendar Access" to approve Google Calendar sync.');
      } else if (msg === 'CALENDAR_API_DISABLED') {
        setCalendarSyncStatus('error');
        setCalendarErrorMessage(
          'Enable Google Calendar API in Google Cloud Console, then tap Sync Calendar.'
        );
      } else if (msg === 'AUTH_EXPIRED') {
        setCalendarSyncStatus('needs_permission');
        setCalendarErrorMessage('Google session expired. Tap "Grant Calendar Access" to reconnect.');
      } else if (!navigator.onLine) {
        setCalendarSyncStatus('idle');
      } else {
        setCalendarSyncStatus('error');
        setCalendarErrorMessage(msg);
      }
    } finally {
      isCalendarSyncingRef.current = false;
    }
  }, []);

  const runSyncWithToken = useCallback(
    async (token: string) => {
      clearPendingTimers();

      if (isSyncingRef.current) {
        pendingResyncRef.current = true;
        return;
      }

      const runId = ++syncRunIdRef.current;
      const seqAtStart = mutationSeqRef.current;
      isSyncingRef.current = true;
      pendingResyncRef.current = false;
      setSyncStatus('syncing');
      setErrorMessage(null);
      let watchdogId: number | null = null;
      let shouldFollowUp = false;
      let activeTokenForCalendar = token;

      try {
        const watchdog = new Promise<never>((_resolve, reject) => {
          watchdogId = window.setTimeout(() => {
            reject(new Error('Sync timed out. Tap Retry to sync again.'));
          }, 30_000);
        });
        let res;
        try {
          res = await Promise.race([syncWithGoogleDrive(token), watchdog]);
        } catch (innerErr) {
          const innerMsg = innerErr instanceof Error ? innerErr.message : '';
          if (innerMsg === 'AUTH_EXPIRED' && isNativeAndroid()) {
            clearAccessToken();
            const refreshedToken = await ensureFreshAccessToken({ interactive: false });
            if (refreshedToken) {
              activeTokenForCalendar = refreshedToken;
              res = await Promise.race([syncWithGoogleDrive(refreshedToken), watchdog]);
            } else {
              throw innerErr;
            }
          } else {
            throw innerErr;
          }
        }
        if (syncRunIdRef.current !== runId) return;

        setLastSyncAt(res.syncedAt);
        lastSyncAtRef.current = res.syncedAt;
        await setSetting('lastSyncAt', res.syncedAt);
        if (syncRunIdRef.current !== runId) return;

        const mutatedDuringSync =
          mutationSeqRef.current !== seqAtStart || pendingResyncRef.current;

        if (mutatedDuringSync) {
          shouldFollowUp = true;
          setSyncStatus('pending');
        } else {
          hasUnsyncedChangesRef.current = false;
          setHasUnsyncedChanges(false);
          void setSetting('hasUnsyncedChanges', false);
          setSyncStatus('synced');
        }

        // Mirror latest merged shifts to Google Calendar without blocking Drive status
        if (calendarSyncEnabledRef.current) {
          void runCalendarSyncWithToken(activeTokenForCalendar);
        }
      } catch (err) {
        if (syncRunIdRef.current !== runId) return;
        const msg = err instanceof Error ? err.message : 'Sync failed';
        if (msg === 'AUTH_EXPIRED') {
          clearAccessToken();
          setSyncStatus('needs_reconnect');
        } else if (!navigator.onLine) {
          setSyncStatus('offline');
        } else {
          setSyncStatus('error');
          setErrorMessage(msg);
        }
      } finally {
        if (watchdogId !== null) window.clearTimeout(watchdogId);
        if (syncRunIdRef.current === runId) {
          isSyncingRef.current = false;
          if (shouldFollowUp || pendingResyncRef.current) {
            pendingResyncRef.current = false;
            const nextToken = getActiveAccessToken();
            if (nextToken && navigator.onLine) {
              if (followUpTimerRef.current !== null) {
                window.clearTimeout(followUpTimerRef.current);
              }
              followUpTimerRef.current = window.setTimeout(() => {
                followUpTimerRef.current = null;
                const freshToken = getActiveAccessToken();
                if (freshToken && navigator.onLine) {
                  void runSyncWithToken(freshToken);
                } else if (!freshToken) {
                  setSyncStatus('needs_reconnect');
                }
              }, 150);
            } else if (!nextToken) {
              setSyncStatus('needs_reconnect');
            }
          }
        }
      }
    },
    [clearPendingTimers, runCalendarSyncWithToken]
  );

  useEffect(() => {
    let active = true;
    let startupSyncTimer: number | null = null;
    (async () => {
      const [
        savedAccount,
        savedDismissed,
        savedClient,
        savedLastSync,
        savedTheme,
        savedUnsynced,
        savedColorWeekends,
        savedCalSyncEnabled,
        savedCalLastSync,
      ] = await Promise.all([
        getSetting<GoogleAccountProfile | null>('googleAccount', null),
        getSetting<boolean>('onboardingDismissed', false),
        getSetting<string>('googleClientId', ''),
        getSetting<string | null>('lastSyncAt', null),
        getSetting<ThemeMode>('theme', 'dark'),
        getSetting<boolean>('hasUnsyncedChanges', false),
        getSetting<boolean>('colorWeekends', true),
        getSetting<boolean>('calendarSyncEnabled', true),
        getSetting<string | null>('calendarLastSyncAt', null),
      ]);

      if (!active) return;
      setAccount(savedAccount);
      setOnboardingDone(Boolean(savedAccount) || savedDismissed);
      setStoredClientId(savedClient);
      setLastSyncAt(savedLastSync);
      lastSyncAtRef.current = savedLastSync;
      hasUnsyncedChangesRef.current = savedUnsynced;
      setHasUnsyncedChanges(savedUnsynced);
      setColorWeekendsState(savedColorWeekends);
      calendarSyncEnabledRef.current = savedCalSyncEnabled;
      setCalendarSyncEnabledState(savedCalSyncEnabled);
      setCalendarLastSyncAt(savedCalLastSync);
      setCalendarSyncStatus(savedCalSyncEnabled ? (savedCalLastSync ? 'synced' : 'idle') : 'disabled');
      setThemeState(savedTheme);
      document.documentElement.setAttribute('data-theme', savedTheme);
      void syncNativeStatusBar(savedTheme);
      if (savedAccount) {
        if (!navigator.onLine) {
          setSyncStatus('offline');
        } else {
          const existingToken = await ensureFreshAccessToken({
            interactive: false,
            loginHint: savedAccount.email,
          });
          if (!active) return;
          if (existingToken) {
            setSyncStatus(savedUnsynced ? 'pending' : 'idle');
            setReady(true);
            startupSyncTimer = window.setTimeout(() => {
              if (active) void runSyncWithToken(existingToken);
            }, 250);
            return;
          }
          setSyncStatus('needs_reconnect');
        }
      } else {
        setSyncStatus('local');
      }
      setReady(true);
    })();
    return () => {
      active = false;
      if (startupSyncTimer !== null) window.clearTimeout(startupSyncTimer);
    };
  }, [runSyncWithToken]);

  const setTheme = useCallback((next: ThemeMode) => {
    setThemeState(next);
    document.documentElement.setAttribute('data-theme', next);
    void syncNativeStatusBar(next);
    void setSetting('theme', next);
  }, []);

  const setColorWeekends = useCallback((enabled: boolean) => {
    setColorWeekendsState(enabled);
    void setSetting('colorWeekends', enabled);
  }, []);

  const setCalendarSyncEnabled = useCallback(
    (enabled: boolean) => {
      calendarSyncEnabledRef.current = enabled;
      setCalendarSyncEnabledState(enabled);
      setCalendarErrorMessage(null);
      void setSetting('calendarSyncEnabled', enabled);
      if (!enabled) {
        setCalendarSyncStatus('disabled');
        return;
      }
      setCalendarSyncStatus('idle');
      if (account && navigator.onLine) {
        void ensureFreshAccessToken({
          interactive: false,
          loginHint: account.email,
        }).then((token) => {
          if (token) {
            void runCalendarSyncWithToken(token);
          }
        });
      }
    },
    [account, runCalendarSyncWithToken]
  );

  const saveClientId = useCallback(async (id: string) => {
    const clean = id.trim();
    setStoredClientId(clean);
    await setSetting('googleClientId', clean);
  }, []);

  const connectGoogle = useCallback(
    async (overrideClientId?: string): Promise<boolean> => {
      const idToUse = (overrideClientId ?? effectiveClientId).trim();
      if (overrideClientId !== undefined) {
        await saveClientId(idToUse);
      }
      setErrorMessage(null);
      setCalendarErrorMessage(null);
      setSyncStatus('syncing');
      try {
        const token = await requestGoogleAccessToken(idToUse, {
          prompt: 'select_account',
          loginHint: account?.email,
        });
        const profile = await fetchGoogleProfile(token);
        const lastSyncedEmail = await getSetting<string | null>('lastSyncedEmail', null);
        if (
          lastSyncedEmail &&
          lastSyncedEmail.toLowerCase() !== profile.email.toLowerCase()
        ) {
          await clearAllSyncedTables();
          hasUnsyncedChangesRef.current = false;
          setHasUnsyncedChanges(false);
          await Promise.all([
            setSetting('hasUnsyncedChanges', false),
            setSetting('googleCalendarId', null),
            setSetting('calendarSyncedHashes', {}),
            setSetting('calendarLastSyncAt', null),
          ]);
          setCalendarLastSyncAt(null);
        }
        setAccount(profile);
        setOnboardingDone(true);
        await Promise.all([
          setSetting('googleAccount', profile),
          setSetting('lastSyncedEmail', profile.email),
          setSetting('onboardingDismissed', true),
        ]);
        await runSyncWithToken(token);
        return true;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to connect Google account.';
        setErrorMessage(msg);
        setSyncStatus(account ? 'needs_reconnect' : 'local');
        return false;
      }
    },
    [account, effectiveClientId, runSyncWithToken, saveClientId]
  );

  const syncCalendarNow = useCallback(async () => {
    if (!account) {
      await connectGoogle();
      return;
    }
    if (!calendarSyncEnabledRef.current) {
      calendarSyncEnabledRef.current = true;
      setCalendarSyncEnabledState(true);
      void setSetting('calendarSyncEnabled', true);
    }
    if (calendarSyncStatus === 'needs_permission') {
      await connectGoogle();
      return;
    }
    if (!navigator.onLine) {
      setCalendarErrorMessage('You are offline. Connect to sync Google Calendar.');
      return;
    }
    try {
      const token = await ensureFreshAccessToken({
        interactive: true,
        clientId: effectiveClientId,
        loginHint: account.email,
      });
      if (token) {
        await runCalendarSyncWithToken(token);
      }
    } catch (err) {
      setCalendarSyncStatus('error');
      setCalendarErrorMessage(
        err instanceof Error ? err.message : 'Could not authorize Google Calendar.'
      );
    }
  }, [account, calendarSyncStatus, connectGoogle, effectiveClientId, runCalendarSyncWithToken]);

  const continueOffline = useCallback(async () => {
    await setSetting('onboardingDismissed', true);
    setOnboardingDone(true);
    setSyncStatus(account ? 'offline' : 'local');
  }, [account]);

  const syncNow = useCallback(
    async (interactiveIfNeeded = true) => {
      if (!account) {
        if (interactiveIfNeeded) {
          await connectGoogle();
        }
        return;
      }
      if (!navigator.onLine) {
        setSyncStatus('offline');
        return;
      }
      const token = await ensureFreshAccessToken({
        interactive: false,
        loginHint: account.email,
      });
      if (token) {
        await runSyncWithToken(token);
        return;
      }
      if (interactiveIfNeeded && (isNativeAndroid() || effectiveClientId)) {
        await connectGoogle();
      } else {
        setSyncStatus('needs_reconnect');
      }
    },
    [account, connectGoogle, effectiveClientId, runSyncWithToken]
  );

  const cancelSync = useCallback(() => {
    syncRunIdRef.current += 1;
    isSyncingRef.current = false;
    pendingResyncRef.current = false;
    clearPendingTimers();
    if (followUpTimerRef.current !== null) {
      window.clearTimeout(followUpTimerRef.current);
      followUpTimerRef.current = null;
    }
    setErrorMessage(null);
    setSyncStatus(account ? (getActiveAccessToken() ? 'idle' : 'needs_reconnect') : 'local');
  }, [account, clearPendingTimers]);

  const signOut = useCallback(async () => {
    syncRunIdRef.current += 1;
    isSyncingRef.current = false;
    pendingResyncRef.current = false;
    hasUnsyncedChangesRef.current = false;
    setHasUnsyncedChanges(false);
    clearPendingTimers();
    if (followUpTimerRef.current !== null) {
      window.clearTimeout(followUpTimerRef.current);
      followUpTimerRef.current = null;
    }
    clearAccessToken();
    setAccount(null);
    setOnboardingDone(false);
    setLastSyncAt(null);
    lastSyncAtRef.current = null;
    setErrorMessage(null);
    setCalendarLastSyncAt(null);
    setCalendarErrorMessage(null);
    setCalendarSyncStatus(calendarSyncEnabledRef.current ? 'idle' : 'disabled');
    setSyncStatus('local');
    await Promise.all([
      setSetting('googleAccount', null),
      setSetting('onboardingDismissed', false),
      setSetting('lastSyncAt', null),
      setSetting('hasUnsyncedChanges', false),
      setSetting('googleCalendarId', null),
      setSetting('calendarSyncedHashes', {}),
      setSetting('calendarLastSyncAt', null),
    ]);
  }, [clearPendingTimers]);

  // Auto-sync with 10-second countdown timer whenever local Dexie data mutates
  useEffect(() => {
    const unsubscribe = onLocalDataMutated(() => {
      mutationSeqRef.current += 1;
      if (!account) return;

      hasUnsyncedChangesRef.current = true;
      setHasUnsyncedChanges(true);
      void setSetting('hasUnsyncedChanges', true);

      if (!navigator.onLine) {
        clearPendingTimers();
        setSyncStatus('offline');
        return;
      }

      const token = getActiveAccessToken();
      if (!token && !isNativeAndroid()) {
        clearPendingTimers();
        setSyncStatus('needs_reconnect');
        return;
      }

      if (isSyncingRef.current) {
        pendingResyncRef.current = true;
        return;
      }

      clearPendingTimers();
      setSyncStatus('pending');
      setSyncCountdownSec(SYNC_DEBOUNCE_MS / 1000);

      countdownIntervalRef.current = window.setInterval(() => {
        setSyncCountdownSec((prev) => {
          if (prev === null || prev <= 1) return 1;
          return prev - 1;
        });
      }, 1000);

      debounceRef.current = window.setTimeout(() => {
        clearPendingTimers();
        if (!navigator.onLine) {
          setSyncStatus('offline');
          return;
        }
        void (async () => {
          const activeToken = await ensureFreshAccessToken({
            interactive: false,
            loginHint: account.email,
          });
          if (activeToken) {
            void runSyncWithToken(activeToken);
          } else {
            setSyncStatus('needs_reconnect');
          }
        })();
      }, SYNC_DEBOUNCE_MS);
    });
    return () => {
      unsubscribe();
      clearPendingTimers();
    };
  }, [account, clearPendingTimers, runSyncWithToken]);

  // Online/offline, window focus, visibility flush/pull, and periodic visible auto-pull
  useEffect(() => {
    const flushPendingBeforeHide = () => {
      if (!account || !navigator.onLine) return;
      if (!hasUnsyncedChangesRef.current && debounceRef.current === null) return;
      clearPendingTimers();
      const token = getActiveAccessToken();
      if (token) {
        void runSyncWithToken(token);
      }
    };

    const maybeAutoPull = (minElapsedMs: number) => {
      if (document.visibilityState !== 'visible' || !account || !navigator.onLine) return;
      if (isSyncingRef.current) return;
      // Do not interrupt an active 10-second shift edit countdown
      if (debounceRef.current !== null) return;
      const lastMs = lastSyncAtRef.current ? Date.parse(lastSyncAtRef.current) || 0 : 0;
      if (!hasUnsyncedChangesRef.current && Date.now() - lastMs <= minElapsedMs) {
        if (!getActiveAccessToken() && !isNativeAndroid()) {
          setSyncStatus('needs_reconnect');
        }
        return;
      }
      void (async () => {
        const token = await ensureFreshAccessToken({
          interactive: false,
          loginHint: account.email,
        });
        if (!token) {
          setSyncStatus('needs_reconnect');
          return;
        }
        void runSyncWithToken(token);
      })();
    };

    const onOnline = () => {
      if (!account) return;
      void (async () => {
        const token = await ensureFreshAccessToken({
          interactive: false,
          loginHint: account.email,
        });
        if (token) {
          void runSyncWithToken(token);
        } else {
          setSyncStatus('needs_reconnect');
        }
      })();
    };

    const onOffline = () => {
      if (account) {
        clearPendingTimers();
        setSyncStatus('offline');
      }
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        flushPendingBeforeHide();
      } else if (document.visibilityState === 'visible') {
        maybeAutoPull(3_000);
      }
    };

    const onWindowFocus = () => {
      maybeAutoPull(3_000);
    };

    const pollIntervalId = account
      ? window.setInterval(() => {
          maybeAutoPull(20_000);
        }, 25_000)
      : null;

    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    window.addEventListener('focus', onWindowFocus);
    window.addEventListener('pagehide', flushPendingBeforeHide);
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      if (pollIntervalId !== null) window.clearInterval(pollIntervalId);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('focus', onWindowFocus);
      window.removeEventListener('pagehide', flushPendingBeforeHide);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [account, clearPendingTimers, runSyncWithToken]);

  return (
    <SyncContext.Provider
      value={{
        ready,
        onboardingDone,
        account,
        clientId: effectiveClientId,
        hasEnvClientId: Boolean(envClientId),
        syncStatus,
        syncCountdownSec,
        hasUnsyncedChanges,
        lastSyncAt,
        errorMessage,
        calendarSyncEnabled,
        setCalendarSyncEnabled,
        calendarSyncStatus,
        calendarLastSyncAt,
        calendarErrorMessage,
        syncCalendarNow,
        theme,
        setTheme,
        colorWeekends,
        setColorWeekends,
        saveClientId,
        connectGoogle,
        continueOffline,
        syncNow,
        cancelSync,
        signOut,
      }}
    >
      {children}
    </SyncContext.Provider>
  );
}

export function useSync() {
  const ctx = useContext(SyncContext);
  if (!ctx) throw new Error('useSync must be used inside SyncProvider');
  return ctx;
}
