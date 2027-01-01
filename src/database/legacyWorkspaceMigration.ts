import type { MomentumRepository } from './repository';
import type { DatabaseSnapshot } from './types';
import { hasUserContent } from '@/services/syncService';

const LEGACY_OWNER_KEY = 'momentum.legacy-workspace.owner.v1';

export type LegacyMigrationStatus =
  | 'empty'
  | 'migrated'
  | 'already-migrated'
  | 'owned-by-another-account'
  | 'conflict';

export interface LegacyMigrationResult {
  status: LegacyMigrationStatus;
  notice: string | null;
}

function sameWorkspace(left: DatabaseSnapshot, right: DatabaseSnapshot): boolean {
  const normalize = (snapshot: DatabaseSnapshot) => JSON.stringify({
    ...snapshot,
    exportedAt: '',
  });
  return normalize(left) === normalize(right);
}

/**
 * Copy the pre-account workspace into the signed-in account's isolated store.
 * The original is deliberately retained as a recovery copy. Never overwrite
 * either side when both contain different user data.
 */
export async function migrateLegacyWorkspace(
  legacyRepository: MomentumRepository,
  accountRepository: MomentumRepository,
  userId: string,
): Promise<LegacyMigrationResult> {
  if (typeof window === 'undefined' || !userId) {
    return { status: 'empty', notice: null };
  }

  const owner = window.localStorage.getItem(LEGACY_OWNER_KEY);
  if (owner && owner !== userId) {
    return {
      status: 'owned-by-another-account',
      notice: 'The older local workspace on this device is associated with another MOMENTUM account. It was left untouched and was not copied into this account.',
    };
  }
  if (owner === userId) {
    return { status: 'already-migrated', notice: null };
  }

  const legacySnapshot = await legacyRepository.exportSnapshot();
  if (!hasUserContent(legacySnapshot)) {
    return { status: 'empty', notice: null };
  }

  const accountSnapshot = await accountRepository.exportSnapshot();
  if (hasUserContent(accountSnapshot)) {
    if (sameWorkspace(legacySnapshot, accountSnapshot)) {
      try { window.localStorage.setItem(LEGACY_OWNER_KEY, userId); } catch { /* The data is already safely present. */ }
      return { status: 'already-migrated', notice: null };
    }
    return {
      status: 'conflict',
      notice: 'Both the older local workspace and this account workspace contain data. Neither was overwritten. Export a backup from each workspace before combining or choosing the data to keep.',
    };
  }

  await accountRepository.importSnapshot(legacySnapshot);
  const copiedSnapshot = await accountRepository.exportSnapshot();
  if (!sameWorkspace(legacySnapshot, copiedSnapshot)) {
    throw new Error('Existing MOMENTUM workspace migration could not be verified. The original local workspace has been preserved; sign-in is paused to protect your data.');
  }

  try { window.localStorage.setItem(LEGACY_OWNER_KEY, userId); } catch { /* Equality verification prevents a repeat overwrite if storage is unavailable. */ }
  return {
    status: 'migrated',
    notice: 'Your existing local MOMENTUM workspace was copied into this account. The original local data was kept as a recovery copy.',
  };
}
