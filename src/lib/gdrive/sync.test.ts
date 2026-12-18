import { describe, expect, it } from 'vitest';
import type { Job, SyncSnapshot } from '../../types/models';
import { mergeSnapshots } from './sync';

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

function emptySnapshot(jobs: Job[] = []): SyncSnapshot {
  return {
    schemaVersion: 1,
    updatedAt: '2026-12-01T00:00:00.000Z',
    jobs,
    shiftTemplates: [],
    shiftEntries: [],
    dayNotes: [],
    exportPresets: [],
  };
}

describe('mergeSnapshots', () => {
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
});
