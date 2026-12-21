import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import {
  clearAllSyncedTables,
  getSetting,
  onLocalDataMutated,
  setSetting,
} from '../db/database';
import {
  clearAccessToken,
  fetchGoogleProfile,
  getActiveAccessToken,
  getEnvGoogleClientId,
  requestGoogleAccessToken,
} from '../lib/gdrive/auth';
import { syncWithGoogleDrive } from '../lib/gdrive/sync';
import type { GoogleAccountProfile, ThemeMode } from '../types/models';

export type SyncStatus =
  | 'local'
  | 'idle'
  | 'syncing'
  | 'synced'
  | 'needs_reconnect'
  | 'offline'
  | 'error';

interface SyncContextValue {
  ready: boolean;
  onboardingDone: boolean;
  account: GoogleAccountProfile | null;
  clientId: string;
  hasEnvClientId: boolean;
  syncStatus: SyncStatus;
  lastSyncAt: string | null;
  errorMessage: string | null;
  theme: ThemeMode;
  setTheme: (theme: ThemeMode) => void;
  saveClientId: (clientId: string) => Promise<void>;
  connectGoogle: (overrideClientId?: string) => Promise<boolean>;
  continueOffline: () => Promise<void>;
  syncNow: (interactiveIfNeeded?: boolean) => Promise<void>;
  cancelSync: () => void;
  signOut: () => Promise<void>;
}

const SyncContext = createContext<SyncContextValue | null>(null);

export function SyncProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [onboardingDone, setOnboardingDone] = useState(false);
  const [account, setAccount] = useState<GoogleAccountProfile | null>(null);
  const [storedClientId, setStoredClientId] = useState('');
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('local');
  const [lastSyncAt, setLastSyncAt] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [theme, setThemeState] = useState<ThemeMode>('dark');

  const envClientId = getEnvGoogleClientId();
  const effectiveClientId = envClientId || storedClientId;

  const isSyncingRef = useRef(false);
  const syncRunIdRef = useRef(0);
  const debounceRef = useRef<number | null>(null);
  const lastSyncAtRef = useRef<string | null>(null);

  const runSyncWithToken = useCallback(async (token: string) => {
    if (isSyncingRef.current) return;
    const runId = ++syncRunIdRef.current;
    isSyncingRef.current = true;
    setSyncStatus('syncing');
    setErrorMessage(null);
    let watchdogId: number | null = null;
    try {
      const watchdog = new Promise<never>((_resolve, reject) => {
        watchdogId = window.setTimeout(() => {
          reject(new Error('Sync timed out. Tap Retry to sync again.'));
        }, 20_000);
      });
      const res = await Promise.race([syncWithGoogleDrive(token), watchdog]);
      if (syncRunIdRef.current !== runId) return;
      setLastSyncAt(res.syncedAt);
      lastSyncAtRef.current = res.syncedAt;
      await setSetting('lastSyncAt', res.syncedAt);
      if (syncRunIdRef.current !== runId) return;
      setSyncStatus('synced');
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
      }
    }
  }, []);

  useEffect(() => {
    let active = true;
    let startupSyncTimer: number | null = null;
    (async () => {
      const [savedAccount, savedDismissed, savedClient, savedLastSync, savedTheme] =
        await Promise.all([
          getSetting<GoogleAccountProfile | null>('googleAccount', null),
          getSetting<boolean>('onboardingDismissed', false),
          getSetting<string>('googleClientId', ''),
          getSetting<string | null>('lastSyncAt', null),
          getSetting<ThemeMode>('theme', 'dark'),
        ]);

      if (!active) return;
      setAccount(savedAccount);
      setOnboardingDone(Boolean(savedAccount) || savedDismissed);
      setStoredClientId(savedClient);
      setLastSyncAt(savedLastSync);
      lastSyncAtRef.current = savedLastSync;
      setThemeState(savedTheme);
      document.documentElement.setAttribute('data-theme', savedTheme);
      if (savedAccount) {
        if (!navigator.onLine) {
          setSyncStatus('offline');
        } else {
          const existingToken = getActiveAccessToken();
          if (existingToken) {
            setSyncStatus('idle');
            setReady(true);
            startupSyncTimer = window.setTimeout(() => {
              if (active) void runSyncWithToken(existingToken);
            }, 300);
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
    void setSetting('theme', next);
  }, []);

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
      const token = getActiveAccessToken();
      if (token) {
        await runSyncWithToken(token);
        return;
      }
      if (interactiveIfNeeded && effectiveClientId) {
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
    setErrorMessage(null);
    setSyncStatus(account ? (getActiveAccessToken() ? 'idle' : 'needs_reconnect') : 'local');
  }, [account]);

  const signOut = useCallback(async () => {
    syncRunIdRef.current += 1;
    isSyncingRef.current = false;
    clearAccessToken();
    setAccount(null);
    setOnboardingDone(false);
    setLastSyncAt(null);
    lastSyncAtRef.current = null;
    setErrorMessage(null);
    setSyncStatus('local');
    await Promise.all([
      setSetting('googleAccount', null),
      setSetting('onboardingDismissed', false),
      setSetting('lastSyncAt', null),
    ]);
  }, []);

  // Auto-sync (2s debounced) whenever local Dexie data changes and a Google token is active
  useEffect(() => {
    const unsubscribe = onLocalDataMutated(() => {
      if (!account || !navigator.onLine) return;
      const token = getActiveAccessToken();
      if (!token) {
        setSyncStatus('needs_reconnect');
        return;
      }
      if (debounceRef.current) window.clearTimeout(debounceRef.current);
      debounceRef.current = window.setTimeout(() => {
        const activeToken = getActiveAccessToken();
        if (activeToken) {
          void runSyncWithToken(activeToken);
        }
      }, 2000);
    });
    return () => {
      unsubscribe();
      if (debounceRef.current) window.clearTimeout(debounceRef.current);
    };
  }, [account, runSyncWithToken]);

  useEffect(() => {
    const onOnline = () => {
      if (!account) return;
      const token = getActiveAccessToken();
      if (token) {
        void runSyncWithToken(token);
      } else {
        setSyncStatus('needs_reconnect');
      }
    };
    const onOffline = () => {
      if (account) setSyncStatus('offline');
    };
    const onVisibilityChange = () => {
      if (document.visibilityState !== 'visible' || !account || !navigator.onLine) return;
      const token = getActiveAccessToken();
      if (!token) {
        setSyncStatus('needs_reconnect');
        return;
      }
      const lastMs = lastSyncAtRef.current ? Date.parse(lastSyncAtRef.current) || 0 : 0;
      if (Date.now() - lastMs > 30_000) {
        void runSyncWithToken(token);
      }
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [account, runSyncWithToken]);

  return (
    <SyncContext.Provider
      value={{
        ready,
        onboardingDone,
        account,
        clientId: effectiveClientId,
        hasEnvClientId: Boolean(envClientId),
        syncStatus,
        lastSyncAt,
        errorMessage,
        theme,
        setTheme,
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
