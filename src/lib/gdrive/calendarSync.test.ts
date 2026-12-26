import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Job, ShiftEntry } from '../../types/models';
import {
  CalendarSyncPartialError,
  buildCalendarEventPayload,
  syncShiftsToGoogleCalendar,
  toGoogleCalendarEventId,
} from './calendarSync';

const sampleJob: Job = {
  id: '01950000-0000-7000-8000-000000000001',
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
  deletedAt: null,
  name: 'GrillRon',
  iconType: 'food',
  iconValue: 'grill',
  color: '#3B82F6',
  periodType: 'long_term',
  paymentType: 'hourly',
  salary: 1300,
  lateNightEnabled: true,
  transportEnabled: false,
  transportPerDay: 0,
  transportMonthlyCap: null,
  startDate: '2026-01-01',
  endDate: null,
  isArchived: false,
  notes: '',
  sortOrder: 0,
};

function makeShift(overrides: Partial<ShiftEntry> = {}): ShiftEntry {
  return {
    id: '01950000-0000-7000-8000-0000000000aa',
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
    deletedAt: null,
    date: '2026-12-26',
    jobId: sampleJob.id,
    templateId: null,
    title: 'Evening',
    color: '#3B82F6',
    isPaidLeave: false,
    paidLeaveHours: null,
    paidLeavePayOverride: null,
    isAllDay: false,
    startTime: '16:00',
    endTime: '22:00',
    breakMinutes: 30,
    location: 'Shibuya',
    notes: 'Close kitchen',
    ...overrides,
  };
}

describe('Google Calendar sync helpers', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('produces valid Google Calendar base32hex event IDs', () => {
    const uuidEventId = toGoogleCalendarEventId('01950000-0000-7000-8000-0000000000aa');
    expect(uuidEventId).toMatch(/^[a-v0-9]{5,1024}$/);

    const customEventId = toGoogleCalendarEventId('shift_with_invalid-chars_xyz!');
    expect(customEventId).toMatch(/^[a-v0-9]{5,1024}$/);
  });

  it('builds timed, overnight, and paid leave (有給) event payloads accurately', () => {
    const timed = buildCalendarEventPayload(makeShift(), sampleJob, 'Asia/Tokyo');
    expect(timed.summary).toBe('Evening (GrillRon)');
    expect(timed.start).toEqual({ dateTime: '2026-12-26T16:00:00', timeZone: 'Asia/Tokyo' });
    expect(timed.end).toEqual({ dateTime: '2026-12-26T22:00:00', timeZone: 'Asia/Tokyo' });
    expect(timed.location).toBe('Shibuya');
    expect(timed.description).toContain('Workplace: GrillRon');
    expect(timed.description).toContain('Break: 30 min');
    expect(timed.description).toContain('Close kitchen');

    const morning06 = buildCalendarEventPayload(
      makeShift({ startTime: '06:00', endTime: '12:00' }),
      sampleJob,
      'Asia/Tokyo'
    );
    expect(morning06.colorId).toBe('6');

    const morning10 = buildCalendarEventPayload(
      makeShift({ startTime: '10:00', endTime: '15:59' }),
      sampleJob,
      'Asia/Tokyo'
    );
    expect(morning10.colorId).toBe('6');

    const afternoon1559 = buildCalendarEventPayload(
      makeShift({ startTime: '15:59', endTime: '20:00' }),
      sampleJob,
      'Asia/Tokyo'
    );
    expect(afternoon1559.colorId).toBe('6');

    const night16 = buildCalendarEventPayload(
      makeShift({ startTime: '16:00', endTime: '22:00' }),
      sampleJob,
      'Asia/Tokyo'
    );
    expect(night16.colorId).toBe('9');

    const early02 = buildCalendarEventPayload(
      makeShift({ startTime: '02:00', endTime: '05:30' }),
      sampleJob,
      'Asia/Tokyo'
    );
    expect(early02.colorId).toBe('9');

    const overnight = buildCalendarEventPayload(
      makeShift({ startTime: '22:00', endTime: '05:00' }),
      sampleJob,
      'Asia/Tokyo'
    );
    expect(overnight.start).toEqual({ dateTime: '2026-12-26T22:00:00', timeZone: 'Asia/Tokyo' });
    expect(overnight.end).toEqual({ dateTime: '2026-12-27T05:00:00', timeZone: 'Asia/Tokyo' });
    expect(overnight.colorId).toBe('9');

    const paidLeave = buildCalendarEventPayload(
      makeShift({ isPaidLeave: true, startTime: null, endTime: null, title: '有給' }),
      sampleJob,
      'Asia/Tokyo'
    );
    expect(paidLeave.summary).toBe('有給 (GrillRon)');
    expect(paidLeave.start).toEqual({ date: '2026-12-26' });
    expect(paidLeave.end).toEqual({ date: '2026-12-27' });
    expect(paidLeave.colorId).toBe('6');

    const paidLeaveWithShiftTimes = buildCalendarEventPayload(
      makeShift({
        isPaidLeave: true,
        startTime: '16:00',
        endTime: '22:00',
        breakMinutes: 30,
        title: 'G Evening',
      }),
      sampleJob,
      'Asia/Tokyo'
    );
    expect(paidLeaveWithShiftTimes.summary).toBe('有給 (GrillRon)');
    expect(paidLeaveWithShiftTimes.start).toEqual({ date: '2026-12-26' });
    expect(paidLeaveWithShiftTimes.end).toEqual({ date: '2026-12-27' });
    expect(paidLeaveWithShiftTimes.colorId).toBe('6');
    expect(paidLeaveWithShiftTimes.description).not.toContain('Break:');
  });

  it('creates ShiftFlow calendar, skips unchanged shifts, updates edits, and deletes removed shifts', async () => {
    const calls: Array<{ method: string; url: string }> = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      const method = (init?.method ?? 'GET').toUpperCase();
      calls.push({ method, url });

      if (method === 'POST' && url.endsWith('/calendars')) {
        return new Response(JSON.stringify({ id: 'cal_shiftflow_123' }), { status: 200 });
      }
      if (method === 'GET' && url.includes('/calendars/cal_shiftflow_123')) {
        return new Response(JSON.stringify({ id: 'cal_shiftflow_123' }), { status: 200 });
      }
      if (method === 'POST' && url.includes('/events')) {
        return new Response(JSON.stringify({ id: 'created' }), { status: 200 });
      }
      if (method === 'PUT' && url.includes('/events/')) {
        return new Response(JSON.stringify({ id: 'updated' }), { status: 200 });
      }
      if (method === 'DELETE' && url.includes('/events/')) {
        return new Response(null, { status: 204 });
      }
      throw new Error(`Unexpected fetch: ${method} ${url}`);
    });

    const shift1 = makeShift();
    // 1. Initial sync creates calendar + inserts shift1
    const pass1 = await syncShiftsToGoogleCalendar('tok_1', {
      calendarId: null,
      jobs: [sampleJob],
      entries: [shift1],
      syncedHashes: {},
      timeZone: 'Asia/Tokyo',
    });
    expect(pass1.createdCalendar).toBe(true);
    expect(pass1.calendarId).toBe('cal_shiftflow_123');
    expect(pass1.syncedCount).toBe(1);
    expect(pass1.deletedCount).toBe(0);

    // 2. Re-sync with no changes skips event POST/PUT
    calls.length = 0;
    const pass2 = await syncShiftsToGoogleCalendar('tok_1', {
      calendarId: pass1.calendarId,
      jobs: [sampleJob],
      entries: [shift1],
      syncedHashes: pass1.syncedHashes,
      timeZone: 'Asia/Tokyo',
    });
    expect(pass2.createdCalendar).toBe(false);
    expect(pass2.syncedCount).toBe(0);
    expect(calls.filter((c) => c.url.includes('/events')).length).toBe(0);

    // 3. Edit shift1 -> PUT update
    calls.length = 0;
    const editedShift = makeShift({ endTime: '23:00' });
    const pass3 = await syncShiftsToGoogleCalendar('tok_1', {
      calendarId: pass2.calendarId,
      jobs: [sampleJob],
      entries: [editedShift],
      syncedHashes: pass2.syncedHashes,
      timeZone: 'Asia/Tokyo',
    });
    expect(pass3.syncedCount).toBe(1);
    expect(calls.some((c) => c.method === 'PUT')).toBe(true);

    // 4. Delete shift1 -> DELETE event
    calls.length = 0;
    const deletedShift = makeShift({ deletedAt: '2026-12-26T04:00:00.000Z' });
    const pass4 = await syncShiftsToGoogleCalendar('tok_1', {
      calendarId: pass3.calendarId,
      jobs: [sampleJob],
      entries: [deletedShift],
      syncedHashes: pass3.syncedHashes,
      timeZone: 'Asia/Tokyo',
    });
    expect(pass4.deletedCount).toBe(1);
    expect(calls.some((c) => c.method === 'DELETE')).toBe(true);
  });

  it('retries 403 rateLimitExceeded and succeeds', async () => {
    let attempts = 0;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      const method = (init?.method ?? 'GET').toUpperCase();
      if (method === 'GET' && url.includes('/calendars/cal_1')) {
        return new Response(JSON.stringify({ id: 'cal_1' }), { status: 200 });
      }
      if (method === 'POST' && url.includes('/events')) {
        attempts += 1;
        if (attempts === 1) {
          return new Response(
            JSON.stringify({
              error: { errors: [{ reason: 'rateLimitExceeded' }], message: 'Rate Limit Exceeded' },
            }),
            { status: 403 }
          );
        }
        return new Response(JSON.stringify({ id: 'ok' }), { status: 200 });
      }
      throw new Error(`Unexpected fetch: ${method} ${url}`);
    });

    const result = await syncShiftsToGoogleCalendar('tok_1', {
      calendarId: 'cal_1',
      jobs: [sampleJob],
      entries: [makeShift()],
      syncedHashes: {},
      timeZone: 'Asia/Tokyo',
    });

    expect(attempts).toBe(2);
    expect(result.syncedCount).toBe(1);
  });

  it('retries timed-to-all-day PUT 400 error with explicit dateTime: null', async () => {
    const putBodies: Array<Record<string, unknown>> = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      const method = (init?.method ?? 'GET').toUpperCase();
      if (method === 'GET' && url.includes('/calendars/cal_1')) {
        return new Response(JSON.stringify({ id: 'cal_1' }), { status: 200 });
      }
      if (method === 'PUT' && url.includes('/events/')) {
        const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
        putBodies.push(body);
        if (putBodies.length === 1) {
          return new Response(JSON.stringify({ error: { message: 'Invalid start/end' } }), {
            status: 400,
          });
        }
        return new Response(JSON.stringify({ id: 'updated' }), { status: 200 });
      }
      throw new Error(`Unexpected fetch: ${method} ${url}`);
    });

    const paidShift = makeShift({ isPaidLeave: true });
    const result = await syncShiftsToGoogleCalendar('tok_1', {
      calendarId: 'cal_1',
      jobs: [sampleJob],
      entries: [paidShift],
      syncedHashes: { [paidShift.id]: 'old_timed_hash' },
      timeZone: 'Asia/Tokyo',
    });

    expect(putBodies).toHaveLength(2);
    expect(putBodies[1].start).toEqual({ date: '2026-12-26', dateTime: null });
    expect(putBodies[1].end).toEqual({ date: '2026-12-27', dateTime: null });
    expect(result.syncedCount).toBe(1);
  });

  it('reports progress and preserves completed hashes in CalendarSyncPartialError', async () => {
    const shiftA = makeShift({ id: '01950000-0000-7000-8000-0000000000a1', date: '2026-12-26' });
    const shiftB = makeShift({ id: '01950000-0000-7000-8000-0000000000a2', date: '2026-12-27' });
    const progressCalls: Array<[number, number]> = [];
    let postCalls = 0;

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      const method = (init?.method ?? 'GET').toUpperCase();
      if (method === 'GET' && url.includes('/calendars/cal_1')) {
        return new Response(JSON.stringify({ id: 'cal_1' }), { status: 200 });
      }
      if (method === 'POST' && url.includes('/events')) {
        postCalls += 1;
        if (postCalls === 1) {
          return new Response(JSON.stringify({ id: 'ok' }), { status: 200 });
        }
        return new Response(JSON.stringify({ error: { message: 'Boom' } }), { status: 400 });
      }
      throw new Error(`Unexpected fetch: ${method} ${url}`);
    });

    let caught: unknown;
    try {
      await syncShiftsToGoogleCalendar('tok_1', {
        calendarId: 'cal_1',
        jobs: [sampleJob],
        entries: [shiftA, shiftB],
        syncedHashes: {},
        timeZone: 'Asia/Tokyo',
        onProgress: (done, total) => progressCalls.push([done, total]),
      });
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeInstanceOf(CalendarSyncPartialError);
    const partial = caught as CalendarSyncPartialError;
    expect(partial.calendarId).toBe('cal_1');
    expect(Object.keys(partial.syncedHashes)).toHaveLength(1);
    expect(progressCalls).toEqual([
      [0, 2],
      [1, 2],
    ]);
  });
});
