import schemaSql from './schema.sql?raw';

export const CURRENT_SCHEMA_VERSION = 1;

export interface Migration {
  version: number;
  name: string;
  statements: string[];
}

export function splitSqlStatements(sql: string): string[] {
  const withoutComments = sql
    .split(/\r?\n/)
    .map((line) => {
      const trimmed = line.trim();
      return trimmed.startsWith('--') ? '' : line;
    })
    .join('\n');

  return withoutComments
    .split(';')
    .map((stmt) => stmt.trim())
    .filter((stmt) => stmt.length > 0);
}

export const MIGRATIONS: Migration[] = [
  {
    version: 1,
    name: 'initial_momentum_schema',
    statements: splitSqlStatements(schemaSql),
  },
];

export interface SqlExecutor {
  execute(query: string, bindValues?: unknown[]): Promise<unknown>;
  select<T>(query: string, bindValues?: unknown[]): Promise<T[]>;
}

export async function runMigrations(db: SqlExecutor): Promise<number> {
  await db.execute('PRAGMA foreign_keys = ON');
  await db.execute(
    'CREATE TABLE IF NOT EXISTS schema_migrations (version INTEGER PRIMARY KEY, name TEXT NOT NULL, applied_at TEXT NOT NULL)'
  );

  const applied = await db.select<{ version: number }>('SELECT version FROM schema_migrations');
  const appliedSet = new Set(applied.map((row) => row.version));

  for (const migration of MIGRATIONS) {
    if (appliedSet.has(migration.version)) {
      continue;
    }
    for (const statement of migration.statements) {
      await db.execute(statement);
    }
    await db.execute(
      'INSERT OR IGNORE INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)',
      [migration.version, migration.name, new Date().toISOString()]
    );
  }

  return CURRENT_SCHEMA_VERSION;
}
