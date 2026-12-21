import { afterEach, describe, expect, it, vi } from 'vitest';
import * as database from '../../db/database';
import type { Job, ShiftEntry, SyncSnapshot } from '../../types/models';
import { mergeSnapshots, syncWithGoogleDrive } from './sync';

function makeJob(id: string, name: string, updatedAt: string, deletedAt: string | null = null): Job {
  return {
    id,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt,
    deletedAt,
    name,
    iconType: 'food',
    iconValue: 'grill',
    color: '#2563EB',
    periodType: 'long_term',
    paymentType: 'hourly',
    salary: 1200,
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
}

function makeShiftEntry(id: string, date: string, updatedAt: string): ShiftEntry {
  return {
    id,
    createdAt: updatedAt,
    updatedAt,
    deletedAt: null,
    date,
    jobId: 'j1',
    templateId: null,
    title: 'Evening',
    color: '#2563EB',
    isPaidLeave: false,
    paidLeaveHours: null,
    paidLeavePayOverride: null,
    isAllDay: false,
    startTime: '16:00',
    endTime: '22:00',
    breakMinutes: 0,
    location: '',
    notes: '',
  };
}

function emptySnapshot(
  jobs: Job[] = [],
  shiftEntries: ShiftEntry[] = []
): SyncSnapshot {
  return {
    schemaVersion: 1,
    updatedAt: '2026-12-01T00:00:00.000Z',
    jobs,
    shiftTemplates: [],
    shiftEntries,
    dayNotes: [],
    exportPresets: [],
  };
}

describe('mergeSnapshots', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('merges distinct records from phone and PC without overwriting either', () => {
    const local = emptySnapshot([makeJob('j1', 'GrillRon', '2026-12-02T10:00:00.000Z')]);
    const remote = emptySnapshot([makeJob('j2', 'Sushi', '2026-12-02T11:00:00.000Z')]);

    const { merged, localChanged, remoteChanged } = mergeSnapshots(local, remote);
    expect(localChanged).toBe(true);
    expect(remoteChanged).toBe(true);
    expect(merged.jobs.map((j) => j.id).sort()).toEqual(['j1', 'j2']);
  });

  it('uses last-write-wins by updatedAt and propagates soft-delete tombstones', () => {
    const local = emptySnapshot([
      makeJob('j1', 'GrillRon Old', '2026-12-02T10:00:00.000Z', null),
      makeJob('j2', 'Sushi', '2026-12-02T12:00:00.000Z', '2026-12-02T12:00:00.000Z'),
    ]);
    const remote = emptySnapshot([
      makeJob('j1', 'GrillRon New', '2026-12-02T11:00:00.000Z', null),
      makeJob('j2', 'Sushi', '2026-12-02T09:00:00.000Z', null),
    ]);

    const { merged, localChanged, remoteChanged } = mergeSnapshots(local, remote);
    expect(localChanged).toBe(true);
    expect(remoteChanged).toBe(true);
    const j1 = merged.jobs.find((j) => j.id === 'j1')!;
    const j2 = merged.jobs.find((j) => j.id === 'j2')!;
    expect(j1.name).toBe('GrillRon New');
    expect(j2.deletedAt).toBe('2026-12-02T12:00:00.000Z');
  });

  it('pushes newly added shifts via PATCH and consolidates duplicate appDataFolder files', async () => {
    const job = makeJob('j1', 'GrillRon', '2026-12-01T10:00:00.000Z');
    const localShift = makeShiftEntry('s_local', '2026-12-22', '2026-12-22T01:00:00.000Z');
    const pcShift = makeShiftEntry('s_pc', '2026-12-24', '2026-12-21T20:00:00.000Z');

    vi.spyOn(database, 'exportLocalSnapshot').mockResolvedValue(
      emptySnapshot([job], [localShift])
    );
    const applySpy = vi.spyOn(database, 'applySnapshotToLocalDb').mockResolvedValue();

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      const method = (init?.method ?? 'GET').toUpperCase();

      if (method === 'GET' && url.includes('spaces=appDataFolder')) {
        return new Response(
          JSON.stringify({
            files: [
              { id: 'older_dup', modifiedTime: '2026-12-21T10:00:00.000Z' },
              { id: 'newest_primary', modifiedTime: '2026-12-21T21:00:00.000Z' },
            ],
          }),
          { status: 200 }
        );
      }
      if (method === 'GET' && url.includes('newest_primary?alt=media')) {
        return new Response(JSON.stringify(emptySnapshot([job], [])), { status: 200 });
      }
      if (method === 'GET' && url.includes('older_dup?alt=media')) {
        return new Response(JSON.stringify(emptySnapshot([job], [pcShift])), { status: 200 });
      }
      if (method === 'PATCH' && url.includes('newest_primary')) {
        return new Response(JSON.stringify({ id: 'newest_primary' }), { status: 200 });
      }
      if (method === 'DELETE' && url.includes('older_dup')) {
        return new Response('', { status: 204 });
      }
      throw new Error(`Unexpected fetch call: ${method} ${url}`);
    });

    const result = await syncWithGoogleDrive('tok_test');
    expect(result.pulledChanges).toBe(true);
    expect(result.pushedChanges).toBe(true);
    expect(applySpy).toHaveBeenCalledTimes(1);

    const appliedSnapshot = applySpy.mock.calls[0][0] as SyncSnapshot;
    expect(appliedSnapshot.shiftEntries.map((s) => s.id).sort()).toEqual(['s_local', 's_pc']);

    const patchCall = fetchSpy.mock.calls.find(
      ([, init]) => (init?.method ?? 'GET').toUpperCase() === 'PATCH'
    );
    expect(patchCall).toBeDefined();
    expect(String(patchCall![0])).toContain('newest_primary');
    const uploadedBody = JSON.parse(String(patchCall![1]?.body)) as SyncSnapshot;
    expect(uploadedBody.shiftEntries.map((s) => s.id).sort()).toEqual(['s_local', 's_pc']);

    const deleteCall = fetchSpy.mock.calls.find(
      ([, init]) => (init?.method ?? 'GET').toUpperCase() === 'DELETE'
    );
    expect(deleteCall).toBeDefined();
    expect(String(deleteCall![0])).toContain('older_dup');
  });
});
