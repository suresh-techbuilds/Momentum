import type { MomentumRepository } from '@/database/repository';
import type { DatabaseSnapshot } from '@/database/types';
import { DEFAULT_APP_SETTINGS, buildSeedCategories, buildSeedGoalsAndMilestones, buildSeedSchedules, settingsToEntries } from '@/database/seed';
import { isSupabaseConfigured, restoreSession } from '@/services/supabaseClient';

const SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL ?? '').replace(/\/$/, '');
const SUPABASE_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY ?? '';
const REVISION_PREFIX = 'momentum.cloud.revision.';
const HASH_PREFIX = 'momentum.cloud.snapshot-hash.';
const NOTICE_PREFIX = 'momentum.cloud.notice.';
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
function noticeKey(userId: string) { return `${NOTICE_PREFIX}${userId}`; }

export function getCloudSyncNotice(userId: string): { type: 'error' | 'conflict'; message: string } | null {
  try {
    const raw = localStorage.getItem(noticeKey(userId));
    return raw ? JSON.parse(raw) as { type: 'error' | 'conflict'; message: string } : null;
  } catch { return null; }
}

function emitNotice(userId: string, type: 'error' | 'conflict', message: string) {
  localStorage.setItem(noticeKey(userId), JSON.stringify({ type, message }));
  emit(type === 'conflict' ? 'momentum:sync-conflict' : 'momentum:sync-error', { message });
}

function clearNotice(userId: string) { localStorage.removeItem(noticeKey(userId)); }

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
  const byId = <T extends { id: string }>(items: T[]) => [...items].sort((a, b) => a.id.localeCompare(b.id));
  const stable = {
    ...snapshot,
    exportedAt: '',
    categories: byId(snapshot.categories), goals: byId(snapshot.goals), milestones: byId(snapshot.milestones),
    tasks: byId(snapshot.tasks), subtasks: byId(snapshot.subtasks), schedules: byId(snapshot.schedules),
    reminders: byId(snapshot.reminders), completions: byId(snapshot.completions),
    focusSessions: byId(snapshot.focusSessions), activityHistory: byId(snapshot.activityHistory),
    settings: [...snapshot.settings].sort((a, b) => a.key.localeCompare(b.key)),
  };
  const bytes = new TextEncoder().encode(JSON.stringify(stable));
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest)).map((value) => value.toString(16).padStart(2, '0')).join('');
}

function sameSeedRecords<T extends { id: string }>(actual: T[], seed: T[], ignoredFields: string[]): boolean {
  if (actual.length !== seed.length) return false;
  const actualById = new Map(actual.map((item) => [item.id, item]));
  return seed.every((seedItem) => {
    const actualItem = actualById.get(seedItem.id);
    if (!actualItem) return false;
    const comparable = (item: T) => Object.fromEntries(
      Object.entries(item).filter(([key]) => !ignoredFields.includes(key)),
    );
    return JSON.stringify(comparable(actualItem)) === JSON.stringify(comparable(seedItem));
  });
}

/**
 * Detect workspace data beyond the built-in starter content. A fresh install
 * already has starter goals, categories and schedules; those defaults must
 * not prevent it from pulling an existing cloud workspace.
 */
export function hasUserContent(snapshot: DatabaseSnapshot): boolean {
  const seedTime = '2000-01-01T00:00:00.000Z';
  const seedGoals = buildSeedGoalsAndMilestones(seedTime);
  const seedSettings = settingsToEntries(DEFAULT_APP_SETTINGS, seedTime);
  const hasCustomOrChangedSeedData =
    !sameSeedRecords(snapshot.categories, buildSeedCategories(seedTime), ['createdAt'])
    || !sameSeedRecords(snapshot.goals, seedGoals.goals, ['createdAt', 'updatedAt'])
    || !sameSeedRecords(snapshot.milestones, seedGoals.milestones, ['createdAt'])
    || !sameSeedRecords(snapshot.schedules, buildSeedSchedules(seedTime), ['createdAt', 'updatedAt'])
    || snapshot.settings.length !== seedSettings.length
    || seedSettings.some((setting) => {
      const actual = snapshot.settings.find((item) => item.key === setting.key);
      return !actual || actual.value !== setting.value;
    });

  return hasCustomOrChangedSeedData
    || snapshot.tasks.length > 0
    || snapshot.subtasks.length > 0
    || snapshot.reminders.length > 0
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
  let mutationVersion = 0;
  let debounce: ReturnType<typeof setTimeout> | undefined;
  let poller: ReturnType<typeof setInterval> | undefined;
  let lastRevision = localStorage.getItem(revisionKey(userId));
  let lastHash = localStorage.getItem(hashKey(userId));

  const conflict = (message: string) => {
    blocked = true;
    emitNotice(userId, 'conflict', message);
  };

  const pushLocal = async () => {
    if (stopped || busy || blocked || !dirty) return;
    busy = true;
    const versionAtStart = mutationVersion;
    let failed = false;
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
      if (mutationVersion === versionAtStart) dirty = false;
      clearNotice(userId);
      emit('momentum:sync-status', { status: 'synced', updatedAt: new Date().toISOString() });
    } catch (error) {
      failed = true;
      emitNotice(userId, 'error', error instanceof Error ? error.message : 'Cloud sync is temporarily unavailable.');
    } finally {
      busy = false;
      if (dirty && !blocked && !stopped) schedulePush(failed ? POLL_INTERVAL_MS : PUSH_DEBOUNCE_MS);
    }
  };

  const schedulePush = (delay = PUSH_DEBOUNCE_MS) => {
    if (stopped || blocked) return;
    if (debounce) clearTimeout(debounce);
    debounce = setTimeout(() => { void pushLocal(); }, delay);
  };

  const pullIfUnchanged = async () => {
    if (stopped || busy || dirty || blocked) return;
    busy = true;
    const versionAtStart = mutationVersion;
    try {
      const remote = await requestRows(userId);
      if (!remote) {
        if (lastRevision) conflict('The cloud workspace is no longer available. Local data remains on this device; automatic sync is paused.');
        return;
      }
      if (remote.revision === lastRevision) return;
      const localSnapshot = await repository.exportSnapshot();
      const localHash = await fingerprint(localSnapshot);
      if (mutationVersion !== versionAtStart || !lastHash || localHash !== lastHash) {
        conflict('This device has unsynced local changes and another device has updated the cloud workspace. Local data was kept; automatic sync is paused.');
        return;
      }
      await repository.importSnapshot(remote.payload);
      lastRevision = remote.revision;
      lastHash = await fingerprint(await repository.exportSnapshot());
      saveSyncMarkers(userId, lastRevision, lastHash);
      clearNotice(userId);
      emit('momentum:cloud-data-updated');
      emit('momentum:sync-status', { status: 'synced', updatedAt: new Date().toISOString() });
    } catch (error) {
      emitNotice(userId, 'error', error instanceof Error ? error.message : 'Could not check for cloud updates.');
    } finally {
      busy = false;
      if (dirty && !blocked && !stopped) schedulePush();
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
        lastHash = await fingerprint(await repository.exportSnapshot());
        saveSyncMarkers(userId, lastRevision, lastHash);
        clearNotice(userId);
        emit('momentum:cloud-data-updated');
      } else {
        conflict('This device has local changes while the cloud workspace has also changed. No data was overwritten; automatic sync is paused.');
      }
    } else if (!hasUserContent(localSnapshot)) {
      await repository.importSnapshot(remote.payload);
      lastRevision = remote.revision;
      lastHash = await fingerprint(await repository.exportSnapshot());
      saveSyncMarkers(userId, lastRevision, lastHash);
      clearNotice(userId);
      emit('momentum:cloud-data-updated');
    } else {
      conflict('A cloud workspace already exists and this device contains local data. No data was overwritten; export a backup before resolving the conflict.');
    }
  } catch (error) {
    dirty = true;
    emitNotice(userId, 'error', error instanceof Error ? error.message : 'Cloud sync could not start. Local workspace remains available.');
    schedulePush(POLL_INTERVAL_MS);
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
          mutationVersion += 1;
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
