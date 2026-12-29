import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  closeDb,
  createDbClient,
  getDb,
  parseJsonColumn,
  toCount,
  toIsoTimestamp,
} from '@/db/client';
import { ensureMigrated } from '@/db/migrate';

describe('DB Layer — Migrations, Singleton, Normalization & Transactions', () => {
  beforeAll(() => {
    process.env.PGLITE_DATA_DIR = 'memory://';
    process.env.AUTO_SEED_DEMO = 'true';
  });

  afterAll(async () => {
    await closeDb();
  });

  it('executes 001_init.sql creating all 7 tables and 6 indexes, and is idempotent', async () => {
    const isolated = await createDbClient();
    try {
      expect(isolated.dialect).toBe('postgres-pglite');

      const firstRun = await ensureMigrated(isolated);
      expect(firstRun.applied).toContain('001_init.sql');

      const secondRun = await ensureMigrated(isolated);
      expect(secondRun.applied).toEqual([]);
      expect(secondRun.skipped).toContain('001_init.sql');

      const tablesRes = await isolated.query<{ tablename: string }>(
        `SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename ASC`
      );
      const tableNames = tablesRes.rows.map((r) => r.tablename);
      expect(tableNames).toEqual([
        'audit_logs',
        'dispatch_runs',
        'incident_clusters',
        'incidents',
        'locations',
        'schema_migrations',
        'vehicles',
      ]);

      const indexesRes = await isolated.query<{ indexname: string }>(
        `SELECT indexname FROM pg_indexes WHERE schemaname = 'public' AND indexname LIKE 'idx_%' ORDER BY indexname ASC`
      );
      const indexNames = indexesRes.rows.map((r) => r.indexname);
      expect(indexNames).toEqual([
        'idx_audit_entity',
        'idx_clusters_city_priority',
        'idx_incidents_city_status',
        'idx_incidents_created_at',
        'idx_incidents_h3_cat',
        'idx_locations_city_type',
      ]);
    } finally {
      await isolated.close();
    }
  });

  it('reuses globalThis.__nagarpulseDb singleton across getDb() calls', async () => {
    await closeDb();
    const db1 = await getDb();
    const db2 = await getDb();
    expect(db1).toBe(db2);
    expect(globalThis.__nagarpulseDb?.dbPromise).toBeDefined();
    expect(globalThis.__nagarpulseDb?.initPromise).toBeDefined();
  });

  it('normalizes COUNT(*), TIMESTAMPTZ, and JSONB across pg and PGlite driver shapes', () => {
    expect(toCount(18)).toBe(18);
    expect(toCount('18')).toBe(18);
    expect(toCount(BigInt(42))).toBe(42);
    expect(toCount(null)).toBe(0);
    expect(toCount(undefined)).toBe(0);

    const dateObj = new Date('2026-11-01T10:20:30.000Z');
    expect(toIsoTimestamp(dateObj)).toBe('2026-11-01T10:20:30.000Z');
    expect(toIsoTimestamp('2026-11-01T10:20:30Z')).toBe('2026-11-01T10:20:30.000Z');

    expect(parseJsonColumn('{"a":1}', { a: 0 })).toEqual({ a: 1 });
    expect(parseJsonColumn({ a: 2 }, { a: 0 })).toEqual({ a: 2 });
    expect(parseJsonColumn('not-json', { a: 9 })).toEqual({ a: 9 });
  });

  it('rolls back entire transaction on thrown error leaving zero partial rows', async () => {
    const db = await getDb();
    const beforeRes = await db.query<{ count: unknown }>(
      `SELECT COUNT(*) AS count FROM audit_logs`
    );
    const beforeCount = toCount(beforeRes.rows[0]?.count);

    await expect(
      db.transaction(async (tx) => {
        await tx.query(
          `
          INSERT INTO audit_logs (
            id, actor_id, actor_role, action, entity_type, entity_id, payload_json, created_at
          ) VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, NOW())
          `,
          [
            'aud_rollback_test_1',
            'tester',
            'admin',
            'operator_login',
            'session',
            'tester',
            JSON.stringify({ test: true }),
          ]
        );
        throw new Error('Simulated transaction failure');
      })
    ).rejects.toThrow('Simulated transaction failure');

    const afterRes = await db.query<{ count: unknown }>(
      `SELECT COUNT(*) AS count FROM audit_logs`
    );
    expect(toCount(afterRes.rows[0]?.count)).toBe(beforeCount);

    const probeRes = await db.query(
      `SELECT id FROM audit_logs WHERE id = 'aud_rollback_test_1'`
    );
    expect(probeRes.rows).toHaveLength(0);
  });
});
