import { isTauriRuntime } from './backupService';
import { LocalStorageRepository } from './localStorageRepository';
import type { MomentumRepository } from './repository';
import { SqliteRepository } from './sqliteRepository';

export * from './types';
export * from './validation';
export * from './backupService';
export * from './migrations';
export * from './seed';
export type { MomentumRepository } from './repository';
export { LocalStorageRepository } from './localStorageRepository';
export { SqliteRepository } from './sqliteRepository';

export async function createRepository(): Promise<{
  repository: MomentumRepository;
  fallbackNotice: string | null;
}> {
  if (isTauriRuntime()) {
    try {
      const sqlite = new SqliteRepository();
      await sqlite.init();
      return { repository: sqlite, fallbackNotice: null };
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to open SQLite database.';
      const local = new LocalStorageRepository();
      await local.init();
      return {
        repository: local,
        fallbackNotice: `SQLite initialization failed (${message}). Using browser local storage fallback for this session.`,
      };
    }
  }

  const local = new LocalStorageRepository();
  await local.init();
  return { repository: local, fallbackNotice: null };
}
