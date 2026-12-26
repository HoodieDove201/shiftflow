import type { GoogleAccountProfile } from '../../types/models';
import { GoogleDriveAuth, isNativeAndroid } from '../native/platform';
import { fetchWithTimeout } from './http';

const GIS_SCRIPT_URL = 'https://accounts.google.com/gsi/client';
const DRIVE_SCOPES = [
  'https://www.googleapis.com/auth/drive.appdata',
  'https://www.googleapis.com/auth/calendar.app.created',
  'https://www.googleapis.com/auth/userinfo.email',
  'https://www.googleapis.com/auth/userinfo.profile',
].join(' ');

interface TokenResponse {
  access_token?: string;
  expires_in?: number | string;
  error?: string;
  error_description?: string;
}

interface TokenClient {
  requestAccessToken: (overrideConfig?: { prompt?: string; login_hint?: string }) => void;
}

declare global {
  interface Window {
    google?: {
      accounts?: {
        oauth2?: {
          initTokenClient: (config: {
            client_id: string;
            scope: string;
            callback: (resp: TokenResponse) => void;
            error_callback?: (err: { type: string; message?: string }) => void;
          }) => TokenClient;
          revoke: (token: string, done?: () => void) => void;
        };
      };
    };
  }
}

let gisLoadPromise: Promise<void> | null = null;
let cachedAccessToken: string | null = null;
let tokenExpiresAtMs = 0;

const TOKEN_STORAGE_KEY = 'shiftflow_google_token_v1';

interface PersistedToken {
  accessToken: string;
  expiresAtMs: number;
}

function readPersistedToken(): PersistedToken | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(TOKEN_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PersistedToken>;
    if (
      typeof parsed.accessToken === 'string' &&
      parsed.accessToken.length > 0 &&
      typeof parsed.expiresAtMs === 'number' &&
      Number.isFinite(parsed.expiresAtMs)
    ) {
      return { accessToken: parsed.accessToken, expiresAtMs: parsed.expiresAtMs };
    }
    return null;
  } catch {
    return null;
  }
}

function persistToken(accessToken: string, expiresAtMs: number) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      TOKEN_STORAGE_KEY,
      JSON.stringify({ accessToken, expiresAtMs } satisfies PersistedToken)
    );
  } catch {
    // Ignore storage quota or private browsing errors
  }
}

function removePersistedToken() {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(TOKEN_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function getEnvGoogleClientId(): string {
  return (import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined)?.trim() ?? '';
}

export function getActiveAccessToken(): string | null {
  if (!cachedAccessToken) {
    const persisted = readPersistedToken();
    if (persisted) {
      cachedAccessToken = persisted.accessToken;
      tokenExpiresAtMs = persisted.expiresAtMs;
    }
  }
  if (!cachedAccessToken) return null;
  if (Date.now() >= tokenExpiresAtMs - 15_000) {
    cachedAccessToken = null;
    tokenExpiresAtMs = 0;
    removePersistedToken();
    return null;
  }
  return cachedAccessToken;
}

export function clearAccessToken() {
  const token = cachedAccessToken ?? readPersistedToken()?.accessToken ?? null;
  cachedAccessToken = null;
  tokenExpiresAtMs = 0;
  removePersistedToken();
  if (isNativeAndroid()) {
    void GoogleDriveAuth.clearToken({ token: token ?? undefined }).catch(() => {
      // Ignore native clearToken errors when offline
    });
    return;
  }
  if (token && window.google?.accounts?.oauth2?.revoke) {
    try {
      window.google.accounts.oauth2.revoke(token);
    } catch {
      // Ignore revoke network errors when offline
    }
  }
}

export async function revokeAndClearAccessToken(): Promise<void> {
  const token = cachedAccessToken ?? readPersistedToken()?.accessToken ?? null;
  cachedAccessToken = null;
  tokenExpiresAtMs = 0;
  removePersistedToken();
  if (isNativeAndroid()) {
    try {
      await GoogleDriveAuth.clearToken({ token: token ?? undefined });
    } catch {
      // Ignore when offline
    }
    return;
  }
  if (token && window.google?.accounts?.oauth2?.revoke) {
    try {
      window.google.accounts.oauth2.revoke(token);
    } catch {
      // Ignore revoke network errors when offline
    }
  }
}

export async function loadGoogleIdentityScript(): Promise<void> {
  if (window.google?.accounts?.oauth2) return;
  if (gisLoadPromise) return gisLoadPromise;

  gisLoadPromise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      `script[src="${GIS_SCRIPT_URL}"]`
    );
    if (existing) {
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener(
        'error',
        () => reject(new Error('Failed to load Google Sign-In script. Check your internet connection.')),
        { once: true }
      );
      return;
    }

    const script = document.createElement('script');
    script.src = GIS_SCRIPT_URL;
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => {
      gisLoadPromise = null;
      reject(new Error('Failed to load Google Sign-In script. Check your internet connection.'));
    };
    document.head.appendChild(script);
  });

  return gisLoadPromise;
}

function formatNativeAuthError(err: unknown): Error {
  const raw = err instanceof Error ? err.message : String(err ?? 'Google sign-in failed.');
  if (raw.includes('10:') || raw.includes('DEVELOPER_ERROR') || raw.includes('28444')) {
    return new Error(
      'Android OAuth setup pending: add Android Client ID (com.shiftflow.personal + SHA-1) in Google Cloud Console.'
    );
  }
  return new Error(raw || 'Google sign-in failed.');
}

async function authorizeNativeAndroid(options?: {
  interactive?: boolean;
  loginHint?: string;
}): Promise<string> {
  try {
    const resp = await GoogleDriveAuth.authorize({
      interactive: Boolean(options?.interactive),
      loginHint: options?.loginHint,
    });
    if (!resp?.accessToken) {
      throw new Error('Google sign-in did not return an access token.');
    }
    cachedAccessToken = resp.accessToken;
    const expiresSec =
      typeof resp.expiresIn === 'number' && Number.isFinite(resp.expiresIn) && resp.expiresIn > 0
        ? resp.expiresIn
        : 3300;
    tokenExpiresAtMs = Date.now() + expiresSec * 1000;
    persistToken(resp.accessToken, tokenExpiresAtMs);
    return resp.accessToken;
  } catch (err) {
    throw formatNativeAuthError(err);
  }
}

export async function ensureFreshAccessToken(options?: {
  interactive?: boolean;
  clientId?: string;
  loginHint?: string;
}): Promise<string | null> {
  const existing = getActiveAccessToken();
  if (existing) return existing;

  if (isNativeAndroid()) {
    try {
      return await authorizeNativeAndroid({
        interactive: Boolean(options?.interactive),
        loginHint: options?.loginHint,
      });
    } catch (err) {
      if (!options?.interactive) {
        return null;
      }
      throw err;
    }
  }

  if (!options?.interactive) {
    return null;
  }
  return requestGoogleAccessToken(options.clientId ?? '', {
    prompt: 'select_account',
    loginHint: options.loginHint,
  });
}

export async function requestGoogleAccessToken(
  clientId: string,
  options?: { prompt?: '' | 'consent' | 'select_account'; loginHint?: string }
): Promise<string> {
  if (isNativeAndroid()) {
    return authorizeNativeAndroid({
      interactive: true,
      loginHint: options?.loginHint,
    });
  }

  const cleanId = clientId.trim();
  if (!cleanId) {
    throw new Error('Google Client ID is required to sign in with Google.');
  }

  await loadGoogleIdentityScript();
  const oauth2 = window.google?.accounts?.oauth2;
  if (!oauth2) {
    throw new Error('Google Identity Services did not initialize properly.');
  }

  return new Promise<string>((resolve, reject) => {
    let settled = false;
    let sawBlurOrHidden = false;
    let focusGraceTimerId: number | null = null;

    const cleanup = () => {
      window.clearTimeout(safetyTimeoutId);
      if (focusGraceTimerId !== null) {
        window.clearTimeout(focusGraceTimerId);
        focusGraceTimerId = null;
      }
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };

    const finishResolve = (token: string) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(token);
    };

    const finishReject = (err: Error) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(err);
    };

    const onBlur = () => {
      sawBlurOrHidden = true;
      if (focusGraceTimerId !== null) {
        window.clearTimeout(focusGraceTimerId);
        focusGraceTimerId = null;
      }
    };

    const onFocus = () => {
      if (!sawBlurOrHidden || settled) return;
      if (focusGraceTimerId !== null) {
        window.clearTimeout(focusGraceTimerId);
      }
      focusGraceTimerId = window.setTimeout(() => {
        finishReject(new Error('Google sign-in popup closed without completing. Tap Reconnect to try again.'));
      }, 2500);
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        onBlur();
      } else if (document.visibilityState === 'visible') {
        onFocus();
      }
    };

    const safetyTimeoutId = window.setTimeout(() => {
      finishReject(new Error('Google sign-in timed out. Check if a popup was blocked and tap Reconnect.'));
    }, 45_000);

    window.addEventListener('blur', onBlur);
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisibilityChange);

    const tokenClient = oauth2.initTokenClient({
      client_id: cleanId,
      scope: DRIVE_SCOPES,
      callback: (resp) => {
        if (resp.error || !resp.access_token) {
          finishReject(new Error(resp.error_description || resp.error || 'Google sign-in was cancelled.'));
          return;
        }
        cachedAccessToken = resp.access_token;
        const parsedExpires = Number(resp.expires_in);
        const expiresSec =
          Number.isFinite(parsedExpires) && parsedExpires > 0 ? parsedExpires : 3600;
        tokenExpiresAtMs = Date.now() + expiresSec * 1000;
        persistToken(resp.access_token, tokenExpiresAtMs);
        finishResolve(resp.access_token);
      },
      error_callback: (err) => {
        finishReject(new Error(err.message || err.type || 'Google sign-in popup closed or blocked.'));
      },
    });

    tokenClient.requestAccessToken({
      prompt: options?.prompt ?? 'select_account',
      login_hint: options?.loginHint,
    });
  });
}

export async function fetchGoogleProfile(accessToken: string): Promise<GoogleAccountProfile> {
  const res = await fetchWithTimeout(
    'https://www.googleapis.com/oauth2/v3/userinfo',
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    },
    15_000,
    'Google profile lookup'
  );

  if (res.ok) {
    const data = (await res.json()) as {
      email?: string;
      name?: string;
      picture?: string;
    };
    if (data.email) {
      return {
        email: data.email,
        name: data.name || data.email.split('@')[0],
        picture: data.picture,
      };
    }
  }

  // Fallback to Drive about endpoint
  const driveRes = await fetchWithTimeout(
    'https://www.googleapis.com/drive/v3/about?fields=user(displayName,emailAddress,photoLink)',
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    },
    15_000,
    'Google Drive profile lookup'
  );
  if (!driveRes.ok) {
    throw new Error('Could not fetch Google account profile.');
  }
  const driveData = (await driveRes.json()) as {
    user?: { emailAddress?: string; displayName?: string; photoLink?: string };
  };
  const email = driveData.user?.emailAddress ?? 'google-user';
  return {
    email,
    name: driveData.user?.displayName || email,
    picture: driveData.user?.photoLink,
  };
}
