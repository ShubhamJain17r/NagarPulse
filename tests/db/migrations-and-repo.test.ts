import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { classifyIncidentFallback } from '@/engine';
import {
  closeDb,
  createDbClient,
  getDb,
  parseJsonColumn,
  toCount,
  toIsoTimestamp,
} from '@/db/client';
import { ensureMigrated } from '@/db/migrate';
import {
  createIncidentIdempotent,
  getMunicipalState,
  optimizeAndPersistDispatch,
  resolveIncident,
} from '@/db/repository';
import { reseedDemoDataPreservingReal, seedDemoDataIfEmpty } from '@/data/demo-seed';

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

describe('DB Layer — Idempotent Seed, Concurrent Idempotency & Cluster Lifecycle', () => {
  beforeAll(async () => {
    process.env.PGLITE_DATA_DIR = 'memory://';
    process.env.AUTO_SEED_DEMO = 'true';
    await closeDb();
  });

  afterAll(async () => {
    await closeDb();
  });

  it('seeds LKO/VNS/KNU locations, 24 incidents, and 6 vehicles idempotently with isDemoData=true and >10% LKO savings', async () => {
    const db = await getDb();

    // Second seed call must be a no-op
    const secondSeed = await seedDemoDataIfEmpty(db);
    expect(secondSeed.seeded).toBe(false);

    const state = await getMunicipalState(db, 'ALL');
    expect(state.incidents).toHaveLength(24);
    expect(state.vehicles).toHaveLength(6);

    const lkoState = await getMunicipalState(db, 'LKO');
    expect(lkoState.latestDispatch?.savingsPct).toBeGreaterThan(10);
    const zonePoints = new Set(
      lkoState.clusters.map((c) => c.priorityBreakdown.sensitiveZonePoints)
    );
    expect(zonePoints.size).toBeGreaterThanOrEqual(3);

    const cityCodes = new Set(state.locations.map((l) => l.cityCode));
    expect(cityCodes).toEqual(new Set(['LKO', 'VNS', 'KNU']));
    expect(state.locations.some((l) => l.areaType === 'rural')).toBe(true);
    expect(state.locations.some((l) => l.areaType === 'urban')).toBe(true);

    expect(state.incidents.every((i) => i.isDemoData === true)).toBe(true);
    expect(state.vehicles.every((v) => v.isDemoData === true)).toBe(true);
    expect(state.clusters.every((c) => c.isDemoData === true)).toBe(true);
    expect(state.latestDispatch).not.toBeNull();
    expect(state.latestDispatch?.isDemoData).toBe(true);
  });

  it('handles concurrent createIncidentIdempotent calls with identical idempotencyKey without 23505', async () => {
    const db = await getDb();
    const triageResult = classifyIncidentFallback({
      description: 'Hazratganj mein street light kharab hai aur andhera hai',
      language: 'hi',
    });

    const input = {
      idempotencyKey: 'idem-concurrent-test-001',
      isPrivate: false,
      cityCode: 'LKO' as const,
      title: 'Streetlight outage near Hazratganj lane',
      description: 'Hazratganj mein street light kharab hai aur andhera hai',
      lat: 26.8482,
      lng: 80.9481,
      areaType: 'urban' as const,
      addressLabel: 'Hazratganj Lane, Lucknow',
      locationHierarchy: {
        district: 'Lucknow',
        wardName: 'Hazratganj',
        landmark: 'Hazratganj Lane',
      },
      reporterName: 'Asha Devi',
      reporterPhone: '+91-9800000001',
      language: 'hi' as const,
      triageResult,
      isDemoData: false,
    };

    const [r1, r2] = await Promise.all([
      createIncidentIdempotent(db, input),
      createIncidentIdempotent(db, input),
    ]);

    const duplicateFlags = [r1.isDuplicate, r2.isDuplicate].sort();
    expect(duplicateFlags).toEqual([false, true]);
    expect(r1.incident.id).toBe(r2.incident.id);
    expect(r1.incident.referenceCode).toBe(r2.incident.referenceCode);

    const countRes = await db.query<{ count: unknown }>(
      `SELECT COUNT(*) AS count FROM incidents WHERE idempotency_key = $1`,
      ['idem-concurrent-test-001']
    );
    expect(toCount(countRes.rows[0]?.count)).toBe(1);
  });

  it('updates clusters & member incidents on dispatch optimize and recomputes/resolves on incident resolution', async () => {
    const db = await getDb();
    const actor = { id: 'dispatcher', role: 'dispatcher' };

    const dispatchRes = await optimizeAndPersistDispatch(db, 'LKO', actor);
    expect(dispatchRes.dispatchedClusterIds.length).toBeGreaterThan(0);

    // Check dispatched clusters & member incidents transitioned to 'dispatched'
    const postDispatchState = await getMunicipalState(db, 'LKO');
    for (const clusterId of dispatchRes.dispatchedClusterIds) {
      const cls = postDispatchState.clusters.find((c) => c.id === clusterId);
      expect(cls?.status).toBe('dispatched');
      const members = postDispatchState.incidents.filter((i) => i.clusterId === clusterId);
      expect(members.length).toBeGreaterThan(0);
      for (const m of members) {
        expect(m.status).toBe('dispatched');
      }
    }

    // Hazratganj 3-incident pothole cluster (inc_lko_01, inc_lko_02, inc_lko_03)
    const inc1 = postDispatchState.incidents.find((i) => i.id === 'inc_lko_01');
    expect(inc1?.clusterId).toBeTruthy();
    const targetClusterId = inc1!.clusterId!;
    const beforeCluster = postDispatchState.clusters.find((c) => c.id === targetClusterId)!;
    expect(beforeCluster.corroborationCount).toBe(3);

    // Resolve 1st member -> corroborationCount drops 3 -> 2 and priorityScore recomputed
    const res1 = await resolveIncident(db, 'inc_lko_01', actor, 'Patched first section');
    expect(res1?.incident.status).toBe('resolved');
    expect(res1?.cluster?.id).toBe(targetClusterId);
    expect(res1?.cluster?.corroborationCount).toBe(2);
    expect(res1?.cluster?.priorityScore).toBeGreaterThan(0);
    expect(res1?.cluster?.priorityScore).toBeLessThanOrEqual(beforeCluster.priorityScore);
    expect(res1?.cluster?.status).not.toBe('resolved');

    // Resolve remaining 2 members -> cluster becomes 'resolved' with priority_score = 0
    await resolveIncident(db, 'inc_lko_02', actor, 'Patched second section');
    const res3 = await resolveIncident(db, 'inc_lko_03', actor, 'All potholes filled');

    expect(res3?.incident.status).toBe('resolved');
    expect(res3?.cluster?.status).toBe('resolved');
    expect(res3?.cluster?.corroborationCount).toBe(0);
    expect(res3?.cluster?.priorityScore).toBe(0);
  });

  it('reseedDemoDataPreservingReal refreshes demo fixtures while keeping real citizen reports', async () => {
    const db = await getDb();
    const real = await createIncidentIdempotent(db, {
      idempotencyKey: 'real_walkthrough_preserve_test',
      isPrivate: true,
      cityCode: 'KNU',
      title: 'Real citizen report',
      description: 'Submitted live during walkthrough',
      lat: 26.473,
      lng: 80.351,
      areaType: 'urban',
      addressLabel: 'Civil Lines, Kanpur',
      locationHierarchy: { district: 'Kanpur Nagar', wardName: 'Civil Lines' },
      language: 'en',
      triageResult: classifyIncidentFallback({ description: 'Pothole near hospital' }),
      isDemoData: false,
    });

    await reseedDemoDataPreservingReal(db);
    const postReseed = await getMunicipalState(db, 'KNU');
    expect(
      postReseed.incidents.some(
        (i) => i.referenceCode === real.incident.referenceCode && i.isDemoData === false
      )
    ).toBe(true);
  });
});
