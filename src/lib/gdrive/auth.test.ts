import { beforeEach, describe, expect, it } from 'vitest';
import { clearAccessToken, getActiveAccessToken } from './auth';

const TOKEN_STORAGE_KEY = 'shiftflow_google_token_v1';

function installMemoryLocalStorage() {
  const store = new Map<string, string>();
  const mockStorage: Storage = {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
  Object.defineProperty(window, 'localStorage', {
    value: mockStorage,
    configurable: true,
    writable: true,
  });
  return mockStorage;
}

describe('Google OAuth token persistence', () => {
  beforeEach(() => {
    installMemoryLocalStorage();
    clearAccessToken();
  });

  it('restores a valid persisted token after simulated page reload', () => {
    const expiresAtMs = Date.now() + 30 * 60 * 1000;
    window.localStorage.setItem(
      TOKEN_STORAGE_KEY,
      JSON.stringify({ accessToken: 'tok_valid_123', expiresAtMs })
    );

    expect(getActiveAccessToken()).toBe('tok_valid_123');
  });

  it('returns null and purges storage when the persisted token is expired or near expiry', () => {
    const nearExpiry = Date.now() + 10_000; // within 15s buffer
    window.localStorage.setItem(
      TOKEN_STORAGE_KEY,
      JSON.stringify({ accessToken: 'tok_expired', expiresAtMs: nearExpiry })
    );

    expect(getActiveAccessToken()).toBeNull();
    expect(window.localStorage.getItem(TOKEN_STORAGE_KEY)).toBeNull();
  });

  it('clears persisted token on sign-out / clearAccessToken', () => {
    const expiresAtMs = Date.now() + 30 * 60 * 1000;
    window.localStorage.setItem(
      TOKEN_STORAGE_KEY,
      JSON.stringify({ accessToken: 'tok_to_clear', expiresAtMs })
    );
    expect(getActiveAccessToken()).toBe('tok_to_clear');

    clearAccessToken();
    expect(window.localStorage.getItem(TOKEN_STORAGE_KEY)).toBeNull();
    expect(getActiveAccessToken()).toBeNull();
  });
});
