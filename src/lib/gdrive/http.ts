const TRANSIENT_STATUS_CODES = new Set([408, 429, 500, 502, 503, 504]);

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

export async function fetchWithTimeout(
  url: string,
  init: RequestInit = {},
  timeoutMs = 12_000,
  stepLabel = 'Google API request',
  maxAttempts = 2,
  retryDelayMs = 500
): Promise<Response> {
  const method = (init.method ?? 'GET').toUpperCase();
  const baseInit: RequestInit =
    method === 'GET' ? { ...init, cache: 'no-store' } : { ...init };
  const externalSignal = init.signal;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => {
      controller.abort();
    }, timeoutMs);

    const onExternalAbort = () => controller.abort();
    if (externalSignal) {
      if (externalSignal.aborted) {
        controller.abort();
      } else {
        externalSignal.addEventListener('abort', onExternalAbort, { once: true });
      }
    }

    try {
      const res = await fetch(url, {
        ...baseInit,
        signal: controller.signal,
      });

      if (
        TRANSIENT_STATUS_CODES.has(res.status) &&
        attempt < maxAttempts &&
        !externalSignal?.aborted
      ) {
        await delay(retryDelayMs);
        continue;
      }

      return res;
    } catch (err) {
      const isAbort =
        (err instanceof DOMException && err.name === 'AbortError') ||
        (err instanceof Error && err.name === 'AbortError');

      if (externalSignal?.aborted) {
        throw err;
      }

      const isTransientNetworkError = isAbort || err instanceof TypeError;
      if (isTransientNetworkError && attempt < maxAttempts) {
        await delay(retryDelayMs);
        continue;
      }

      if (isAbort) {
        throw new Error(`${stepLabel} timed out. Tap Retry to sync again.`);
      }
      throw err;
    } finally {
      clearTimeout(timeoutId);
      if (externalSignal) {
        externalSignal.removeEventListener('abort', onExternalAbort);
      }
    }
  }

  throw new Error(`${stepLabel} failed. Tap Retry to sync again.`);
}
