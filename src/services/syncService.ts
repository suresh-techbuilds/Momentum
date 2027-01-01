import type { MomentumRepository } from '@/database/repository';
import type { DatabaseSnapshot } from '@/database/types';
import { isSupabaseConfigured, restoreSession } from '@/services/supabaseClient';

const SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL ?? '').replace(/\/$/, '');
const SUPABASE_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY ?? '';
const REVISION_PREFIX = 'momentum.cloud.revision.';
const HASH_PREFIX = 'momentum.cloud.snapshot-hash.';
const POLL_INTERVAL_MS = 30_000;
const PUSH_DEBOUNCE_MS = 1_000;

interface RemoteWorkspace {
  revision: string;
  payload: DatabaseSnapshot;
}

interface SyncController {
  stop: () => void;
}

const controllers = new Map<string, SyncController>();

const MUTATING_METHODS = new Set([
  'upsertCategory', 'upsertGoal', 'deleteGoal', 'upsertMilestone', 'deleteMilestone',
  'upsertTask', 'deleteTask', 'upsertSubtask', 'deleteSubtask', 'upsertSchedule',
  'deleteSchedule', 'upsertReminder', 'deleteReminder', 'updateReminderDelivery',
  'insertCompletion', 'upsertFocusSession', 'deleteFocusSession', 'setSetting',
  'insertActivity', 'importSnapshot',
]);

function emit(name: string, detail?: Record<string, unknown>) {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(name, { detail }));
  }
}

function revisionKey(userId: string) { return `${REVISION_PREFIX}${userId}`; }
function hashKey(userId: string) { return `${HASH_PREFIX}${userId}`; }

async function getToken(userId: string): Promise<string> {
  const session = await restoreSession();
  if (!session || session.user.id !== userId) {
    throw new Error('Your MOMENTUM account session is unavailable. Sign in again to resume cloud sync.');
  }
  return session.access_token;
}

function workspaceUrl(userId: string, revision?: string) {
  const url = new URL(`${SUPABASE_URL}/rest/v1/momentum_workspaces`);
  url.searchParams.set('select', 'revision,payload');
  url.searchParams.set('user_id', `eq.${userId}`);
  if (revision) url.searchParams.set('revision', `eq.${revision}`);
  return url.toString();
}

async function requestRows(userId: string): Promise<RemoteWorkspace | null> {
  const token = await getToken(userId);
  const response = await fetch(workspaceUrl(userId) + '&limit=1', {
    headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${token}` },
  });
  if (!response.ok) throw new Error(`Cloud workspace read failed (${response.status}).`);
  const rows = await response.json() as RemoteWorkspace[];
  return rows[0] ?? null;
}

async function fingerprint(snapshot: DatabaseSnapshot): Promise<string> {
  const bytes = new TextEncoder().encode(JSON.stringify(snapshot));
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest)).map((value) => value.toString(16).padStart(2, '0')).join('');
}

function hasUserContent(snapshot: DatabaseSnapshot): boolean {
  return snapshot.tasks.length > 0
    || snapshot.completions.length > 0
    || snapshot.focusSessions.length > 0
    || snapshot.activityHistory.some((entry) => entry.entityType !== 'system');
}

function saveSyncMarkers(userId: string, revision: string, hash: string) {
  localStorage.setItem(revisionKey(userId), revision);
  localStorage.setItem(hashKey(userId), hash);
}

async function writeNewWorkspace(userId: string, snapshot: DatabaseSnapshot): Promise<string> {
  const token = await getToken(userId);
  const revision = crypto.randomUUID();
  const response = await fetch(`${SUPABASE_URL}/rest/v1/momentum_workspaces`, {
    method: 'POST',
    headers: {
      apikey: SUPABASE_KEY,
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      Prefer: 'return=representation',
    },
    body: JSON.stringify({ user_id: userId, payload: snapshot, revision }),
  });
  if (!response.ok) throw new Error(`Cloud workspace create failed (${response.status}).`);
  const rows = await response.json() as RemoteWorkspace[];
  if (!rows[0]?.revision) throw new Error('Supabase did not confirm the new workspace revision.');
  return rows[0].revision;
}

async function updateWorkspace(
  userId: string,
  expectedRevision: string,
  snapshot: DatabaseSnapshot,
): Promise<string> {
  const token = await getToken(userId);
  const nextRevision = crypto.randomUUID();
  const response = await fetch(workspaceUrl(userId, expectedRevision), {
    method: 'PATCH',
    headers: {
      apikey: SUPABASE_KEY,
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      Prefer: 'return=representation',
    },
    body: JSON.stringify({ payload: snapshot, revision: nextRevision }),
  });
  if (!response.ok) throw new Error(`Cloud workspace update failed (${response.status}).`);
  const rows = await response.json() as RemoteWorkspace[];
  if (!rows[0]?.revision) {
    throw new Error('Cloud workspace changed on another device. Local changes were kept; sync paused to prevent overwriting newer data.');
  }
  return rows[0].revision;
}

export async function startCloudSync(repository: MomentumRepository, userId: string): Promise<MomentumRepository> {
  if (!userId || !isSupabaseConfigured()) return repository;
  controllers.get(userId)?.stop();

  let stopped = false;
  let busy = false;
  let dirty = false;
  let blocked = false;
  let debounce: ReturnType<typeof setTimeout> | undefined;
  let poller: ReturnType<typeof setInterval> | undefined;
  let lastRevision = localStorage.getItem(revisionKey(userId));
  let lastHash = localStorage.getItem(hashKey(userId));

  const conflict = (message: string) => {
    blocked = true;
    emit('momentum:sync-conflict', { message });
  };

  const pushLocal = async () => {
    if (stopped || busy || blocked || !dirty) return;
    busy = true;
    try {
      const snapshot = await repository.exportSnapshot();
      const remote = await requestRows(userId);
      let revision: string;
      if (lastRevision) {
        if (!remote || remote.revision !== lastRevision) {
          conflict('A newer cloud workspace exists. Your local data is safe on this device; automatic sync is paused to avoid overwriting it.');
          return;
        }
        revision = await updateWorkspace(userId, lastRevision, snapshot);
      } else {
        if (remote) {
          conflict('A cloud workspace already exists and this device has local changes. No data was overwritten; export a backup before resolving the conflict.');
          return;
        }
        revision = await writeNewWorkspace(userId, snapshot);
      }
      lastRevision = revision;
      lastHash = await fingerprint(snapshot);
      saveSyncMarkers(userId, revision, lastHash);
      dirty = false;
      emit('momentum:sync-status', { status: 'synced', updatedAt: new Date().toISOString() });
    } catch (error) {
      emit('momentum:sync-error', {
        message: error instanceof Error ? error.message : 'Cloud sync is temporarily unavailable.',
      });
    } finally {
      busy = false;
      if (dirty && !blocked && !stopped) schedulePush();
    }
  };

  const schedulePush = () => {
    if (stopped || blocked) return;
    if (debounce) clearTimeout(debounce);
    debounce = setTimeout(() => { void pushLocal(); }, PUSH_DEBOUNCE_MS);
  };

  const pullIfUnchanged = async () => {
    if (stopped || busy || dirty || blocked) return;
    try {
      const remote = await requestRows(userId);
      if (!remote) {
        if (lastRevision) conflict('The cloud workspace is no longer available. Local data remains on this device; automatic sync is paused.');
        return;
      }
      if (remote.revision === lastRevision) return;
      const localSnapshot = await repository.exportSnapshot();
      const localHash = await fingerprint(localSnapshot);
      if (!lastHash || localHash !== lastHash) {
        conflict('This device has unsynced local changes and another device has updated the cloud workspace. Local data was kept; automatic sync is paused.');
        return;
      }
      await repository.importSnapshot(remote.payload);
      lastRevision = remote.revision;
      lastHash = await fingerprint(remote.payload);
      saveSyncMarkers(userId, lastRevision, lastHash);
      emit('momentum:cloud-data-updated');
      emit('momentum:sync-status', { status: 'synced', updatedAt: new Date().toISOString() });
    } catch (error) {
      emit('momentum:sync-error', {
        message: error instanceof Error ? error.message : 'Could not check for cloud updates.',
      });
    }
  };

  try {
    const localSnapshot = await repository.exportSnapshot();
    const localHash = await fingerprint(localSnapshot);
    const remote = await requestRows(userId);

    if (!remote) {
      if (lastRevision) {
        conflict('The cloud workspace could not be found. Local data remains available; automatic sync is paused.');
      } else {
        dirty = true;
        schedulePush();
      }
    } else if (lastRevision && lastHash) {
      if (remote.revision === lastRevision) {
        if (localHash !== lastHash) {
          dirty = true;
          schedulePush();
        }
      } else if (localHash === lastHash) {
        await repository.importSnapshot(remote.payload);
        lastRevision = remote.revision;
        lastHash = await fingerprint(remote.payload);
        saveSyncMarkers(userId, lastRevision, lastHash);
        emit('momentum:cloud-data-updated');
      } else {
        conflict('This device has local changes while the cloud workspace has also changed. No data was overwritten; automatic sync is paused.');
      }
    } else if (!hasUserContent(localSnapshot)) {
      await repository.importSnapshot(remote.payload);
      lastRevision = remote.revision;
      lastHash = await fingerprint(remote.payload);
      saveSyncMarkers(userId, lastRevision, lastHash);
      emit('momentum:cloud-data-updated');
    } else {
      conflict('A cloud workspace already exists and this device contains local data. No data was overwritten; export a backup before resolving the conflict.');
    }
  } catch (error) {
    dirty = true;
    emit('momentum:sync-error', {
      message: error instanceof Error ? error.message : 'Cloud sync could not start. Local workspace remains available.',
    });
    schedulePush();
  }

  poller = setInterval(() => { void pullIfUnchanged(); }, POLL_INTERVAL_MS);
  const stop = () => {
    stopped = true;
    if (debounce) clearTimeout(debounce);
    if (poller) clearInterval(poller);
  };
  controllers.set(userId, { stop });

  return new Proxy(repository, {
    get(target, property) {
      const value = Reflect.get(target, property, target) as unknown;
      if (typeof value !== 'function') return value;
      if (MUTATING_METHODS.has(String(property))) {
        return async (...args: unknown[]) => {
          const result = await (value as (...values: unknown[]) => Promise<unknown>).apply(target, args);
          dirty = true;
          schedulePush();
          return result;
        };
      }
      return (value as (...args: unknown[]) => unknown).bind(target);
    },
  });
}

export function stopCloudSync(userId: string): void {
  controllers.get(userId)?.stop();
  controllers.delete(userId);
}
