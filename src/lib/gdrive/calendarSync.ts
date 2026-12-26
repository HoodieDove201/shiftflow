import type { Job, ShiftEntry } from '../../types/models';
import { fetchWithTimeout } from './http';

const CALENDAR_API = 'https://www.googleapis.com/calendar/v3';
const SHIFTFLOW_CALENDAR_NAME = 'ShiftFlow';

export interface GoogleCalendarEventPayload {
  id: string;
  status: 'confirmed';
  summary: string;
  location?: string;
  description?: string;
  colorId: string;
  start: { date: string } | { dateTime: string; timeZone: string };
  end: { date: string } | { dateTime: string; timeZone: string };
}

export class CalendarSyncPartialError extends Error {
  readonly calendarId: string;
  readonly createdCalendar: boolean;
  readonly syncedHashes: Record<string, string>;

  constructor(
    message: string,
    calendarId: string,
    createdCalendar: boolean,
    syncedHashes: Record<string, string>
  ) {
    super(message);
    this.name = 'CalendarSyncPartialError';
    this.calendarId = calendarId;
    this.createdCalendar = createdCalendar;
    this.syncedHashes = syncedHashes;
  }
}

export interface CalendarSyncResult {
  calendarId: string;
  createdCalendar: boolean;
  syncedHashes: Record<string, string>;
  syncedCount: number;
  deletedCount: number;
  syncedAt: string;
}

const RATE_LIMIT_DELAYS_MS = [800, 1600];

function sleepAbortable(ms: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) {
    return Promise.reject(new DOMException('The operation was aborted.', 'AbortError'));
  }
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      if (signal) signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new DOMException('The operation was aborted.', 'AbortError'));
    };
    if (signal) {
      signal.addEventListener('abort', onAbort, { once: true });
    }
  });
}

function isRateLimitResponse(res: Response, bodyText: string): boolean {
  if (res.status === 429) return true;
  if (res.status === 403) {
    const lower = bodyText.toLowerCase();
    return (
      lower.includes('ratelimitexceeded') ||
      lower.includes('userratelimitexceeded') ||
      lower.includes('quotaexceeded')
    );
  }
  return false;
}

async function fetchCalendarWithRetry(
  url: string,
  init: RequestInit,
  stepLabel: string,
  signal?: AbortSignal
): Promise<Response> {
  for (let attempt = 0; attempt <= RATE_LIMIT_DELAYS_MS.length; attempt += 1) {
    const res = await fetchWithTimeout(
      url,
      { ...init, signal },
      12_000,
      stepLabel
    );
    if (res.ok || (res.status !== 429 && res.status !== 403)) {
      return res;
    }
    const bodyText = await res.clone().text().catch(() => '');
    if (!isRateLimitResponse(res, bodyText) || attempt >= RATE_LIMIT_DELAYS_MS.length) {
      return res;
    }
    await sleepAbortable(RATE_LIMIT_DELAYS_MS[attempt], signal);
  }
  throw new Error(`${stepLabel} failed.`);
}

function withExplicitNullClearedBounds(
  payload: GoogleCalendarEventPayload
): Record<string, unknown> {
  const isAllDay = 'date' in payload.start;
  if (isAllDay) {
    return {
      ...payload,
      start: { date: (payload.start as { date: string }).date, dateTime: null },
      end: { date: (payload.end as { date: string }).date, dateTime: null },
    };
  }
  return {
    ...payload,
    start: { ...(payload.start as { dateTime: string; timeZone: string }), date: null },
    end: { ...(payload.end as { dateTime: string; timeZone: string }), date: null },
  };
}

/**
 * Converts a ShiftFlow record ID into a valid Google Calendar event ID.
 * Google Calendar requires 5-1024 chars in lowercase base32hex ([a-v0-9]).
 */
export function toGoogleCalendarEventId(entryId: string): string {
  const stripped = entryId.replace(/-/g, '').toLowerCase();
  if (/^[0-9a-v]+$/.test(stripped) && stripped.length >= 3 && stripped.length <= 1020) {
    return `sf${stripped}`;
  }
  const encoder = new TextEncoder();
  const bytes = encoder.encode(entryId);
  let hex = '';
  for (const byte of bytes) {
    hex += byte.toString(16).padStart(2, '0');
  }
  return `sf${hex}`.slice(0, 1024);
}

/**
 * Pure UTC calendar math to advance YYYY-MM-DD by 1 day.
 */
function addOneDay(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + 1));
  const ny = dt.getUTCFullYear();
  const nm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const nd = String(dt.getUTCDate()).padStart(2, '0');
  return `${ny}-${nm}-${nd}`;
}

/**
 * Strictly two Google Calendar colors based on shift start time:
 * - '6' (Tangerine / Orange) for morning/daytime shifts (06:00–15:59) and all-day/有給 fallback
 * - '9' (Blueberry / Blue) for night shifts (16:00–05:59)
 */
export function getGoogleCalendarColorId(startTime: string | null): string {
  if (!startTime) return '6';
  const [hStr, mStr] = startTime.split(':');
  const h = Number(hStr);
  const m = Number(mStr ?? 0);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return '6';
  const totalMinutes = h * 60 + m;
  if (totalMinutes >= 360 && totalMinutes < 960) {
    return '6'; // Orange (06:00 - 15:59)
  }
  return '9'; // Blue (16:00 - 05:59)
}

export function buildCalendarEventPayload(
  entry: ShiftEntry,
  job: Job | undefined,
  timeZone: string
): GoogleCalendarEventPayload {
  const id = toGoogleCalendarEventId(entry.id);
  const colorId = getGoogleCalendarColorId(
    entry.isPaidLeave || entry.isAllDay ? null : entry.startTime
  );

  const descriptionParts: string[] = [];
  if (job?.name) {
    descriptionParts.push(`Workplace: ${job.name}`);
  }
  if (!entry.isPaidLeave && entry.breakMinutes > 0) {
    descriptionParts.push(`Break: ${entry.breakMinutes} min`);
  }
  if (entry.notes.trim()) {
    descriptionParts.push(entry.notes.trim());
  }
  const description = descriptionParts.join('\n') || undefined;
  const location = entry.location.trim() || undefined;

  if (entry.isPaidLeave) {
    return {
      id,
      status: 'confirmed',
      summary: job?.name ? `有給 (${job.name})` : '有給',
      location,
      description,
      colorId,
      start: { date: entry.date },
      end: { date: addOneDay(entry.date) },
    };
  }

  const summary =
    job && job.name.trim() && job.name.trim() !== entry.title.trim()
      ? `${entry.title.trim()} (${job.name.trim()})`
      : entry.title.trim() || job?.name || 'Shift';

  if (entry.isAllDay || !entry.startTime || !entry.endTime) {
    return {
      id,
      status: 'confirmed',
      summary,
      location,
      description,
      colorId,
      start: { date: entry.date },
      end: { date: addOneDay(entry.date) },
    };
  }

  const isOvernight = entry.endTime <= entry.startTime;
  const endDate = isOvernight ? addOneDay(entry.date) : entry.date;

  return {
    id,
    status: 'confirmed',
    summary,
    location,
    description,
    colorId,
    start: { dateTime: `${entry.date}T${entry.startTime}:00`, timeZone },
    end: { dateTime: `${endDate}T${entry.endTime}:00`, timeZone },
  };
}

function computeEventSyncHash(entry: ShiftEntry, job: Job | undefined): string {
  const colorId = getGoogleCalendarColorId(
    entry.isPaidLeave || entry.isAllDay ? null : entry.startTime
  );
  return JSON.stringify([
    entry.deletedAt ?? '',
    entry.date,
    entry.startTime ?? '',
    entry.endTime ?? '',
    entry.isAllDay ? 1 : 0,
    entry.isPaidLeave ? 1 : 0,
    entry.title,
    job?.name ?? '',
    colorId,
    entry.breakMinutes,
    entry.location,
    entry.notes,
  ]);
}

async function classifyCalendarError(res: Response, stepLabel: string): Promise<Error> {
  if (res.status === 401) {
    return new Error('AUTH_EXPIRED');
  }
  let rawText = '';
  try {
    rawText = await res.text();
  } catch {
    rawText = '';
  }

  if (res.status === 403) {
    const lower = rawText.toLowerCase();
    if (
      lower.includes('insufficientpermissions') ||
      lower.includes('access_token_scope_insufficient') ||
      lower.includes('insufficient permission') ||
      lower.includes('insufficient authentication scopes')
    ) {
      return new Error('CALENDAR_SCOPE_MISSING');
    }
    if (lower.includes('has not been used') || lower.includes('disabled')) {
      return new Error('CALENDAR_API_DISABLED');
    }
  }

  try {
    const parsed = JSON.parse(rawText) as { error?: { message?: string } };
    if (parsed?.error?.message) {
      return new Error(`${stepLabel} (${res.status}): ${parsed.error.message}`);
    }
  } catch {
    // Ignore JSON parse failures
  }
  return new Error(`${stepLabel} (${res.status}).`);
}

async function ensureShiftFlowCalendar(
  accessToken: string,
  existingCalendarId: string | null,
  timeZone: string,
  signal?: AbortSignal
): Promise<{ calendarId: string; created: boolean }> {
  const cleanId = existingCalendarId?.trim() || null;

  if (cleanId) {
    const checkRes = await fetchCalendarWithRetry(
      `${CALENDAR_API}/calendars/${encodeURIComponent(cleanId)}`,
      {
        headers: { Authorization: `Bearer ${accessToken}` },
      },
      'Google Calendar check',
      signal
    );

    if (checkRes.ok) {
      return { calendarId: cleanId, created: false };
    }
    if (checkRes.status !== 404 && checkRes.status !== 410) {
      throw await classifyCalendarError(checkRes, 'Google Calendar check failed');
    }
  }

  const createRes = await fetchCalendarWithRetry(
    `${CALENDAR_API}/calendars`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json; charset=UTF-8',
      },
      body: JSON.stringify({
        summary: SHIFTFLOW_CALENDAR_NAME,
        description: 'Part-time work shifts & paid leave synced from ShiftFlow',
        timeZone,
      }),
    },
    'Google Calendar create',
    signal
  );

  if (!createRes.ok) {
    throw await classifyCalendarError(createRes, 'Google Calendar create failed');
  }

  const created = (await createRes.json()) as { id?: string };
  if (!created.id) {
    throw new Error('Google Calendar create did not return a calendar ID.');
  }
  return { calendarId: created.id, created: true };
}

async function runWithConcurrency<T>(
  tasks: Array<() => Promise<T>>,
  limit = 2
): Promise<T[]> {
  const results: T[] = new Array(tasks.length);
  let nextIdx = 0;

  async function worker() {
    while (nextIdx < tasks.length) {
      const idx = nextIdx++;
      results[idx] = await tasks[idx]();
    }
  }

  const workers: Array<Promise<void>> = [];
  const workerCount = Math.min(limit, tasks.length);
  for (let i = 0; i < workerCount; i += 1) {
    workers.push(worker());
  }
  await Promise.all(workers);
  return results;
}

export async function syncShiftsToGoogleCalendar(
  accessToken: string,
  options: {
    calendarId: string | null;
    jobs: Job[];
    entries: ShiftEntry[];
    syncedHashes: Record<string, string>;
    timeZone?: string;
    signal?: AbortSignal;
    onProgress?: (done: number, total: number) => void;
  }
): Promise<CalendarSyncResult> {
  const tz =
    options.timeZone ||
    (typeof Intl !== 'undefined' ? Intl.DateTimeFormat().resolvedOptions().timeZone : '') ||
    'Asia/Tokyo';

  const { calendarId: resolvedCalendarId, created } = await ensureShiftFlowCalendar(
    accessToken,
    options.calendarId,
    tz,
    options.signal
  );

  const encCalId = encodeURIComponent(resolvedCalendarId);
  const nextHashes: Record<string, string> = created ? {} : { ...options.syncedHashes };
  const jobsById = new Map(options.jobs.map((j) => [j.id, j]));

  let syncedCount = 0;
  let deletedCount = 0;
  let completedTasks = 0;
  const tasks: Array<() => Promise<void>> = [];

  for (const entry of options.entries) {
    const eventId = toGoogleCalendarEventId(entry.id);
    const prevHash = nextHashes[entry.id];

    if (entry.deletedAt) {
      if (prevHash && prevHash !== 'DELETED') {
        tasks.push(async () => {
          const delRes = await fetchCalendarWithRetry(
            `${CALENDAR_API}/calendars/${encCalId}/events/${encodeURIComponent(eventId)}`,
            {
              method: 'DELETE',
              headers: { Authorization: `Bearer ${accessToken}` },
            },
            'Google Calendar delete',
            options.signal
          );
          if (!delRes.ok && delRes.status !== 404 && delRes.status !== 410) {
            throw await classifyCalendarError(delRes, 'Google Calendar delete failed');
          }
          nextHashes[entry.id] = 'DELETED';
          deletedCount += 1;
          completedTasks += 1;
          options.onProgress?.(completedTasks, tasks.length);
        });
      }
      continue;
    }

    const job = jobsById.get(entry.jobId);
    const hash = computeEventSyncHash(entry, job);
    if (prevHash === hash) {
      continue;
    }

    const payload = buildCalendarEventPayload(entry, job, tz);
    tasks.push(async () => {
      const putEvent = async (bodyObj: object = payload) =>
        fetchCalendarWithRetry(
          `${CALENDAR_API}/calendars/${encCalId}/events/${encodeURIComponent(eventId)}`,
          {
            method: 'PUT',
            headers: {
              Authorization: `Bearer ${accessToken}`,
              'Content-Type': 'application/json; charset=UTF-8',
            },
            body: JSON.stringify(bodyObj),
          },
          'Google Calendar update',
          options.signal
        );

      const postEvent = async () =>
        fetchCalendarWithRetry(
          `${CALENDAR_API}/calendars/${encCalId}/events`,
          {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${accessToken}`,
              'Content-Type': 'application/json; charset=UTF-8',
            },
            body: JSON.stringify(payload),
          },
          'Google Calendar insert',
          options.signal
        );

      let res: Response;
      if (prevHash && prevHash !== 'DELETED') {
        res = await putEvent(payload);
        if (res.status === 400) {
          res = await putEvent(withExplicitNullClearedBounds(payload));
        }
        if (res.status === 404) {
          res = await postEvent();
        }
      } else {
        res = await postEvent();
        if (res.status === 409) {
          res = await putEvent(payload);
          if (res.status === 400) {
            res = await putEvent(withExplicitNullClearedBounds(payload));
          }
        }
      }

      if (!res.ok) {
        throw await classifyCalendarError(res, 'Google Calendar event sync failed');
      }
      nextHashes[entry.id] = hash;
      syncedCount += 1;
      completedTasks += 1;
      options.onProgress?.(completedTasks, tasks.length);
    });
  }

  if (tasks.length > 0) {
    options.onProgress?.(0, tasks.length);
    try {
      await runWithConcurrency(tasks, 2);
    } catch (err) {
      if (created || syncedCount > 0 || deletedCount > 0) {
        const message = err instanceof Error ? err.message : 'Google Calendar sync failed.';
        throw new CalendarSyncPartialError(message, resolvedCalendarId, created, nextHashes);
      }
      throw err;
    }
  }

  return {
    calendarId: resolvedCalendarId,
    createdCalendar: created,
    syncedHashes: nextHashes,
    syncedCount,
    deletedCount,
    syncedAt: new Date().toISOString(),
  };
}
