import { applySnapshotToLocalDb, exportLocalSnapshot } from '../../db/database';
import type { SyncRecord, SyncSnapshot } from '../../types/models';
import { fetchWithTimeout } from './http';

const SYNC_FILE_NAME = 'shiftflow-sync.json';
const DRIVE_FILES_API = 'https://www.googleapis.com/drive/v3/files';
const DRIVE_UPLOAD_API = 'https://www.googleapis.com/upload/drive/v3/files';

function mergeCollection<T extends SyncRecord>(
  localItems: T[],
  remoteItems: T[]
): { merged: T[]; localChanged: boolean; remoteChanged: boolean } {
  const localMap = new Map(localItems.map((item) => [item.id, item]));
  const remoteMap = new Map(remoteItems.map((item) => [item.id, item]));
  const allIds = new Set([...localMap.keys(), ...remoteMap.keys()]);

  const merged: T[] = [];
  let localChanged = false;
  let remoteChanged = false;

  for (const id of allIds) {
    const local = localMap.get(id);
    const remote = remoteMap.get(id);

    if (local && !remote) {
      merged.push(local);
      remoteChanged = true;
    } else if (!local && remote) {
      merged.push(remote);
      localChanged = true;
    } else if (local && remote) {
      const localTs = Date.parse(local.updatedAt) || 0;
      const remoteTs = Date.parse(remote.updatedAt) || 0;

      if (remoteTs > localTs) {
        merged.push(remote);
        localChanged = true;
      } else if (localTs > remoteTs) {
        merged.push(local);
        remoteChanged = true;
      } else {
        // Equal timestamp tie-breaker: preserve soft deletion if either deleted
        if (Boolean(local.deletedAt) !== Boolean(remote.deletedAt)) {
          const deletedWinner = local.deletedAt ? local : remote;
          merged.push(deletedWinner);
          if (deletedWinner === local) remoteChanged = true;
          else localChanged = true;
        } else {
          merged.push(local);
        }
      }
    }
  }

  return { merged, localChanged, remoteChanged };
}

/**
 * Pure bidirectional Last-Write-Wins merge across all 5 synced collections,
 * preserving soft-delete tombstones (deletedAt) so deletions propagate across devices.
 */
export function mergeSnapshots(
  local: SyncSnapshot,
  remote: SyncSnapshot
): { merged: SyncSnapshot; localChanged: boolean; remoteChanged: boolean } {
  const jobsRes = mergeCollection(local.jobs ?? [], remote.jobs ?? []);
  const templatesRes = mergeCollection(
    local.shiftTemplates ?? [],
    remote.shiftTemplates ?? []
  );
  const entriesRes = mergeCollection(local.shiftEntries ?? [], remote.shiftEntries ?? []);
  const notesRes = mergeCollection(local.dayNotes ?? [], remote.dayNotes ?? []);
  const presetsRes = mergeCollection(local.exportPresets ?? [], remote.exportPresets ?? []);

  const localChanged =
    jobsRes.localChanged ||
    templatesRes.localChanged ||
    entriesRes.localChanged ||
    notesRes.localChanged ||
    presetsRes.localChanged;

  const remoteChanged =
    jobsRes.remoteChanged ||
    templatesRes.remoteChanged ||
    entriesRes.remoteChanged ||
    notesRes.remoteChanged ||
    presetsRes.remoteChanged;

  return {
    merged: {
      schemaVersion: 1,
      updatedAt: new Date().toISOString(),
      jobs: jobsRes.merged,
      shiftTemplates: templatesRes.merged,
      shiftEntries: entriesRes.merged,
      dayNotes: notesRes.merged,
      exportPresets: presetsRes.merged,
    },
    localChanged,
    remoteChanged,
  };
}

async function findSyncFileId(accessToken: string): Promise<string | null> {
  const params = new URLSearchParams({
    spaces: 'appDataFolder',
    q: `name='${SYNC_FILE_NAME}' and trashed=false`,
    fields: 'files(id, name, modifiedTime)',
    pageSize: '1',
  });

  const res = await fetchWithTimeout(
    `${DRIVE_FILES_API}?${params.toString()}`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    },
    15_000,
    'Google Drive lookup'
  );

  if (res.status === 401) {
    throw new Error('AUTH_EXPIRED');
  }
  if (!res.ok) {
    throw new Error(`Google Drive lookup failed (${res.status}).`);
  }

  const data = (await res.json()) as { files?: Array<{ id: string }> };
  return data.files?.[0]?.id ?? null;
}

async function downloadSyncFile(accessToken: string, fileId: string): Promise<SyncSnapshot | null> {
  const res = await fetchWithTimeout(
    `${DRIVE_FILES_API}/${encodeURIComponent(fileId)}?alt=media`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    },
    15_000,
    'Google Drive download'
  );
  if (res.status === 401) throw new Error('AUTH_EXPIRED');
  if (!res.ok) throw new Error(`Google Drive download failed (${res.status}).`);

  const text = await res.text();
  if (!text.trim()) return null;
  return JSON.parse(text) as SyncSnapshot;
}

async function createSyncFile(accessToken: string, snapshot: SyncSnapshot): Promise<string> {
  const boundary = 'shiftflow_multipart_boundary';
  const metadata = JSON.stringify({
    name: SYNC_FILE_NAME,
    parents: ['appDataFolder'],
    mimeType: 'application/json',
  });
  const body = [
    `--${boundary}`,
    'Content-Type: application/json; charset=UTF-8',
    '',
    metadata,
    `--${boundary}`,
    'Content-Type: application/json; charset=UTF-8',
    '',
    JSON.stringify(snapshot),
    `--${boundary}--`,
  ].join('\r\n');

  const res = await fetchWithTimeout(
    `${DRIVE_UPLOAD_API}?uploadType=multipart&fields=id`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body,
    },
    15_000,
    'Google Drive upload'
  );

  if (res.status === 401) throw new Error('AUTH_EXPIRED');
  if (!res.ok) throw new Error(`Google Drive upload failed (${res.status}).`);
  const data = (await res.json()) as { id: string };
  return data.id;
}

async function updateSyncFile(
  accessToken: string,
  fileId: string,
  snapshot: SyncSnapshot
): Promise<void> {
  const res = await fetchWithTimeout(
    `${DRIVE_UPLOAD_API}/${encodeURIComponent(fileId)}?uploadType=media`,
    {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json; charset=UTF-8',
      },
      body: JSON.stringify(snapshot),
    },
    15_000,
    'Google Drive update'
  );
  if (res.status === 401) throw new Error('AUTH_EXPIRED');
  if (!res.ok) throw new Error(`Google Drive update failed (${res.status}).`);
}

export async function syncWithGoogleDrive(accessToken: string): Promise<{
  syncedAt: string;
  pulledChanges: boolean;
  pushedChanges: boolean;
}> {
  const local = await exportLocalSnapshot();
  const fileId = await findSyncFileId(accessToken);

  if (!fileId) {
    await createSyncFile(accessToken, local);
    return { syncedAt: new Date().toISOString(), pulledChanges: false, pushedChanges: true };
  }

  const remote = await downloadSyncFile(accessToken, fileId);
  if (!remote) {
    await updateSyncFile(accessToken, fileId, local);
    return { syncedAt: new Date().toISOString(), pulledChanges: false, pushedChanges: true };
  }

  const { merged, localChanged, remoteChanged } = mergeSnapshots(local, remote);
  if (localChanged) {
    await applySnapshotToLocalDb(merged);
  }
  if (remoteChanged) {
    await updateSyncFile(accessToken, fileId, merged);
  }

  return {
    syncedAt: new Date().toISOString(),
    pulledChanges: localChanged,
    pushedChanges: remoteChanged,
  };
}
