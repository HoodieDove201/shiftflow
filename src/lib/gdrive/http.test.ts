import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchWithTimeout } from './http';

describe('fetchWithTimeout', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('passes cache: "no-store" on GET but omits cache override on PATCH uploads', async () => {
    const okGet = new Response(JSON.stringify({ ok: true }), { status: 200 });
    const okPatch = new Response(JSON.stringify({ ok: true }), { status: 200 });
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(okGet)
      .mockResolvedValueOnce(okPatch);

    await fetchWithTimeout('https://example.com/list', {
      headers: { Authorization: 'Bearer token' },
    });
    await fetchWithTimeout('https://example.com/upload', {
      method: 'PATCH',
      headers: { Authorization: 'Bearer token', 'Content-Type': 'application/json' },
      body: '{}',
    });

    expect(fetchSpy).toHaveBeenCalledTimes(2);
    expect(fetchSpy.mock.calls[0][1]?.cache).toBe('no-store');
    expect(fetchSpy.mock.calls[1][1]?.cache).toBeUndefined();
  });

  it('retries transient network errors once and succeeds on the second attempt', async () => {
    const okPatch = new Response(JSON.stringify({ id: 'file_1' }), { status: 200 });
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce(okPatch);

    const res = await fetchWithTimeout(
      'https://example.com/upload',
      { method: 'PATCH', body: '{}' },
      5_000,
      'Google Drive update',
      2,
      10
    );

    expect(res).toBe(okPatch);
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });

  it('aborts stalled requests after retries and throws a clear timeout error', async () => {
    vi.useFakeTimers();
    vi.spyOn(globalThis, 'fetch').mockImplementation((_input, init) => {
      return new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          reject(new DOMException('The operation was aborted.', 'AbortError'));
        });
      });
    });

    const promise = fetchWithTimeout(
      'https://example.com/stalled',
      {},
      12_000,
      'Google Drive lookup',
      2,
      500
    );
    const expectation = expect(promise).rejects.toThrow(
      'Google Drive lookup timed out. Tap Retry to sync again.'
    );

    await vi.advanceTimersByTimeAsync(25_000);
    await expectation;
  });
});
