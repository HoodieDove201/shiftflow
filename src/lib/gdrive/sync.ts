import { applySnapshotToLocalDb, exportLocalSnapshot } from '../../db/database';
import type { SyncRecord, SyncSnapshot } from '../../types/models';
import { fetchWithTimeout } from './http';

const SYNC_FILE_NAME = 'shiftflow-sync.json';
const DRIVE_FILES_API = 'https://www.googleapis.com/drive/v3/files';
const DRIVE_UPLOAD_API = 'https://www.googleapis.com/upload/drive/v3/files';

interface DriveFileMeta {
  id: string;
  name?: string;
  modifiedTime?: string;
}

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

  const localCalendarId = local.googleCalendarId?.trim() || null;
  const remoteCalendarId = remote.googleCalendarId?.trim() || null;
  const mergedCalendarId = localCalendarId || remoteCalendarId || null;

  const localChanged =
    jobsRes.localChanged ||
    templatesRes.localChanged ||
    entriesRes.localChanged ||
    notesRes.localChanged ||
    presetsRes.localChanged ||
    (!localCalendarId && Boolean(mergedCalendarId));

  const remoteChanged =
    jobsRes.remoteChanged ||
    templatesRes.remoteChanged ||
    entriesRes.remoteChanged ||
    notesRes.remoteChanged ||
    presetsRes.remoteChanged ||
    (!remoteCalendarId && Boolean(mergedCalendarId));

  return {
    merged: {
      schemaVersion: 1,
      updatedAt: new Date().toISOString(),
      googleCalendarId: mergedCalendarId,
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

async function formatDriveError(res: Response, label: string): Promise<string> {
  try {
    const raw = await res.text();
    if (raw) {
      const parsed = JSON.parse(raw) as { error?: { message?: string } };
      if (parsed?.error?.message) {
        return `${label} (${res.status}): ${parsed.error.message}`;
      }
    }
  } catch {
    // Ignore parse errors
  }
  return `${label} (${res.status}).`;
}

async function listSyncFiles(accessToken: string): Promise<DriveFileMeta[]> {
  const params = new URLSearchParams({
    spaces: 'appDataFolder',
    q: `name='${SYNC_FILE_NAME}' and trashed=false`,
    fields: 'files(id, name, modifiedTime)',
    pageSize: '25',
  });

  const res = await fetchWithTimeout(
    `${DRIVE_FILES_API}?${params.toString()}`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    },
    12_000,
    'Google Drive lookup'
  );

  if (res.status === 401) {
    throw new Error('AUTH_EXPIRED');
  }
  if (!res.ok) {
    throw new Error(await formatDriveError(res, 'Google Drive lookup failed'));
  }

  const data = (await res.json()) as { files?: DriveFileMeta[] };
  const files = data.files ?? [];
  return files.slice().sort((a, b) => {
    const tsB = b.modifiedTime ? Date.parse(b.modifiedTime) || 0 : 0;
    const tsA = a.modifiedTime ? Date.parse(a.modifiedTime) || 0 : 0;
    return tsB - tsA;
  });
}

async function downloadSyncFile(
  accessToken: string,
  fileId: string
): Promise<SyncSnapshot | null> {
  const res = await fetchWithTimeout(
    `${DRIVE_FILES_API}/${encodeURIComponent(fileId)}?alt=media`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    },
    12_000,
    'Google Drive download'
  );
  if (res.status === 401) throw new Error('AUTH_EXPIRED');
  if (!res.ok) {
    throw new Error(await formatDriveError(res, 'Google Drive download failed'));
  }

  const text = await res.text();
  if (!text.trim()) return null;
  try {
    return JSON.parse(text) as SyncSnapshot;
  } catch {
    return null;
  }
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
  if (!res.ok) {
    throw new Error(await formatDriveError(res, 'Google Drive upload failed'));
  }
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
  if (!res.ok) {
    throw new Error(await formatDriveError(res, 'Google Drive update failed'));
  }
}

async function deleteDuplicateSyncFile(accessToken: string, fileId: string): Promise<void> {
  try {
    await fetchWithTimeout(
      `${DRIVE_FILES_API}/${encodeURIComponent(fileId)}`,
      {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${accessToken}` },
      },
      8_000,
      'Google Drive cleanup',
      1
    );
  } catch {
    // Best-effort cleanup of duplicate appDataFolder files
  }
}

export async function syncWithGoogleDrive(accessToken: string): Promise<{
  syncedAt: string;
  pulledChanges: boolean;
  pushedChanges: boolean;
}> {
  const local = await exportLocalSnapshot();
  const files = await listSyncFiles(accessToken);

  if (files.length === 0) {
    await createSyncFile(accessToken, local);
    return { syncedAt: new Date().toISOString(), pulledChanges: false, pushedChanges: true };
  }

  const primaryFileId = files[0].id;
  const duplicateFiles = files.slice(1);
  const downloadedSnapshots = await Promise.all(
    files.map((file) => downloadSyncFile(accessToken, file.id))
  );

  const validRemoteSnapshots = downloadedSnapshots.filter(
    (snap): snap is SyncSnapshot => snap !== null && typeof snap === 'object'
  );

  if (validRemoteSnapshots.length === 0) {
    await updateSyncFile(accessToken, primaryFileId, local);
    if (duplicateFiles.length > 0) {
      await Promise.all(
        duplicateFiles.map((dup) => deleteDuplicateSyncFile(accessToken, dup.id))
      );
    }
    return { syncedAt: new Date().toISOString(), pulledChanges: false, pushedChanges: true };
  }

  let combinedRemote = validRemoteSnapshots[0];
  let consolidatedAcrossDuplicates = false;
  for (let i = 1; i < validRemoteSnapshots.length; i += 1) {
    const step = mergeSnapshots(combinedRemote, validRemoteSnapshots[i]);
    combinedRemote = step.merged;
    if (step.localChanged || step.remoteChanged) {
      consolidatedAcrossDuplicates = true;
    }
  }

  const { merged, localChanged, remoteChanged } = mergeSnapshots(local, combinedRemote);
  if (localChanged) {
    await applySnapshotToLocalDb(merged);
  }

  const shouldPush =
    remoteChanged || consolidatedAcrossDuplicates || downloadedSnapshots[0] === null;
  if (shouldPush) {
    await updateSyncFile(accessToken, primaryFileId, merged);
  }

  if (duplicateFiles.length > 0) {
    await Promise.all(
      duplicateFiles.map((dup) => deleteDuplicateSyncFile(accessToken, dup.id))
    );
  }

  return {
    syncedAt: new Date().toISOString(),
    pulledChanges: localChanged,
    pushedChanges: shouldPush,
  };
}
