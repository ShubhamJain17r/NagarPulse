import fs from 'node:fs';
import path from 'node:path';
import { Pool } from 'pg';
import { PGlite } from '@electric-sql/pglite';

export interface QueryResult<T = Record<string, unknown>> {
  rows: T[];
  rowCount: number;
}

export interface DbExecutor {
  query<T = Record<string, unknown>>(
    sql: string,
    params?: unknown[]
  ): Promise<QueryResult<T>>;
}

export interface DbClient extends DbExecutor {
  transaction<T>(fn: (tx: DbExecutor) => Promise<T>): Promise<T>;
  exec(sql: string): Promise<void>;
  close(): Promise<void>;
  readonly dialect: 'postgres-pg' | 'postgres-pglite';
}

interface GlobalDbState {
  dbPromise?: Promise<DbClient>;
  initPromise?: Promise<void>;
}

declare global {
  var __nagarpulseDb: GlobalDbState | undefined;
}

function getGlobalDbState(): GlobalDbState {
  if (!globalThis.__nagarpulseDb) {
    globalThis.__nagarpulseDb = {};
  }
  return globalThis.__nagarpulseDb;
}

function shouldUseSsl(connectionString: string): boolean {
  try {
    const parsed = new URL(connectionString);
    const host = parsed.hostname.toLowerCase();
    return host !== 'localhost' && host !== '127.0.0.1' && host !== '::1';
  } catch {
    return false;
  }
}

function resolvePgliteDataDir(): string {
  const configured = process.env.PGLITE_DATA_DIR?.trim();
  if (configured === 'memory://') {
    return 'memory://';
  }
  if (process.env.VITEST || process.env.NODE_ENV === 'test') {
    return configured || 'memory://';
  }
  return configured || path.resolve(process.cwd(), '.data', 'pglite');
}

function createPgClient(connectionString: string): DbClient {
  const pool = new Pool({
    connectionString,
    max: 10,
    ssl: shouldUseSsl(connectionString) ? { rejectUnauthorized: false } : undefined,
  });

  return {
    dialect: 'postgres-pg',
    async query<T = Record<string, unknown>>(
      sql: string,
      params: unknown[] = []
    ): Promise<QueryResult<T>> {
      const res = await pool.query(sql, params);
      return {
        rows: res.rows as T[],
        rowCount: res.rowCount ?? res.rows.length,
      };
    },
    async transaction<T>(fn: (tx: DbExecutor) => Promise<T>): Promise<T> {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const txExecutor: DbExecutor = {
          async query<R = Record<string, unknown>>(
            sql: string,
            params: unknown[] = []
          ): Promise<QueryResult<R>> {
            const res = await client.query(sql, params);
            return {
              rows: res.rows as R[],
              rowCount: res.rowCount ?? res.rows.length,
            };
          },
        };
        const result = await fn(txExecutor);
        await client.query('COMMIT');
        return result;
      } catch (err) {
        try {
          await client.query('ROLLBACK');
        } catch {
          // Ignore rollback error if connection already aborted
        }
        throw err;
      } finally {
        client.release();
      }
    },
    async exec(sql: string): Promise<void> {
      await pool.query(sql);
    },
    async close(): Promise<void> {
      await pool.end();
    },
  };
}

async function createPgliteClient(): Promise<DbClient> {
  const dataDir = resolvePgliteDataDir();
  if (dataDir !== 'memory://' && !dataDir.startsWith('idb://')) {
    fs.mkdirSync(dataDir, { recursive: true });
  }

  const pglite = new PGlite(dataDir);
  await pglite.waitReady;

  return {
    dialect: 'postgres-pglite',
    async query<T = Record<string, unknown>>(
      sql: string,
      params: unknown[] = []
    ): Promise<QueryResult<T>> {
      const res = await pglite.query<T>(sql, params);
      const rowCount =
        typeof res.affectedRows === 'number'
          ? res.affectedRows
          : typeof res.rowCount === 'number'
            ? res.rowCount
            : res.rows.length;
      return {
        rows: res.rows,
        rowCount,
      };
    },
    async transaction<T>(fn: (tx: DbExecutor) => Promise<T>): Promise<T> {
      return pglite.transaction(async (tx) => {
        const txExecutor: DbExecutor = {
          async query<R = Record<string, unknown>>(
            sql: string,
            params: unknown[] = []
          ): Promise<QueryResult<R>> {
            const res = await tx.query<R>(sql, params);
            const rowCount =
              typeof res.affectedRows === 'number'
                ? res.affectedRows
                : typeof res.rowCount === 'number'
                  ? res.rowCount
                  : res.rows.length;
            return {
              rows: res.rows,
              rowCount,
            };
          },
        };
        return fn(txExecutor);
      });
    },
    async exec(sql: string): Promise<void> {
      await pglite.exec(sql);
    },
    async close(): Promise<void> {
      if (!pglite.closed) {
        await pglite.close();
      }
    },
  };
}

export async function createDbClient(): Promise<DbClient> {
  const databaseUrl = process.env.DATABASE_URL?.trim();
  if (databaseUrl && databaseUrl.length > 0) {
    return createPgClient(databaseUrl);
  }
  return createPgliteClient();
}

export async function getRawDb(): Promise<DbClient> {
  const state = getGlobalDbState();
  if (!state.dbPromise) {
    state.dbPromise = createDbClient().catch((err) => {
      state.dbPromise = undefined;
      throw err;
    });
  }
  return state.dbPromise;
}

export interface GetDbOptions {
  skipAutoSeed?: boolean;
}

export async function getDb(options: GetDbOptions = {}): Promise<DbClient> {
  const db = await getRawDb();
  const state = getGlobalDbState();

  if (!state.initPromise) {
    state.initPromise = (async () => {
      const { ensureMigrated, listMigrationFiles } = await import('./migrate');
      const skipSeed = options.skipAutoSeed || process.env.AUTO_SEED_DEMO === 'false';

      // Fast-path remote Postgres cold starts with a single probe query
      if (db.dialect === 'postgres-pg' && !process.env.VITEST) {
        try {
          const migrationFiles = await listMigrationFiles();
          const probe = await db.query<{
            migrations_count: number;
            locations_count: number;
          }>(`
            SELECT
              (SELECT COUNT(*)::int FROM schema_migrations) AS migrations_count,
              (SELECT COUNT(*)::int FROM locations) AS locations_count
          `);
          const row = probe.rows[0];
          const migrationsCurrent =
            Number(row?.migrations_count ?? 0) >= migrationFiles.length;
          const seedReady = skipSeed || Number(row?.locations_count ?? 0) > 0;
          if (migrationsCurrent && seedReady) {
            return;
          }
        } catch {
          // Fresh or partially migrated DB — fall through to full idempotent bootstrap
        }
      }

      await ensureMigrated(db);
      if (!skipSeed) {
        const { seedDemoDataIfEmpty } = await import('../data/demo-seed');
        await seedDemoDataIfEmpty(db);
      }
    })().catch((err) => {
      state.initPromise = undefined;
      throw err;
    });
  }

  await state.initPromise;
  return db;
}

export async function closeDb(): Promise<void> {
  const state = globalThis.__nagarpulseDb;
  if (!state) return;

  const dbPromise = state.dbPromise;
  globalThis.__nagarpulseDb = undefined;

  if (dbPromise) {
    try {
      const db = await dbPromise;
      await db.close();
    } catch {
      // Ignore errors from already-failed or already-closed handles
    }
  }
}

export { toCount, toIsoTimestamp, parseJsonColumn } from './normalize';
