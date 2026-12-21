import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchWithTimeout } from './http';

describe('fetchWithTimeout', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('passes cache: "no-store" and returns the response on success', async () => {
    const mockResponse = new Response(JSON.stringify({ ok: true }), { status: 200 });
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(mockResponse);

    const res = await fetchWithTimeout('https://example.com/api', {
      headers: { Authorization: 'Bearer token' },
    });

    expect(res).toBe(mockResponse);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [, init] = fetchSpy.mock.calls[0];
    expect(init?.cache).toBe('no-store');
    expect(init?.signal).toBeInstanceOf(AbortSignal);
  });

  it('aborts stalled requests and throws a clear timeout error', async () => {
    vi.useFakeTimers();
    vi.spyOn(globalThis, 'fetch').mockImplementationOnce((_input, init) => {
      return new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          reject(new DOMException('The operation was aborted.', 'AbortError'));
        });
      });
    });

    const promise = fetchWithTimeout(
      'https://example.com/stalled',
      {},
      15_000,
      'Google Drive lookup'
    );
    const expectation = expect(promise).rejects.toThrow(
      'Google Drive lookup timed out. Tap Retry to sync again.'
    );

    await vi.advanceTimersByTimeAsync(15_000);
    await expectation;
  });
});
