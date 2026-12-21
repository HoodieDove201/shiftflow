import { useState } from 'react';
import { CheckCircle2, ChevronDown, ChevronUp, Cloud, Loader2, WifiOff } from 'lucide-react';
import { useSync } from '../../context/SyncContext';

export function WelcomeGate() {
  const { clientId, hasEnvClientId, connectGoogle, continueOffline, errorMessage } = useSync();
  const [localClientId, setLocalClientId] = useState(clientId);
  const [showSetup, setShowSetup] = useState(!clientId);
  const [connecting, setConnecting] = useState(false);

  const handleGoogleConnect = async () => {
    const idToUse = (hasEnvClientId ? clientId : localClientId).trim();
    if (!idToUse) {
      setShowSetup(true);
      return;
    }
    setConnecting(true);
    await connectGoogle(hasEnvClientId ? undefined : idToUse);
    setConnecting(false);
  };

  return (
    <div className="min-h-dvh w-full bg-[var(--bg-canvas)] text-[var(--text-primary)] flex items-center justify-center p-4 safe-top safe-bottom">
      <div className="w-full max-w-md rounded-3xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-6 sm:p-8 shadow-2xl space-y-6">
        <div className="flex flex-col items-center text-center space-y-3">
          <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-blue-500 via-blue-600 to-teal-500 flex items-center justify-center shadow-lg shadow-blue-500/20">
            <img src="/icon.svg" alt="ShiftFlow" className="w-12 h-12 rounded-xl" />
          </div>
          <div>
            <h1 className="text-2xl font-bold tracking-tight">ShiftFlow</h1>
            <p className="text-sm text-[var(--text-secondary)] mt-1">
              Part-time shift planner, salary tracker &amp; manager export
            </p>
          </div>
        </div>

        <div className="rounded-2xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] p-4 space-y-2.5 text-sm">
          <div className="flex items-start gap-2.5">
            <Cloud className="w-4 h-4 text-blue-400 shrink-0 mt-0.5" />
            <div>
              <div className="font-medium">Sync with your Google Account</div>
              <p className="text-xs text-[var(--text-secondary)] mt-0.5 leading-relaxed">
                Connect Google Drive to automatically sync your shifts, job history, and export
                formats between your S23 Ultra and PC.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 text-xs text-[var(--text-secondary)] pt-1">
            <CheckCircle2 className="w-3.5 h-3.5 text-teal-400 shrink-0" />
            <span>Private app-only Drive storage · works offline anytime</span>
          </div>
        </div>

        {errorMessage && (
          <div className="rounded-xl bg-red-500/15 border border-red-500/30 px-3.5 py-2.5 text-xs text-[var(--error-text)]">
            {errorMessage}
          </div>
        )}

        <div className="space-y-3">
          <button
            type="button"
            onClick={handleGoogleConnect}
            disabled={connecting}
            className="w-full h-12 rounded-2xl bg-white text-zinc-900 font-semibold text-sm flex items-center justify-center gap-3 hover:bg-zinc-100 active:scale-[0.99] transition disabled:opacity-60 cursor-pointer"
          >
            {connecting ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="#4285F4"
                  d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                />
                <path
                  fill="#34A853"
                  d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                />
                <path
                  fill="#EA4335"
                  d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                />
              </svg>
            )}
            <span>{connecting ? 'Connecting Google Account...' : 'Continue with Google'}</span>
          </button>

          {!hasEnvClientId && (
            <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 overflow-hidden">
              <button
                type="button"
                onClick={() => setShowSetup((v) => !v)}
                className="w-full px-4 py-2.5 flex items-center justify-between text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <span>
                  {localClientId.trim()
                    ? 'Google Client ID configured'
                    : 'Configure Google Client ID (first-time setup)'}
                </span>
                {showSetup ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
              </button>
              {showSetup && (
                <div className="px-4 pb-4 space-y-2.5 border-t border-[var(--border-subtle)] pt-3">
                  <label className="block text-[11px] text-[var(--text-secondary)]">
                    Google OAuth 2.0 Web Client ID
                    <input
                      type="text"
                      value={localClientId}
                      onChange={(e) => setLocalClientId(e.target.value)}
                      placeholder="1234567890-abc...apps.googleusercontent.com"
                      className="mt-1.5 w-full rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-strong)] px-3 py-2 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-blue-500"
                    />
                  </label>
                  <p className="text-[11px] text-[var(--text-muted)] leading-relaxed">
                    Create a free Web Client ID in Google Cloud Console with the Google Drive API
                    enabled and your app URL under Authorized JavaScript Origins.
                  </p>
                </div>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={() => void continueOffline()}
            className="w-full h-11 rounded-2xl border border-[var(--border-subtle)] text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] flex items-center justify-center gap-2 transition cursor-pointer"
          >
            <WifiOff className="w-3.5 h-3.5" />
            <span>Continue offline (local device only)</span>
          </button>
        </div>
      </div>
    </div>
  );
}
