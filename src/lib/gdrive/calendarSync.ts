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

export interface CalendarSyncResult {
  calendarId: string;
  createdCalendar: boolean;
  syncedHashes: Record<string, string>;
  syncedCount: number;
  deletedCount: number;
  syncedAt: string;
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
export function addOneDay(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + 1));
  const ny = dt.getUTCFullYear();
  const nm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const nd = String(dt.getUTCDate()).padStart(2, '0');
  return `${ny}-${nm}-${nd}`;
}

export function mapHexToGoogleColorId(hex: string, isPaidLeave: boolean): string {
  if (isPaidLeave) return '7'; // Peacock (teal)
  const clean = hex.trim().toUpperCase();
  switch (clean) {
    case '#3B82F6':
    case '#2563EB':
    case '#1D4ED8':
    case '#0EA5E9':
      return '9'; // Blueberry
    case '#F59E0B':
    case '#EAB308':
    case '#D97706':
      return '5'; // Banana
    case '#EF4444':
    case '#DC2626':
    case '#E11D48':
    case '#F43F5E':
      return '11'; // Tomato
    case '#10B981':
    case '#059669':
    case '#22C55E':
      return '10'; // Basil
    case '#8B5CF6':
    case '#7C3AED':
    case '#A855F7':
      return '3'; // Grape
    case '#EC4899':
    case '#DB2777':
      return '4'; // Flamingo
    case '#F97316':
    case '#EA580C':
      return '6'; // Tangerine
    case '#14B8A6':
    case '#0D9488':
      return '7'; // Peacock
    default:
      return '9';
  }
}

export function buildCalendarEventPayload(
  entry: ShiftEntry,
  job: Job | undefined,
  timeZone: string
): GoogleCalendarEventPayload {
  const id = toGoogleCalendarEventId(entry.id);
  const colorId = mapHexToGoogleColorId(entry.color, entry.isPaidLeave);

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

export function computeEventSyncHash(entry: ShiftEntry, job: Job | undefined): string {
  return JSON.stringify([
    entry.deletedAt ?? '',
    entry.date,
    entry.startTime ?? '',
    entry.endTime ?? '',
    entry.isAllDay ? 1 : 0,
    entry.isPaidLeave ? 1 : 0,
    entry.title,
    job?.name ?? '',
    entry.color,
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

export async function ensureShiftFlowCalendar(
  accessToken: string,
  existingCalendarId: string | null,
  timeZone: string
): Promise<{ calendarId: string; created: boolean }> {
  const cleanId = existingCalendarId?.trim() || null;

  if (cleanId) {
    const checkRes = await fetchWithTimeout(
      `${CALENDAR_API}/calendars/${encodeURIComponent(cleanId)}`,
      {
        headers: { Authorization: `Bearer ${accessToken}` },
      },
      12_000,
      'Google Calendar check'
    );

    if (checkRes.ok) {
      return { calendarId: cleanId, created: false };
    }
    if (checkRes.status !== 404 && checkRes.status !== 410) {
      throw await classifyCalendarError(checkRes, 'Google Calendar check failed');
    }
  }

  const createRes = await fetchWithTimeout(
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
    12_000,
    'Google Calendar create'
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
  limit = 3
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
  }
): Promise<CalendarSyncResult> {
  const tz =
    options.timeZone ||
    (typeof Intl !== 'undefined' ? Intl.DateTimeFormat().resolvedOptions().timeZone : '') ||
    'Asia/Tokyo';

  const { calendarId: resolvedCalendarId, created } = await ensureShiftFlowCalendar(
    accessToken,
    options.calendarId,
    tz
  );

  const encCalId = encodeURIComponent(resolvedCalendarId);
  const nextHashes: Record<string, string> = created ? {} : { ...options.syncedHashes };
  const jobsById = new Map(options.jobs.map((j) => [j.id, j]));

  let syncedCount = 0;
  let deletedCount = 0;
  const tasks: Array<() => Promise<void>> = [];

  for (const entry of options.entries) {
    const eventId = toGoogleCalendarEventId(entry.id);
    const prevHash = nextHashes[entry.id];

    if (entry.deletedAt) {
      if (prevHash && prevHash !== 'DELETED') {
        tasks.push(async () => {
          const delRes = await fetchWithTimeout(
            `${CALENDAR_API}/calendars/${encCalId}/events/${encodeURIComponent(eventId)}`,
            {
              method: 'DELETE',
              headers: { Authorization: `Bearer ${accessToken}` },
            },
            12_000,
            'Google Calendar delete'
          );
          if (!delRes.ok && delRes.status !== 404 && delRes.status !== 410) {
            throw await classifyCalendarError(delRes, 'Google Calendar delete failed');
          }
          nextHashes[entry.id] = 'DELETED';
          deletedCount += 1;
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
      const putEvent = async () =>
        fetchWithTimeout(
          `${CALENDAR_API}/calendars/${encCalId}/events/${encodeURIComponent(eventId)}`,
          {
            method: 'PUT',
            headers: {
              Authorization: `Bearer ${accessToken}`,
              'Content-Type': 'application/json; charset=UTF-8',
            },
            body: JSON.stringify(payload),
          },
          12_000,
          'Google Calendar update'
        );

      const postEvent = async () =>
        fetchWithTimeout(
          `${CALENDAR_API}/calendars/${encCalId}/events`,
          {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${accessToken}`,
              'Content-Type': 'application/json; charset=UTF-8',
            },
            body: JSON.stringify(payload),
          },
          12_000,
          'Google Calendar insert'
        );

      let res: Response;
      if (prevHash && prevHash !== 'DELETED') {
        res = await putEvent();
        if (res.status === 404) {
          res = await postEvent();
        }
      } else {
        res = await postEvent();
        if (res.status === 409) {
          res = await putEvent();
        }
      }

      if (!res.ok) {
        throw await classifyCalendarError(res, 'Google Calendar event sync failed');
      }
      nextHashes[entry.id] = hash;
      syncedCount += 1;
    });
  }

  if (tasks.length > 0) {
    await runWithConcurrency(tasks, 3);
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
