import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  H3_RESOLUTION,
  MAX_CLUSTER_DISTANCE_METERS,
  MAX_CLUSTER_TIME_WINDOW_MS,
  areCategoriesCompatible,
  clusterIncidents,
  computePriorityScore,
  getCellBoundaryLngLat,
  getCellsUnionPolygonLngLat,
  getH3Ring1,
  haversineMeters,
  toH3Res8,
  type CivicCategory,
  type IncidentInput,
  type SensitiveZone,
  type SeverityLevel,
} from '@/engine';

const HAZRATGANJ = { lat: 26.8467, lng: 80.9462 };
const BASE_TIME_MS = Date.UTC(2026, 10, 1, 10, 0, 0);

function makeIncident(overrides: Partial<IncidentInput> & { id: string }): IncidentInput {
  return {
    cityCode: 'LKO',
    category: 'pothole',
    severity: 'medium',
    urgencyScore: 55,
    status: 'reported',
    lat: HAZRATGANJ.lat,
    lng: HAZRATGANJ.lng,
    createdAtMs: BASE_TIME_MS,
    ...overrides,
  };
}

function listTsFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...listTsFiles(full));
    } else if (entry.isFile() && /\.(ts|tsx|js|jsx|mjs|cjs)$/.test(entry.name)) {
      results.push(full);
    }
  }
  return results;
}

describe('Engine architectural boundary (zero React/Next/DOM dependencies)', () => {
  it('contains zero react, next, window, document, or localStorage imports/globals in src/engine/', () => {
    const engineDir = path.resolve(process.cwd(), 'src/engine');
    const files = listTsFiles(engineDir);
    expect(files.length).toBeGreaterThan(0);

    const forbiddenImportRe =
      /(?:from\s+['"](?:react|react-dom|next(?:\/[^'"]*)?)['"]|require\(\s*['"](?:react|react-dom|next(?:\/[^'"]*)?)['"]\s*\))/;
    const forbiddenDomGlobalRe = /\b(?:window|document|localStorage|sessionStorage)\b/;

    for (const filePath of files) {
      const content = fs.readFileSync(filePath, 'utf8');
      const codeWithoutComments = content
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/\/\/.*$/gm, '');
      expect(codeWithoutComments, `Forbidden React/Next import in ${filePath}`).not.toMatch(
        forbiddenImportRe
      );
      expect(codeWithoutComments, `Forbidden DOM global in ${filePath}`).not.toMatch(
        forbiddenDomGlobalRe
      );
    }
  });
});

describe('Spatial Engine — H3 Resolution 8 & GeoJSON Geometry', () => {
  it('indexes Lucknow coordinates at H3 resolution 8 and returns k=1 ring of 7 cells', () => {
    const cell = toH3Res8(HAZRATGANJ.lat, HAZRATGANJ.lng);
    expect(H3_RESOLUTION).toBe(8);
    expect(cell).toMatch(/^88[0-9a-f]{13}$/i);

    const ring = getH3Ring1(cell);
    expect(ring).toHaveLength(7);
    expect(ring).toContain(cell);
  });

  it('throws RangeError for non-finite coordinates', () => {
    expect(() => toH3Res8(Number.NaN, HAZRATGANJ.lng)).toThrow(RangeError);
    expect(() => toH3Res8(HAZRATGANJ.lat, Number.POSITIVE_INFINITY)).toThrow(RangeError);
  });

  it('returns closed [lng, lat] GeoJSON boundary rings for single cells and multi-cell unions', () => {
    const center = toH3Res8(HAZRATGANJ.lat, HAZRATGANJ.lng);
    const ring = getH3Ring1(center);

    const singleBoundary = getCellBoundaryLngLat(center);
    expect(singleBoundary.length).toBeGreaterThanOrEqual(7);
    expect(singleBoundary[0]).toEqual(singleBoundary[singleBoundary.length - 1]);
    // Verify [lng, lat] order (Lucknow lng ~ 80.9, lat ~ 26.8)
    for (const [lng, lat] of singleBoundary) {
      expect(lng).toBeGreaterThan(80);
      expect(lng).toBeLessThan(82);
      expect(lat).toBeGreaterThan(26);
      expect(lat).toBeLessThan(28);
    }

    const singleUnion = getCellsUnionPolygonLngLat([center, center]);
    expect(singleUnion).toHaveLength(1);
    expect(singleUnion[0]).toEqual(singleBoundary);

    const multiUnion = getCellsUnionPolygonLngLat([ring[0], ring[1], ring[2]]);
    expect(multiUnion.length).toBeGreaterThanOrEqual(1);
    for (const polygonRing of multiUnion) {
      expect(polygonRing.length).toBeGreaterThanOrEqual(4);
      expect(polygonRing[0]).toEqual(polygonRing[polygonRing.length - 1]);
      for (const [lng, lat] of polygonRing) {
        expect(lng).toBeGreaterThan(80);
        expect(lat).toBeGreaterThan(26);
      }
    }

    expect(getCellsUnionPolygonLngLat(['invalid-cell'])).toEqual([]);
  });
});

describe('Spatial Engine — Multi-Signal Clustering', () => {
  it('merges nearby same-category incidents within 850m and 72h', () => {
    // ~200m east of Hazratganj
    const a = makeIncident({
      id: 'inc-1',
      category: 'pothole',
      severity: 'medium',
      lat: HAZRATGANJ.lat,
      lng: HAZRATGANJ.lng,
      createdAtMs: BASE_TIME_MS,
    });
    const b = makeIncident({
      id: 'inc-2',
      category: 'pothole',
      severity: 'critical',
      lat: HAZRATGANJ.lat + 0.0012,
      lng: HAZRATGANJ.lng + 0.0015,
      createdAtMs: BASE_TIME_MS + 4 * 3600 * 1000,
    });

    expect(haversineMeters(a.lat, a.lng, b.lat, b.lng)).toBeLessThanOrEqual(
      MAX_CLUSTER_DISTANCE_METERS
    );

    const clusters = clusterIncidents([a, b]);
    expect(clusters).toHaveLength(1);
    expect(clusters[0].corroborationCount).toBe(2);
    expect(clusters[0].incidentIds).toEqual(['inc-1', 'inc-2']);
    expect(clusters[0].maxSeverity).toBe('critical');
    expect(clusters[0].boundaryPolygon.length).toBeGreaterThanOrEqual(1);
    expect(clusters[0].centerLat).toBeCloseTo((a.lat + b.lat) / 2, 6);
    expect(clusters[0].centerLng).toBeCloseTo((a.lng + b.lng) / 2, 6);
  });

  it('NEVER merges different-category incidents even at identical coordinates', () => {
    expect(areCategoriesCompatible('pothole', 'garbage')).toBe(false);
    expect(areCategoriesCompatible('drainage', 'drainage')).toBe(true);

    const categories: CivicCategory[] = [
      'pothole',
      'garbage',
      'drainage',
      'streetlight',
      'water_supply',
      'hazard',
    ];
    const incidents = categories.map((category, idx) =>
      makeIncident({
        id: `same-coord-${idx}`,
        category,
        lat: HAZRATGANJ.lat,
        lng: HAZRATGANJ.lng,
        createdAtMs: BASE_TIME_MS + idx * 60_000,
      })
    );

    const clusters = clusterIncidents(incidents);
    expect(clusters).toHaveLength(categories.length);
    for (const c of clusters) {
      expect(c.corroborationCount).toBe(1);
    }
  });

  it('does NOT merge same-category incidents separated by >72 hours', () => {
    const older = makeIncident({
      id: 'old-1',
      category: 'drainage',
      createdAtMs: BASE_TIME_MS,
    });
    const beyondWindow = makeIncident({
      id: 'new-1',
      category: 'drainage',
      createdAtMs: BASE_TIME_MS + MAX_CLUSTER_TIME_WINDOW_MS + 1000,
    });
    const exactBoundary = makeIncident({
      id: 'edge-1',
      category: 'drainage',
      createdAtMs: BASE_TIME_MS + MAX_CLUSTER_TIME_WINDOW_MS,
    });

    const splitClusters = clusterIncidents([older, beyondWindow]);
    expect(splitClusters).toHaveLength(2);

    const mergedBoundary = clusterIncidents([older, exactBoundary]);
    expect(mergedBoundary).toHaveLength(1);
  });

  it('does NOT merge same-category incidents separated by >850 meters', () => {
    const origin = makeIncident({
      id: 'origin',
      category: 'garbage',
      lat: HAZRATGANJ.lat,
      lng: HAZRATGANJ.lng,
    });
    // ~0.009 deg latitude is ~1000m (> 850m)
    const far = makeIncident({
      id: 'far',
      category: 'garbage',
      lat: HAZRATGANJ.lat + 0.009,
      lng: HAZRATGANJ.lng,
    });

    const dist = haversineMeters(origin.lat, origin.lng, far.lat, far.lng);
    expect(dist).toBeGreaterThan(MAX_CLUSTER_DISTANCE_METERS);

    const clusters = clusterIncidents([origin, far]);
    expect(clusters).toHaveLength(2);
  });

  it('excludes resolved incidents and marks cluster dispatched when a member is dispatched', () => {
    const active = makeIncident({ id: 'inc-active', status: 'dispatched' });
    const open = makeIncident({ id: 'inc-open', status: 'reported' });
    const resolved = makeIncident({ id: 'inc-resolved', status: 'resolved' });

    const clusters = clusterIncidents([active, open, resolved]);
    expect(clusters).toHaveLength(1);
    expect(clusters[0].incidentIds).toEqual(['inc-active', 'inc-open']);
    expect(clusters[0].status).toBe('dispatched');
  });
});

describe('Spatial Engine — Explainable 0–100 Priority Scoring', () => {
  const hospital: SensitiveZone = {
    id: 'zone-hosp',
    name: 'Civil Hospital Hazratganj',
    type: 'hospital',
    lat: HAZRATGANJ.lat,
    lng: HAZRATGANJ.lng,
    cityCode: 'LKO',
  };

  it('returns zeroed score and 4 factor explanations for empty cluster list', () => {
    const res = computePriorityScore([], [hospital], BASE_TIME_MS);
    expect(res.score).toBe(0);
    expect(res.breakdown.totalScore).toBe(0);
    expect(res.breakdown.nearestSensitiveZone).toBeNull();
    expect(res.breakdown.factors).toHaveLength(4);
  });

  it.each<{
    severity: SeverityLevel;
    expectedSeverityPts: number;
    count: number;
    expectedCorrobPts: number;
    latOffsetDeg: number;
    expectedZonePts: number;
    ageHours: number;
    expectedAgePts: number;
  }>([
    {
      severity: 'low',
      expectedSeverityPts: 8,
      count: 1,
      expectedCorrobPts: 5,
      latOffsetDeg: 0.02, // > 1200m
      expectedZonePts: 0,
      ageHours: 0,
      expectedAgePts: 0,
    },
    {
      severity: 'medium',
      expectedSeverityPts: 16,
      count: 2,
      expectedCorrobPts: 10,
      latOffsetDeg: 0.008, // ~890m -> <= 1200m -> 5 pts
      expectedZonePts: 5,
      ageHours: 12,
      expectedAgePts: 4,
    },
    {
      severity: 'high',
      expectedSeverityPts: 26,
      count: 4,
      expectedCorrobPts: 20,
      latOffsetDeg: 0.004, // ~445m -> <= 600m -> 12 pts
      expectedZonePts: 12,
      ageHours: 30,
      expectedAgePts: 10,
    },
    {
      severity: 'critical',
      expectedSeverityPts: 35,
      count: 7, // capped at 25
      expectedCorrobPts: 25,
      latOffsetDeg: 0.001, // ~111m -> <= 250m -> 20 pts
      expectedZonePts: 20,
      ageHours: 72, // capped at 20
      expectedAgePts: 20,
    },
  ])(
    'computes deterministic breakdown for severity=$severity count=$count ageHours=$ageHours',
    ({
      severity,
      expectedSeverityPts,
      count,
      expectedCorrobPts,
      latOffsetDeg,
      expectedZonePts,
      ageHours,
      expectedAgePts,
    }) => {
      const nowMs = BASE_TIME_MS + ageHours * 3_600_000;
      const incidents = Array.from({ length: count }, (_, idx) =>
        makeIncident({
          id: `prio-${idx}`,
          severity: idx === 0 ? severity : 'low',
          lat: HAZRATGANJ.lat + latOffsetDeg,
          lng: HAZRATGANJ.lng,
          createdAtMs: BASE_TIME_MS,
        })
      );

      const { score, breakdown } = computePriorityScore(incidents, [hospital], nowMs);
      expect(breakdown.severityPoints).toBe(expectedSeverityPts);
      expect(breakdown.corroborationPoints).toBe(expectedCorrobPts);
      expect(breakdown.sensitiveZonePoints).toBe(expectedZonePts);
      expect(breakdown.ageEscalationPoints).toBe(expectedAgePts);

      const expectedTotal = Math.min(
        100,
        expectedSeverityPts + expectedCorrobPts + expectedZonePts + expectedAgePts
      );
      expect(score).toBe(expectedTotal);
      expect(breakdown.totalScore).toBe(expectedTotal);
      expect(breakdown.factors).toHaveLength(4);
      for (const factor of breakdown.factors) {
        expect(factor.explanation.length).toBeGreaterThan(5);
        expect(factor.points).toBeLessThanOrEqual(factor.maxPoints);
      }
    }
  );
});
