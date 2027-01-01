import { isTauriRuntime } from './backupService';
import { LocalStorageRepository } from './localStorageRepository';
import type { MomentumRepository } from './repository';
import { SqliteRepository } from './sqliteRepository';
import { migrateLegacyWorkspace } from './legacyWorkspaceMigration';
import { startCloudSync } from '@/services/syncService';

export * from './types';
export * from './validation';
export * from './backupService';
export * from './migrations';
export * from './seed';
export * from './legacyWorkspaceMigration';
export type { MomentumRepository } from './repository';
export { LocalStorageRepository } from './localStorageRepository';
export { SqliteRepository } from './sqliteRepository';

async function prepareAccountRepository(
  repository: MomentumRepository,
  userId: string,
  legacyRepository: MomentumRepository,
): Promise<string | null> {
  await repository.init();
  await legacyRepository.init();
  const migration = await migrateLegacyWorkspace(legacyRepository, repository, userId);
  return migration.notice;
}

async function createLegacyRepository(): Promise<MomentumRepository> {
  if (isTauriRuntime()) {
    try {
      const legacySqlite = new SqliteRepository();
      await legacySqlite.init();
      return legacySqlite;
    } catch {
      // A browser-storage legacy workspace may exist if this installation
      // previously ran in the web runtime. Keep it available as a fallback.
    }
  }
  const legacyLocal = new LocalStorageRepository();
  await legacyLocal.init();
  return legacyLocal;
}

export async function createRepository(userId?: string): Promise<{
  repository: MomentumRepository;
  fallbackNotice: string | null;
}> {
  if (isTauriRuntime()) {
    let sqlite: SqliteRepository;
    try {
      const sqliteName = userId ? `sqlite:momentum-${userId.replace(/[^a-zA-Z0-9_-]/g, '')}.db` : undefined;
      sqlite = new SqliteRepository(sqliteName);
      await sqlite.init();
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to open SQLite database.';
      const local = new LocalStorageRepository(userId ? `momentum_local_db_v1_${userId}` : undefined);
      await local.init();
      const migrationNotice = userId
        ? await prepareAccountRepository(local, userId, await createLegacyRepository())
        : null;
      const synced = userId ? await startCloudSync(local, userId) : local;
      return {
        repository: synced,
        fallbackNotice: [
          `SQLite initialization failed (${message}). Using browser local storage fallback for this session.`,
          migrationNotice,
        ].filter(Boolean).join(' '),
      };
    }

    const migrationNotice = userId
      ? await prepareAccountRepository(sqlite, userId, await createLegacyRepository())
      : null;
    const synced = userId ? await startCloudSync(sqlite, userId) : sqlite;
    return { repository: synced, fallbackNotice: migrationNotice };
  }

  const local = new LocalStorageRepository(userId ? `momentum_local_db_v1_${userId}` : undefined);
  await local.init();
  const migrationNotice = userId
    ? await prepareAccountRepository(local, userId, new LocalStorageRepository())
    : null;
  const synced = userId ? await startCloudSync(local, userId) : local;
  return { repository: synced, fallbackNotice: migrationNotice };
}
