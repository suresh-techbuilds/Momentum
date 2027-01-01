import { isTauriRuntime } from './backupService';
import { LocalStorageRepository } from './localStorageRepository';
import type { MomentumRepository } from './repository';
import { SqliteRepository } from './sqliteRepository';
import { startCloudSync } from '@/services/syncService';

export * from './types';
export * from './validation';
export * from './backupService';
export * from './migrations';
export * from './seed';
export type { MomentumRepository } from './repository';
export { LocalStorageRepository } from './localStorageRepository';
export { SqliteRepository } from './sqliteRepository';

export async function createRepository(userId?: string): Promise<{
  repository: MomentumRepository;
  fallbackNotice: string | null;
}> {
  if (isTauriRuntime()) {
    try {
      const sqliteName = userId ? `sqlite:momentum-${userId.replace(/[^a-zA-Z0-9_-]/g, '')}.db` : undefined;
      const sqlite = new SqliteRepository(sqliteName);
      await sqlite.init();
      const synced = userId ? await startCloudSync(sqlite, userId) : sqlite;
      return { repository: synced, fallbackNotice: null };
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to open SQLite database.';
      const local = new LocalStorageRepository(userId ? `momentum_local_db_v1_${userId}` : undefined);
      await local.init();
      const synced = userId ? await startCloudSync(local, userId) : local;
      return {
        repository: synced,
        fallbackNotice: `SQLite initialization failed (${message}). Using browser local storage fallback for this session.`,
      };
    }
  }

  const local = new LocalStorageRepository(userId ? `momentum_local_db_v1_${userId}` : undefined);
  await local.init();
  const synced = userId ? await startCloudSync(local, userId) : local;
  return { repository: synced, fallbackNotice: null };
}
