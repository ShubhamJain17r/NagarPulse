import {
  CivicCategory,
  ClusterResult,
  ClusterStatus,
  IncidentInput,
  SeverityLevel,
} from '../types';
import {
  getCellsUnionPolygonLngLat,
  getH3Ring1,
  haversineMeters,
  toH3Res8,
} from './h3';

export const MAX_CLUSTER_DISTANCE_METERS = 850;
export const MAX_CLUSTER_TIME_WINDOW_MS = 72 * 3600 * 1000;

const SEVERITY_RANK: Record<SeverityLevel, number> = {
  low: 1,
  medium: 2,
  high: 3,
  critical: 4,
};

/**
 * Category compatibility predicate: requires exact civic category match so
 * unrelated issues reported at identical coordinates never falsely merge.
 */
export function areCategoriesCompatible(a: CivicCategory, b: CivicCategory): boolean {
  return a === b;
}

class UnionFind {
  private readonly parent: number[];
  private readonly rank: number[];

  constructor(size: number) {
    this.parent = Array.from({ length: size }, (_, i) => i);
    this.rank = new Array<number>(size).fill(0);
  }

  find(x: number): number {
    let root = x;
    while (this.parent[root] !== root) {
      root = this.parent[root];
    }
    let curr = x;
    while (curr !== root) {
      const next = this.parent[curr];
      this.parent[curr] = root;
      curr = next;
    }
    return root;
  }

  union(a: number, b: number): void {
    const ra = this.find(a);
    const rb = this.find(b);
    if (ra === rb) return;
    if (this.rank[ra] < this.rank[rb]) {
      this.parent[ra] = rb;
    } else if (this.rank[ra] > this.rank[rb]) {
      this.parent[rb] = ra;
    } else {
      this.parent[rb] = ra;
      this.rank[ra] += 1;
    }
  }
}

function selectModeCell(cells: string[]): string {
  const counts = new Map<string, number>();
  for (const cell of cells) {
    counts.set(cell, (counts.get(cell) ?? 0) + 1);
  }
  let bestCell = cells[0];
  let bestCount = -1;
  for (const [cell, count] of counts.entries()) {
    if (count > bestCount || (count === bestCount && cell < bestCell)) {
      bestCell = cell;
      bestCount = count;
    }
  }
  return bestCell;
}

function deriveClusterStatus(incidents: IncidentInput[]): ClusterStatus {
  const hasDispatchedOrActive = incidents.some(
    (inc) => inc.status === 'dispatched' || inc.status === 'in_progress'
  );
  if (hasDispatchedOrActive) return 'dispatched';
  return 'open';
}

export function shouldMergeIncidents(
  a: { inc: IncidentInput; resolvedH3: string; ring1Set: Set<string> },
  b: { inc: IncidentInput; resolvedH3: string; ring1Set: Set<string> }
): boolean {
  // Signal 2: Category compatibility (exact match)
  if (!areCategoriesCompatible(a.inc.category, b.inc.category)) {
    return false;
  }

  // Signal 3: Temporal window (<= 72 hours)
  if (Math.abs(a.inc.createdAtMs - b.inc.createdAtMs) > MAX_CLUSTER_TIME_WINDOW_MS) {
    return false;
  }

  // Signal 1: Same/adjacent H3 Res-8 cell AND Haversine <= 850m
  if (!a.ring1Set.has(b.resolvedH3)) {
    return false;
  }

  const distance = haversineMeters(a.inc.lat, a.inc.lng, b.inc.lat, b.inc.lng);
  return distance <= MAX_CLUSTER_DISTANCE_METERS;
}

/**
 * Clusters unresolved civic incidents via multi-signal Union-Find requiring ALL 3 signals:
 * 1) Spatial: same or adjacent H3 Resolution 8 cell AND Haversine distance <= 850m
 * 2) Semantic: exact category compatibility (no cross-category merges at same coordinate)
 * 3) Temporal: within a 72-hour rolling window
 */
export function clusterIncidents(incidents: IncidentInput[]): ClusterResult[] {
  const unresolved = incidents.filter((inc) => inc.status !== 'resolved');
  if (unresolved.length === 0) {
    return [];
  }

  // Deterministic ordering by createdAtMs then id before Union-Find
  const sorted = [...unresolved].sort(
    (a, b) => a.createdAtMs - b.createdAtMs || a.id.localeCompare(b.id)
  );

  const enriched = sorted.map((inc) => {
    const resolvedH3 =
      inc.h3Index && inc.h3Index.length > 0 ? inc.h3Index : toH3Res8(inc.lat, inc.lng);
    const ring1Set = new Set(getH3Ring1(resolvedH3));
    return {
      inc: { ...inc, h3Index: resolvedH3 },
      resolvedH3,
      ring1Set,
    };
  });

  const uf = new UnionFind(enriched.length);

  for (let i = 0; i < enriched.length; i += 1) {
    for (let j = i + 1; j < enriched.length; j += 1) {
      if (shouldMergeIncidents(enriched[i], enriched[j])) {
        uf.union(i, j);
      }
    }
  }

  const groups = new Map<number, typeof enriched>();
  for (let i = 0; i < enriched.length; i += 1) {
    const root = uf.find(i);
    const existing = groups.get(root);
    if (existing) {
      existing.push(enriched[i]);
    } else {
      groups.set(root, [enriched[i]]);
    }
  }

  const clusters: ClusterResult[] = [];
  for (const members of groups.values()) {
    const cells = members.map((m) => m.resolvedH3);
    const uniqueCells = Array.from(new Set(cells)).sort();
    const modeCell = selectModeCell(cells);

    const sumLat = members.reduce((acc, m) => acc + m.inc.lat, 0);
    const sumLng = members.reduce((acc, m) => acc + m.inc.lng, 0);
    const centerLat = sumLat / members.length;
    const centerLng = sumLng / members.length;

    let oldestCreatedAtMs = members[0].inc.createdAtMs;
    let newestCreatedAtMs = members[0].inc.createdAtMs;
    let maxSeverity: SeverityLevel = members[0].inc.severity;

    for (const m of members) {
      if (m.inc.createdAtMs < oldestCreatedAtMs) oldestCreatedAtMs = m.inc.createdAtMs;
      if (m.inc.createdAtMs > newestCreatedAtMs) newestCreatedAtMs = m.inc.createdAtMs;
      if (SEVERITY_RANK[m.inc.severity] > SEVERITY_RANK[maxSeverity]) {
        maxSeverity = m.inc.severity;
      }
    }

    const first = members[0].inc;
    const clusterId = `cls_${first.cityCode.toLowerCase()}_${modeCell}_${first.category}_${first.id}`;

    clusters.push({
      id: clusterId,
      cityCode: first.cityCode,
      category: first.category,
      h3Index: modeCell,
      h3Cells: uniqueCells,
      centerLat,
      centerLng,
      boundaryPolygon: getCellsUnionPolygonLngLat(uniqueCells),
      incidentIds: members.map((m) => m.inc.id),
      incidents: members.map((m) => m.inc),
      corroborationCount: members.length,
      oldestCreatedAtMs,
      newestCreatedAtMs,
      maxSeverity,
      status: deriveClusterStatus(members.map((m) => m.inc)),
    });
  }

  return clusters.sort(
    (a, b) => a.oldestCreatedAtMs - b.oldestCreatedAtMs || a.id.localeCompare(b.id)
  );
}
