import Dexie, { type Table } from 'dexie';
import { generateUuidV7 } from '../lib/uuidv7';
import type {
  AppSetting,
  DayNote,
  ExportPreset,
  Job,
  ShiftEntry,
  ShiftTemplate,
  SyncRecord,
  SyncSnapshot,
} from '../types/models';

export class ShiftFlowDatabase extends Dexie {
  jobs!: Table<Job, string>;
  shiftTemplates!: Table<ShiftTemplate, string>;
  shiftEntries!: Table<ShiftEntry, string>;
  dayNotes!: Table<DayNote, string>;
  exportPresets!: Table<ExportPreset, string>;
  appSettings!: Table<AppSetting, string>;

  constructor() {
    super('ShiftFlowDB');
    this.version(1).stores({
      jobs: 'id, sortOrder, isArchived, deletedAt, updatedAt',
      shiftTemplates: 'id, jobId, sortOrder, isArchived, deletedAt, updatedAt',
      shiftEntries: 'id, date, jobId, templateId, deletedAt, updatedAt',
      dayNotes: 'id, date, deletedAt, updatedAt',
      exportPresets: 'id, jobId, deletedAt, updatedAt',
      appSettings: 'key',
    });
  }
}

export const db = new ShiftFlowDatabase();

type MutationListener = () => void;
const mutationListeners = new Set<MutationListener>();

export function onLocalDataMutated(listener: MutationListener): () => void {
  mutationListeners.add(listener);
  return () => {
    mutationListeners.delete(listener);
  };
}

function notifyMutation() {
  for (const listener of mutationListeners) {
    listener();
  }
}

function nowIso(): string {
  return new Date().toISOString();
}

function withRecordTimestamps<T extends SyncRecord>(
  partial: Omit<T, 'id' | 'createdAt' | 'updatedAt' | 'deletedAt'> & Partial<SyncRecord>
): T {
  const now = nowIso();
  return {
    ...(partial as object),
    id: partial.id ?? generateUuidV7(),
    createdAt: partial.createdAt ?? now,
    updatedAt: now,
    deletedAt: partial.deletedAt ?? null,
  } as T;
}

export async function saveJob(
  input: Omit<Job, 'id' | 'createdAt' | 'updatedAt' | 'deletedAt'> & Partial<SyncRecord>
): Promise<Job> {
  const record = withRecordTimestamps<Job>(input);
  await db.jobs.put(record);
  notifyMutation();
  return record;
}

export async function softDeleteJob(id: string): Promise<void> {
  const now = nowIso();
  await db.transaction('rw', db.jobs, db.shiftTemplates, db.shiftEntries, async () => {
    const job = await db.jobs.get(id);
    if (job) {
      await db.jobs.put({ ...job, deletedAt: now, updatedAt: now });
    }
    const templates = await db.shiftTemplates.where('jobId').equals(id).toArray();
    for (const tmpl of templates) {
      if (!tmpl.deletedAt) {
        await db.shiftTemplates.put({ ...tmpl, deletedAt: now, updatedAt: now });
      }
    }
    const entries = await db.shiftEntries.where('jobId').equals(id).toArray();
    for (const entry of entries) {
      if (!entry.deletedAt) {
        await db.shiftEntries.put({ ...entry, deletedAt: now, updatedAt: now });
      }
    }
  });
  notifyMutation();
}

export async function saveShiftTemplate(
  input: Omit<ShiftTemplate, 'id' | 'createdAt' | 'updatedAt' | 'deletedAt'> & Partial<SyncRecord>
): Promise<ShiftTemplate> {
  const record = withRecordTimestamps<ShiftTemplate>(input);
  await db.shiftTemplates.put(record);
  notifyMutation();
  return record;
}

export async function softDeleteShiftTemplate(id: string): Promise<void> {
  const existing = await db.shiftTemplates.get(id);
  if (!existing) return;
  const now = nowIso();
  await db.shiftTemplates.put({ ...existing, deletedAt: now, updatedAt: now });
  notifyMutation();
}

export async function saveShiftEntry(
  input: Omit<ShiftEntry, 'id' | 'createdAt' | 'updatedAt' | 'deletedAt'> & Partial<SyncRecord>
): Promise<ShiftEntry> {
  const record = withRecordTimestamps<ShiftEntry>(input);
  await db.shiftEntries.put(record);
  notifyMutation();
  return record;
}

export async function softDeleteShiftEntry(id: string): Promise<void> {
  const existing = await db.shiftEntries.get(id);
  if (!existing) return;
  const now = nowIso();
  await db.shiftEntries.put({ ...existing, deletedAt: now, updatedAt: now });
  notifyMutation();
}

export async function saveDayNote(
  input: Omit<DayNote, 'id' | 'createdAt' | 'updatedAt' | 'deletedAt'> & Partial<SyncRecord>
): Promise<DayNote> {
  const record = withRecordTimestamps<DayNote>(input);
  await db.dayNotes.put(record);
  notifyMutation();
  return record;
}

export async function softDeleteDayNote(id: string): Promise<void> {
  const existing = await db.dayNotes.get(id);
  if (!existing) return;
  const now = nowIso();
  await db.dayNotes.put({ ...existing, deletedAt: now, updatedAt: now });
  notifyMutation();
}

export async function saveExportPreset(
  input: Omit<ExportPreset, 'id' | 'createdAt' | 'updatedAt' | 'deletedAt'> & Partial<SyncRecord>
): Promise<ExportPreset> {
  const record = withRecordTimestamps<ExportPreset>(input);
  await db.exportPresets.put(record);
  notifyMutation();
  return record;
}

export async function softDeleteExportPreset(id: string): Promise<void> {
  const existing = await db.exportPresets.get(id);
  if (!existing) return;
  const now = nowIso();
  await db.exportPresets.put({ ...existing, deletedAt: now, updatedAt: now });
  notifyMutation();
}

export async function getSetting<T>(key: string, fallback: T): Promise<T> {
  const row = await db.appSettings.get(key);
  if (!row) return fallback;
  return row.value as T;
}

export async function setSetting<T>(key: string, value: T): Promise<void> {
  await db.appSettings.put({ key, value });
}

export const DEFAULT_EXPORT_PRESET_ID = '00000000-0000-7000-8000-000000000001';

export async function ensureDefaultExportPreset(): Promise<ExportPreset> {
  const existing = (await db.exportPresets.toArray()).filter((p) => !p.deletedAt);
  if (existing.length > 0) return existing[0];

  const baseTs = '2026-01-01T00:00:00.000Z';
  const preset: ExportPreset = {
    id: DEFAULT_EXPORT_PRESET_ID,
    createdAt: baseTs,
    updatedAt: baseTs,
    deletedAt: null,
    name: 'Manager Format',
    jobId: null,
    headerTemplate: '{month_num}月のシフト',
    dayListMode: 'all_blank_off',
    dateFormat: 'day_only',
    timeFormat: 'jp_hours_only',
    timeSeparator: '-',
    useFullwidthDigits: true,
    includeShiftTitle: false,
    includeBreak: false,
    offDayLabel: '休み',
    includeSummary: false,
    nextMonthPrefix: '->',
    footerText: 'どうぞよろしくお願いいたします。',
  };
  await db.exportPresets.put(preset);
  return preset;
}

export async function clearAllSyncedTables(): Promise<void> {
  await db.transaction(
    'rw',
    [db.jobs, db.shiftTemplates, db.shiftEntries, db.dayNotes, db.exportPresets],
    async () => {
      await Promise.all([
        db.jobs.clear(),
        db.shiftTemplates.clear(),
        db.shiftEntries.clear(),
        db.dayNotes.clear(),
        db.exportPresets.clear(),
      ]);
    }
  );
}

export async function exportLocalSnapshot(): Promise<SyncSnapshot> {
  const [jobs, shiftTemplates, shiftEntries, dayNotes, exportPresets, googleCalendarId] =
    await Promise.all([
      db.jobs.toArray(),
      db.shiftTemplates.toArray(),
      db.shiftEntries.toArray(),
      db.dayNotes.toArray(),
      db.exportPresets.toArray(),
      getSetting<string | null>('googleCalendarId', null),
    ]);

  return {
    schemaVersion: 1,
    updatedAt: nowIso(),
    googleCalendarId: googleCalendarId || null,
    jobs,
    shiftTemplates,
    shiftEntries,
    dayNotes,
    exportPresets,
  };
}

export async function applySnapshotToLocalDb(
  snapshot: Partial<SyncSnapshot>,
  options?: { notify?: boolean }
): Promise<void> {
  await db.transaction(
    'rw',
    [db.jobs, db.shiftTemplates, db.shiftEntries, db.dayNotes, db.exportPresets],
    async () => {
      if (Array.isArray(snapshot.jobs) && snapshot.jobs.length) {
        await db.jobs.bulkPut(snapshot.jobs);
      }
      if (Array.isArray(snapshot.shiftTemplates) && snapshot.shiftTemplates.length) {
        await db.shiftTemplates.bulkPut(snapshot.shiftTemplates);
      }
      if (Array.isArray(snapshot.shiftEntries) && snapshot.shiftEntries.length) {
        await db.shiftEntries.bulkPut(snapshot.shiftEntries);
      }
      if (Array.isArray(snapshot.dayNotes) && snapshot.dayNotes.length) {
        await db.dayNotes.bulkPut(snapshot.dayNotes);
      }
      if (Array.isArray(snapshot.exportPresets) && snapshot.exportPresets.length) {
        await db.exportPresets.bulkPut(snapshot.exportPresets);
      }
    }
  );
  if (typeof snapshot.googleCalendarId === 'string' && snapshot.googleCalendarId.trim().length > 0) {
    const existingCalId = await getSetting<string | null>('googleCalendarId', null);
    if (!existingCalId) {
      await setSetting('googleCalendarId', snapshot.googleCalendarId.trim());
    }
  }
  if (options?.notify) {
    notifyMutation();
  }
}
