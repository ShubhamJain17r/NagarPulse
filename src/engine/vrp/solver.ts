import {
  CityCode,
  ClusterResult,
  Coordinate,
  DispatchPlan,
  RoutePlan,
  RouteStop,
  RoutingSource,
  SolverTelemetry,
  UnassignedCluster,
  VehicleSpec,
} from '../types';
import {
  DEFAULT_URBAN_SPEED_KMH,
  DistanceMatrixResult,
  OsrmRequestOptions,
  UP_ROAD_CIRCUITY_FACTOR,
  getDistanceMatrixAndRoutes,
  getRoutePolyline,
  interpolateLegPolyline,
} from '../routing/osrm';
import { haversineMeters } from '../spatial/h3';
import { clusterDemandUnits, matchVehicleForCluster } from './matcher';

export const STOP_SERVICE_DURATION_MIN = 3; // 180 seconds
export const URGENCY_DELAY_WEIGHT = 0.04;

export interface DispatchDistanceMatrixInput {
  distanceMatrixKm: number[][];
  durationMatrixMin: number[][];
  routingSource?: RoutingSource;
  isApproximate?: boolean;
  fallbackReason?: string;
}

export interface SolveDispatchOptions {
  cityCode?: CityCode | 'ALL';
  speedKmh?: number;
  circuityFactor?: number;
  maxIterations?: number;
}

export interface SolveDispatchAsyncOptions extends SolveDispatchOptions {
  osrm?: OsrmRequestOptions;
}

interface NormalizedCluster {
  cluster: ClusterResult;
  priorityScore: number;
  demandUnits: number;
}

interface FeasibilityFilterResult {
  assignable: NormalizedCluster[];
  unassigned: UnassignedCluster[];
  feasibilityViolations: number;
  witnessAssignment: Map<string, string>;
}

const MAX_PACKING_NODES = 4000;

function findFeasiblePacking(
  items: NormalizedCluster[],
  activeVehicles: VehicleSpec[],
  initialRemainingCap: Map<string, number>
): Map<string, string> | null {
  if (items.length === 0) {
    return new Map();
  }

  // Build eligible vehicle lists per item
  const eligibleByItem = new Map<string, VehicleSpec[]>();
  for (const item of items) {
    const ranked = matchVehicleForCluster(item.cluster, activeVehicles);
    eligibleByItem.set(item.cluster.id, ranked);
  }

  // 1. Fast MRV + Best-Fit greedy attempt
  {
    const remCap = new Map(initialRemainingCap);
    const packing = new Map<string, string>();
    const ordered = [...items].sort((a, b) => {
      const eligA = (eligibleByItem.get(a.cluster.id) ?? []).filter(
        (v) => (remCap.get(v.id) ?? 0) >= a.demandUnits
      ).length;
      const eligB = (eligibleByItem.get(b.cluster.id) ?? []).filter(
        (v) => (remCap.get(v.id) ?? 0) >= b.demandUnits
      ).length;
      if (eligA !== eligB) return eligA - eligB;
      if (b.demandUnits !== a.demandUnits) return b.demandUnits - a.demandUnits;
      return a.cluster.id.localeCompare(b.cluster.id);
    });

    let greedyOk = true;
    for (const item of ordered) {
      const candidates = (eligibleByItem.get(item.cluster.id) ?? [])
        .filter((v) => (remCap.get(v.id) ?? 0) >= item.demandUnits)
        .sort((a, b) => {
          const slackA = (remCap.get(a.id) ?? 0) - item.demandUnits;
          const slackB = (remCap.get(b.id) ?? 0) - item.demandUnits;
          if (slackA !== slackB) return slackA - slackB;
          return 0;
        });

      if (candidates.length === 0) {
        greedyOk = false;
        break;
      }
      const chosen = candidates[0];
      remCap.set(chosen.id, (remCap.get(chosen.id) ?? 0) - item.demandUnits);
      packing.set(item.cluster.id, chosen.id);
    }

    if (greedyOk) {
      return packing;
    }
  }

  // 2. Bounded MRV backtracking for fragmented capacity or heterogeneous capabilities
  const remCap = new Map(initialRemainingCap);
  const packing = new Map<string, string>();
  const placed = new Set<string>();
  let nodesVisited = 0;

  // Quick total capacity check
  let totalRemCap = 0;
  for (const v of activeVehicles) {
    totalRemCap += remCap.get(v.id) ?? 0;
  }
  const totalDemand = items.reduce((s, it) => s + it.demandUnits, 0);
  if (totalDemand > totalRemCap) {
    return null;
  }

  const backtrack = (): boolean => {
    if (placed.size === items.length) {
      return true;
    }
    if (nodesVisited >= MAX_PACKING_NODES) {
      return false;
    }
    nodesVisited += 1;

    // Pick unplaced item with fewest currently feasible vehicles (MRV)
    let nextItem: NormalizedCluster | null = null;
    let nextCandidates: VehicleSpec[] = [];

    for (const item of items) {
      if (placed.has(item.cluster.id)) continue;
      const feasible = (eligibleByItem.get(item.cluster.id) ?? []).filter(
        (v) => (remCap.get(v.id) ?? 0) >= item.demandUnits
      );
      if (feasible.length === 0) {
        return false; // Domain wipeout
      }
      if (
        nextItem === null ||
        feasible.length < nextCandidates.length ||
        (feasible.length === nextCandidates.length && item.demandUnits > nextItem.demandUnits)
      ) {
        nextItem = item;
        nextCandidates = feasible;
        if (feasible.length === 1) break;
      }
    }

    if (!nextItem) return true;

    // Try best-fit order (tightest slack first to reduce fragmentation)
    const sortedCandidates = [...nextCandidates].sort((a, b) => {
      const slackA = (remCap.get(a.id) ?? 0) - nextItem!.demandUnits;
      const slackB = (remCap.get(b.id) ?? 0) - nextItem!.demandUnits;
      if (slackA !== slackB) return slackA - slackB;
      return 0;
    });

    placed.add(nextItem.cluster.id);
    for (const v of sortedCandidates) {
      const prevCap = remCap.get(v.id) ?? 0;
      remCap.set(v.id, prevCap - nextItem.demandUnits);
      packing.set(nextItem.cluster.id, v.id);

      if (backtrack()) {
        return true;
      }

      packing.delete(nextItem.cluster.id);
      remCap.set(v.id, prevCap);
    }
    placed.delete(nextItem.cluster.id);
    return false;
  };

  return backtrack() ? packing : null;
}

function getClusterPriority(cluster: ClusterResult): number {
  if (typeof cluster.priorityScore === 'number' && Number.isFinite(cluster.priorityScore)) {
    return cluster.priorityScore;
  }
  const sevMap = { low: 20, medium: 45, high: 70, critical: 95 } as const;
  return sevMap[cluster.maxSeverity] ?? 40;
}

/**
 * Shared feasibility pre-filter used by BOTH FIFO baseline and Optimized solver
 * so both algorithms operate on the exact same assignable cluster set.
 * Returns a verified feasible `witnessAssignment` (`clusterId -> vehicleId`).
 */
export function filterAssignableClusters(
  clusters: ClusterResult[],
  vehicles: VehicleSpec[]
): FeasibilityFilterResult {
  const activeVehicles = vehicles.filter((v) => v.status !== 'maintenance');
  const unassigned: UnassignedCluster[] = [];
  const candidatePool: NormalizedCluster[] = [];
  let feasibilityViolations = 0;

  // Deterministic FIFO-compatible ordering for feasibility capacity reservation
  const openClusters = clusters
    .filter((c) => c.status !== 'resolved')
    .sort((a, b) => a.oldestCreatedAtMs - b.oldestCreatedAtMs || a.id.localeCompare(b.id));

  for (const cluster of openClusters) {
    const demandUnits = clusterDemandUnits(cluster);
    const priorityScore = getClusterPriority(cluster);

    const capableVehicles = activeVehicles.filter((v) =>
      v.capabilities.includes(cluster.category)
    );

    if (capableVehicles.length === 0) {
      feasibilityViolations += 1;
      unassigned.push({
        clusterId: cluster.id,
        category: cluster.category,
        demandUnits,
        priorityScore,
        reason: 'NO_CAPABLE_VEHICLE',
        detail: `No active vehicle supports category "${cluster.category}".`,
      });
      continue;
    }

    const maxCap = capableVehicles.reduce((m, v) => Math.max(m, v.capacityUnits), 0);
    if (demandUnits > maxCap) {
      feasibilityViolations += 1;
      unassigned.push({
        clusterId: cluster.id,
        category: cluster.category,
        demandUnits,
        priorityScore,
        reason: 'CAPACITY_EXCEEDED',
        detail: `Cluster demand (${demandUnits} units) exceeds maximum capable vehicle capacity (${maxCap} units).`,
      });
      continue;
    }

    candidatePool.push({ cluster, priorityScore, demandUnits });
  }

  // Reserve fleet capacity with repacking support so every assignable cluster
  // has a verified feasible packing (`witnessAssignment`).
  const baseCapacity = new Map<string, number>();
  const remainingCapacity = new Map<string, number>();
  for (const v of activeVehicles) {
    baseCapacity.set(v.id, v.capacityUnits);
    remainingCapacity.set(v.id, v.capacityUnits);
  }

  const assignable: NormalizedCluster[] = [];
  let witnessAssignment = new Map<string, string>();

  for (const item of candidatePool) {
    const rankedVehicles = matchVehicleForCluster(item.cluster, activeVehicles);
    const chosen = rankedVehicles.find(
      (v) => (remainingCapacity.get(v.id) ?? 0) >= item.demandUnits
    );

    if (chosen) {
      remainingCapacity.set(chosen.id, (remainingCapacity.get(chosen.id) ?? 0) - item.demandUnits);
      witnessAssignment.set(item.cluster.id, chosen.id);
      assignable.push(item);
      continue;
    }

    // Greedy hit fragmentation/capability conflict — attempt global repacking
    const repacked = findFeasiblePacking([...assignable, item], activeVehicles, baseCapacity);
    if (repacked) {
      assignable.push(item);
      witnessAssignment = repacked;
      for (const v of activeVehicles) {
        remainingCapacity.set(v.id, v.capacityUnits);
      }
      for (const committed of assignable) {
        const vid = repacked.get(committed.cluster.id)!;
        remainingCapacity.set(vid, (remainingCapacity.get(vid) ?? 0) - committed.demandUnits);
      }
      continue;
    }

    feasibilityViolations += 1;
    unassigned.push({
      clusterId: item.cluster.id,
      category: item.cluster.category,
      demandUnits: item.demandUnits,
      priorityScore: item.priorityScore,
      reason: 'CAPACITY_EXCEEDED',
      detail: `Remaining capable fleet capacity exhausted before cluster "${item.cluster.id}" (${item.demandUnits} units).`,
    });
  }

  return { assignable, unassigned, feasibilityViolations, witnessAssignment };
}

interface PairwiseMetrics {
  getDistKm(a: Coordinate, b: Coordinate, keyA: string, keyB: string): number;
  getDurMin(a: Coordinate, b: Coordinate, keyA: string, keyB: string): number;
  routingSource: RoutingSource;
  isApproximate: boolean;
  fallbackReason?: string;
}

function createPairwiseMetrics(
  vehicles: VehicleSpec[],
  clusters: ClusterResult[],
  matrix: DispatchDistanceMatrixInput | undefined,
  circuityFactor: number,
  speedKmh: number
): PairwiseMetrics {
  const indexByKey = new Map<string, number>();

  if (matrix && Array.isArray(matrix.distanceMatrixKm) && Array.isArray(matrix.durationMatrixMin)) {
    const n = matrix.distanceMatrixKm.length;
    if (n === vehicles.length + clusters.length) {
      vehicles.forEach((v, idx) => indexByKey.set(`v:${v.id}`, idx));
      clusters.forEach((c, idx) => indexByKey.set(`c:${c.id}`, vehicles.length + idx));
    } else if (n === 1 + clusters.length) {
      vehicles.forEach((v) => indexByKey.set(`v:${v.id}`, 0));
      clusters.forEach((c, idx) => indexByKey.set(`c:${c.id}`, 1 + idx));
    } else if (n === clusters.length) {
      clusters.forEach((c, idx) => indexByKey.set(`c:${c.id}`, idx));
    }
  }

  const approxDistKm = (a: Coordinate, b: Coordinate): number =>
    (haversineMeters(a.lat, a.lng, b.lat, b.lng) / 1000) * circuityFactor;

  const approxDurMin = (distKm: number): number =>
    speedKmh > 0 ? (distKm / speedKmh) * 60 : 0;

  const hasValidMatrix = indexByKey.size > 0;
  const routingSource: RoutingSource =
    hasValidMatrix && matrix?.routingSource ? matrix.routingSource : 'approximate-fallback';
  const isApproximate = hasValidMatrix
    ? Boolean(matrix?.isApproximate ?? routingSource === 'approximate-fallback')
    : true;
  const fallbackReason = hasValidMatrix
    ? matrix?.fallbackReason
    : 'No OSRM distance matrix supplied; using UP circuity fallback';

  return {
    getDistKm(a, b, keyA, keyB) {
      const idxA = indexByKey.get(keyA);
      const idxB = indexByKey.get(keyB);
      if (idxA !== undefined && idxB !== undefined) {
        const val = matrix?.distanceMatrixKm[idxA]?.[idxB];
        if (typeof val === 'number' && Number.isFinite(val) && val >= 0) {
          return val;
        }
      }
      return approxDistKm(a, b);
    },
    getDurMin(a, b, keyA, keyB) {
      const idxA = indexByKey.get(keyA);
      const idxB = indexByKey.get(keyB);
      if (idxA !== undefined && idxB !== undefined) {
        const val = matrix?.durationMatrixMin[idxA]?.[idxB];
        if (typeof val === 'number' && Number.isFinite(val) && val >= 0) {
          return val;
        }
      }
      return approxDurMin(approxDistKm(a, b));
    },
    routingSource,
    isApproximate,
    fallbackReason,
  };
}

interface EvaluatedRoutes {
  routes: RoutePlan[];
  totalDistanceKm: number;
  totalDurationMin: number;
  urgencyWeightedDelay: number;
  compositeCost: number;
  servedCount: number;
}

function evaluateVehicleAssignment(
  vehicle: VehicleSpec,
  items: NormalizedCluster[],
  metrics: PairwiseMetrics
): RoutePlan & { urgencyWeightedDelay: number } {
  const depot: Coordinate = { lat: vehicle.depotLat, lng: vehicle.depotLng };
  const depotKey = `v:${vehicle.id}`;

  if (items.length === 0) {
    return {
      vehicleId: vehicle.id,
      vehicleCode: vehicle.code,
      vehicleName: vehicle.name,
      vehicleType: vehicle.vehicleType,
      depotLat: vehicle.depotLat,
      depotLng: vehicle.depotLng,
      stops: [],
      waypoints: [depot],
      polyline: [[depot.lng, depot.lat]],
      totalDistanceKm: 0,
      totalDurationMin: 0,
      loadUnits: 0,
      capacityUnits: vehicle.capacityUnits,
      routingSource: metrics.routingSource,
      isApproximate: metrics.isApproximate,
      urgencyWeightedDelay: 0,
    };
  }

  const stops: RouteStop[] = [];
  const waypoints: Coordinate[] = [depot];
  const polyline: [number, number][] = [];

  let prevCoord: Coordinate = depot;
  let prevKey = depotKey;
  let currentMin = 0;
  let totalDistanceKm = 0;
  let loadUnits = 0;
  let urgencyWeightedDelay = 0;

  for (const item of items) {
    const c = item.cluster;
    const stopCoord: Coordinate = { lat: c.centerLat, lng: c.centerLng };
    const stopKey = `c:${c.id}`;

    const legDist = metrics.getDistKm(prevCoord, stopCoord, prevKey, stopKey);
    const legDur = metrics.getDurMin(prevCoord, stopCoord, prevKey, stopKey);

    const arrivalMin = currentMin + legDur;
    const departureMin = arrivalMin + STOP_SERVICE_DURATION_MIN;

    totalDistanceKm += legDist;
    currentMin = departureMin;
    loadUnits += item.demandUnits;
    urgencyWeightedDelay += item.priorityScore * arrivalMin;

    const legPoly = interpolateLegPolyline(prevCoord, stopCoord, 3);
    if (polyline.length === 0) polyline.push(...legPoly);
    else polyline.push(...legPoly.slice(1));

    waypoints.push(stopCoord);
    stops.push({
      clusterId: c.id,
      h3Index: c.h3Index,
      category: c.category,
      priorityScore: item.priorityScore,
      demandUnits: item.demandUnits,
      lat: c.centerLat,
      lng: c.centerLng,
      arrivalMin,
      departureMin,
      legDistanceKm: legDist,
      legDurationMin: legDur,
      routingSource: metrics.routingSource,
      isApproximate: metrics.isApproximate,
    });

    prevCoord = stopCoord;
    prevKey = stopKey;
  }

  // Return to depot
  const returnDist = metrics.getDistKm(prevCoord, depot, prevKey, depotKey);
  const returnDur = metrics.getDurMin(prevCoord, depot, prevKey, depotKey);
  totalDistanceKm += returnDist;
  const totalDurationMin = currentMin + returnDur;

  const returnPoly = interpolateLegPolyline(prevCoord, depot, 3);
  polyline.push(...returnPoly.slice(1));
  waypoints.push(depot);

  return {
    vehicleId: vehicle.id,
    vehicleCode: vehicle.code,
    vehicleName: vehicle.name,
    vehicleType: vehicle.vehicleType,
    depotLat: vehicle.depotLat,
    depotLng: vehicle.depotLng,
    stops,
    waypoints,
    polyline,
    totalDistanceKm,
    totalDurationMin,
    loadUnits,
    capacityUnits: vehicle.capacityUnits,
    routingSource: metrics.routingSource,
    isApproximate: metrics.isApproximate,
    urgencyWeightedDelay,
  };
}

function evaluatePlan(
  vehicles: VehicleSpec[],
  assignment: Map<string, NormalizedCluster[]>,
  metrics: PairwiseMetrics
): EvaluatedRoutes {
  const routes: RoutePlan[] = [];
  let totalDistanceKm = 0;
  let totalDurationMin = 0;
  let urgencyWeightedDelay = 0;
  let servedCount = 0;

  for (const v of vehicles) {
    const items = assignment.get(v.id) ?? [];
    const evaluated = evaluateVehicleAssignment(v, items, metrics);
    const { urgencyWeightedDelay: routeDelay, ...routePlan } = evaluated;
    routes.push(routePlan);
    totalDistanceKm += routePlan.totalDistanceKm;
    totalDurationMin += routePlan.totalDurationMin;
    urgencyWeightedDelay += routeDelay;
    servedCount += routePlan.stops.length;
  }

  const compositeCost = totalDistanceKm + URGENCY_DELAY_WEIGHT * urgencyWeightedDelay;
  return {
    routes,
    totalDistanceKm,
    totalDurationMin,
    urgencyWeightedDelay,
    compositeCost,
    servedCount,
  };
}

function cloneAssignment(
  assignment: Map<string, NormalizedCluster[]>
): Map<string, NormalizedCluster[]> {
  const copy = new Map<string, NormalizedCluster[]>();
  for (const [k, list] of assignment.entries()) {
    copy.set(k, [...list]);
  }
  return copy;
}

function materializeFromWitness(
  orderedItems: NormalizedCluster[],
  vehicles: VehicleSpec[],
  witnessAssignment: Map<string, string>
): Map<string, NormalizedCluster[]> {
  const assignment = new Map<string, NormalizedCluster[]>();
  for (const v of vehicles) {
    assignment.set(v.id, []);
  }
  for (const item of orderedItems) {
    const vid = witnessAssignment.get(item.cluster.id);
    if (vid && assignment.has(vid)) {
      assignment.get(vid)!.push(item);
    }
  }
  return assignment;
}

function countAssignedItems(assignment: Map<string, NormalizedCluster[]>): number {
  let count = 0;
  for (const list of assignment.values()) {
    count += list.length;
  }
  return count;
}

function buildFifoAssignment(
  assignable: NormalizedCluster[],
  vehicles: VehicleSpec[],
  metrics: PairwiseMetrics,
  witnessAssignment: Map<string, string>
): Map<string, NormalizedCluster[]> {
  const assignment = new Map<string, NormalizedCluster[]>();
  const activeVehicles = vehicles.filter((v) => v.status !== 'maintenance');
  for (const v of vehicles) {
    assignment.set(v.id, []);
  }

  const remainingCap = new Map<string, number>();
  const endTimeMin = new Map<string, number>();
  for (const v of activeVehicles) {
    remainingCap.set(v.id, v.capacityUnits);
    endTimeMin.set(v.id, 0);
  }

  const fifoQueue = [...assignable].sort(
    (a, b) => a.cluster.oldestCreatedAtMs - b.cluster.oldestCreatedAtMs || a.cluster.id.localeCompare(b.cluster.id)
  );

  for (let idx = 0; idx < fifoQueue.length; idx += 1) {
    const item = fifoQueue[idx];
    const remainingItems = fifoQueue.slice(idx + 1);
    const eligible = matchVehicleForCluster(item.cluster, activeVehicles).filter(
      (v) => (remainingCap.get(v.id) ?? 0) >= item.demandUnits
    );
    if (eligible.length === 0) continue;

    // Earliest available vehicle in FIFO dispatch
    eligible.sort((a, b) => {
      const tA = endTimeMin.get(a.id) ?? 0;
      const tB = endTimeMin.get(b.id) ?? 0;
      if (Math.abs(tA - tB) > 1e-6) return tA - tB;
      return 0;
    });

    // Pick first eligible vehicle that preserves feasibility of all remaining assignable items
    let chosen: VehicleSpec | undefined;
    for (const candidate of eligible) {
      const prevCap = remainingCap.get(candidate.id) ?? 0;
      remainingCap.set(candidate.id, prevCap - item.demandUnits);
      const feasible =
        remainingItems.length === 0 ||
        findFeasiblePacking(remainingItems, activeVehicles, remainingCap) !== null;
      remainingCap.set(candidate.id, prevCap);
      if (feasible) {
        chosen = candidate;
        break;
      }
    }

    if (!chosen) continue;

    const currentList = assignment.get(chosen.id)!;
    const prevCoord: Coordinate =
      currentList.length === 0
        ? { lat: chosen.depotLat, lng: chosen.depotLng }
        : {
            lat: currentList[currentList.length - 1].cluster.centerLat,
            lng: currentList[currentList.length - 1].cluster.centerLng,
          };
    const prevKey =
      currentList.length === 0
        ? `v:${chosen.id}`
        : `c:${currentList[currentList.length - 1].cluster.id}`;

    const legDur = metrics.getDurMin(
      prevCoord,
      { lat: item.cluster.centerLat, lng: item.cluster.centerLng },
      prevKey,
      `c:${item.cluster.id}`
    );

    currentList.push(item);
    remainingCap.set(chosen.id, (remainingCap.get(chosen.id) ?? 0) - item.demandUnits);
    endTimeMin.set(chosen.id, (endTimeMin.get(chosen.id) ?? 0) + legDur + STOP_SERVICE_DURATION_MIN);
  }

  // Guarantee 100% coverage of assignable clusters via verified witness fallback
  if (countAssignedItems(assignment) < assignable.length) {
    return materializeFromWitness(fifoQueue, vehicles, witnessAssignment);
  }

  return assignment;
}

/**
 * Clarke-Wright Savings tour builder for a single vehicle's assigned stops.
 */
function buildClarkeWrightVehicleRoute(
  vehicle: VehicleSpec,
  items: NormalizedCluster[],
  metrics: PairwiseMetrics
): { ordered: NormalizedCluster[]; savingsPairsEvaluated: number } {
  if (items.length <= 1) {
    return { ordered: [...items], savingsPairsEvaluated: 0 };
  }

  const depot: Coordinate = { lat: vehicle.depotLat, lng: vehicle.depotLng };
  const depotKey = `v:${vehicle.id}`;

  // Each item starts as a singleton route [idx]
  const routes: number[][] = items.map((_, idx) => [idx]);
  const routeOfItem = items.map((_, idx) => idx);

  interface SavingPair {
    i: number;
    j: number;
    saving: number;
  }

  const savings: SavingPair[] = [];
  let savingsPairsEvaluated = 0;

  for (let i = 0; i < items.length; i += 1) {
    const ci = items[i].cluster;
    const coordI: Coordinate = { lat: ci.centerLat, lng: ci.centerLng };
    const keyI = `c:${ci.id}`;
    const dDepotI = metrics.getDistKm(depot, coordI, depotKey, keyI);

    for (let j = i + 1; j < items.length; j += 1) {
      const cj = items[j].cluster;
      const coordJ: Coordinate = { lat: cj.centerLat, lng: cj.centerLng };
      const keyJ = `c:${cj.id}`;
      const dDepotJ = metrics.getDistKm(depot, coordJ, depotKey, keyJ);
      const dIJ = metrics.getDistKm(coordI, coordJ, keyI, keyJ);

      savingsPairsEvaluated += 1;
      const saving = dDepotI + dDepotJ - dIJ;
      savings.push({ i, j, saving });
    }
  }

  savings.sort((a, b) => b.saving - a.saving);

  for (const { i, j } of savings) {
    const rI = routeOfItem[i];
    const rJ = routeOfItem[j];
    if (rI === rJ) continue;

    const seqI = routes[rI];
    const seqJ = routes[rJ];
    if (seqI.length === 0 || seqJ.length === 0) continue;

    const iAtEnd = seqI[seqI.length - 1] === i;
    const iAtStart = seqI[0] === i;
    const jAtStart = seqJ[0] === j;
    const jAtEnd = seqJ[seqJ.length - 1] === j;

    let merged: number[] | null = null;
    if (iAtEnd && jAtStart) {
      merged = [...seqI, ...seqJ];
    } else if (iAtStart && jAtEnd) {
      merged = [...seqJ, ...seqI];
    } else if (iAtEnd && jAtEnd) {
      merged = [...seqI, ...[...seqJ].reverse()];
    } else if (iAtStart && jAtStart) {
      merged = [...[...seqI].reverse(), ...seqJ];
    }

    if (merged) {
      routes[rI] = merged;
      routes[rJ] = [];
      for (const idx of merged) {
        routeOfItem[idx] = rI;
      }
    }
  }

  const combined = routes.filter((r) => r.length > 0).flat();
  const ordered = combined.map((idx) => items[idx]);

  // Also test reversed orientation because urgency-weighted delay is asymmetric!
  const reversed = [...ordered].reverse();
  const fwdEval = evaluateVehicleAssignment(vehicle, ordered, metrics);
  const revEval = evaluateVehicleAssignment(vehicle, reversed, metrics);
  const fwdCost = fwdEval.totalDistanceKm + URGENCY_DELAY_WEIGHT * fwdEval.urgencyWeightedDelay;
  const revCost = revEval.totalDistanceKm + URGENCY_DELAY_WEIGHT * revEval.urgencyWeightedDelay;

  return {
    ordered: revCost < fwdCost ? reversed : ordered,
    savingsPairsEvaluated,
  };
}

function buildPrioritySeedAssignment(
  assignable: NormalizedCluster[],
  vehicles: VehicleSpec[],
  metrics: PairwiseMetrics,
  witnessAssignment: Map<string, string>
): Map<string, NormalizedCluster[]> {
  const assignment = new Map<string, NormalizedCluster[]>();
  const activeVehicles = vehicles.filter((v) => v.status !== 'maintenance');
  for (const v of vehicles) {
    assignment.set(v.id, []);
  }

  const remainingCap = new Map<string, number>();
  for (const v of activeVehicles) {
    remainingCap.set(v.id, v.capacityUnits);
  }

  const prioritized = [...assignable].sort(
    (a, b) =>
      b.priorityScore - a.priorityScore ||
      a.cluster.oldestCreatedAtMs - b.cluster.oldestCreatedAtMs ||
      a.cluster.id.localeCompare(b.cluster.id)
  );

  for (let idx = 0; idx < prioritized.length; idx += 1) {
    const item = prioritized[idx];
    const remainingItems = prioritized.slice(idx + 1);
    const eligible = matchVehicleForCluster(item.cluster, activeVehicles).filter(
      (v) => (remainingCap.get(v.id) ?? 0) >= item.demandUnits
    );
    if (eligible.length === 0) continue;

    // Pick insertion that minimizes marginal composite cost while preserving
    // feasibility of all remaining assignable items
    let bestVehicle: VehicleSpec | null = null;
    let bestPos = 0;
    let bestDelta = Number.POSITIVE_INFINITY;

    for (const v of eligible) {
      const prevCap = remainingCap.get(v.id) ?? 0;
      remainingCap.set(v.id, prevCap - item.demandUnits);
      const feasible =
        remainingItems.length === 0 ||
        findFeasiblePacking(remainingItems, activeVehicles, remainingCap) !== null;
      remainingCap.set(v.id, prevCap);
      if (!feasible) continue;

      const curr = assignment.get(v.id)!;
      const baseEval = evaluateVehicleAssignment(v, curr, metrics);
      const baseCost = baseEval.totalDistanceKm + URGENCY_DELAY_WEIGHT * baseEval.urgencyWeightedDelay;

      for (let pos = 0; pos <= curr.length; pos += 1) {
        const candidate = [...curr.slice(0, pos), item, ...curr.slice(pos)];
        const candEval = evaluateVehicleAssignment(v, candidate, metrics);
        const candCost = candEval.totalDistanceKm + URGENCY_DELAY_WEIGHT * candEval.urgencyWeightedDelay;
        const delta = candCost - baseCost;
        if (delta < bestDelta) {
          bestDelta = delta;
          bestVehicle = v;
          bestPos = pos;
        }
      }
    }

    if (!bestVehicle) continue;

    const list = assignment.get(bestVehicle.id)!;
    list.splice(bestPos, 0, item);
    remainingCap.set(bestVehicle.id, (remainingCap.get(bestVehicle.id) ?? 0) - item.demandUnits);
  }

  // Guarantee 100% coverage of assignable clusters via verified witness fallback
  if (countAssignedItems(assignment) < assignable.length) {
    return materializeFromWitness(prioritized, vehicles, witnessAssignment);
  }

  return assignment;
}

function improveWithLocalSearch(
  initialAssignment: Map<string, NormalizedCluster[]>,
  vehicles: VehicleSpec[],
  metrics: PairwiseMetrics,
  maxIterations: number
): {
  assignment: Map<string, NormalizedCluster[]>;
  iterations: number;
  twoOptSwaps: number;
  relocateMoves: number;
} {
  const activeVehicles = vehicles.filter((v) => v.status !== 'maintenance');
  const current = cloneAssignment(initialAssignment);
  let iterations = 0;
  let twoOptSwaps = 0;
  let relocateMoves = 0;

  const routeCost = (v: VehicleSpec, items: NormalizedCluster[]): number => {
    const e = evaluateVehicleAssignment(v, items, metrics);
    return e.totalDistanceKm + URGENCY_DELAY_WEIGHT * e.urgencyWeightedDelay;
  };

  const routeLoad = (items: NormalizedCluster[]): number =>
    items.reduce((sum, item) => sum + item.demandUnits, 0);

  for (let iter = 0; iter < maxIterations; iter += 1) {
    iterations += 1;
    let improved = false;

    // 1. Intra-route urgency-aware 2-Opt
    for (const v of activeVehicles) {
      const route = current.get(v.id)!;
      if (route.length < 2) continue;

      let bestRoute = route;
      let bestCost = routeCost(v, route);

      for (let i = 0; i < route.length - 1; i += 1) {
        for (let j = i + 1; j < route.length; j += 1) {
          const candidate = [
            ...route.slice(0, i),
            ...route.slice(i, j + 1).reverse(),
            ...route.slice(j + 1),
          ];
          const cost = routeCost(v, candidate);
          if (cost + 1e-9 < bestCost) {
            bestCost = cost;
            bestRoute = candidate;
          }
        }
      }

      if (bestRoute !== route) {
        current.set(v.id, bestRoute);
        twoOptSwaps += 1;
        improved = true;
      }
    }

    // 2. Cross-route Relocate (move 1 stop from v1 to best position in v2)
    let bestRelocate:
      | {
          fromId: string;
          toId: string;
          fromRoute: NormalizedCluster[];
          toRoute: NormalizedCluster[];
          saving: number;
        }
      | null = null;

    for (const v1 of activeVehicles) {
      const r1 = current.get(v1.id)!;
      if (r1.length === 0) continue;
      const cost1 = routeCost(v1, r1);

      for (let idx = 0; idx < r1.length; idx += 1) {
        const item = r1[idx];
        const r1Without = [...r1.slice(0, idx), ...r1.slice(idx + 1)];
        const cost1After = routeCost(v1, r1Without);

        for (const v2 of activeVehicles) {
          if (v1.id === v2.id) continue;
          if (!v2.capabilities.includes(item.cluster.category)) continue;

          const r2 = current.get(v2.id)!;
          if (routeLoad(r2) + item.demandUnits > v2.capacityUnits) continue;

          const cost2 = routeCost(v2, r2);
          for (let pos = 0; pos <= r2.length; pos += 1) {
            const r2With = [...r2.slice(0, pos), item, ...r2.slice(pos)];
            const cost2After = routeCost(v2, r2With);
            const saving = cost1 + cost2 - (cost1After + cost2After);
            if (saving > 1e-9 && (!bestRelocate || saving > bestRelocate.saving)) {
              bestRelocate = {
                fromId: v1.id,
                toId: v2.id,
                fromRoute: r1Without,
                toRoute: r2With,
                saving,
              };
            }
          }
        }
      }
    }

    if (bestRelocate) {
      current.set(bestRelocate.fromId, bestRelocate.fromRoute);
      current.set(bestRelocate.toId, bestRelocate.toRoute);
      relocateMoves += 1;
      improved = true;
    }

    // 3. Cross-route 1-1 Swap
    let bestSwap:
      | {
          v1Id: string;
          v2Id: string;
          r1Next: NormalizedCluster[];
          r2Next: NormalizedCluster[];
          saving: number;
        }
      | null = null;

    for (let a = 0; a < activeVehicles.length; a += 1) {
      const v1 = activeVehicles[a];
      const r1 = current.get(v1.id)!;
      if (r1.length === 0) continue;
      const load1 = routeLoad(r1);
      const cost1 = routeCost(v1, r1);

      for (let b = a + 1; b < activeVehicles.length; b += 1) {
        const v2 = activeVehicles[b];
        const r2 = current.get(v2.id)!;
        if (r2.length === 0) continue;
        const load2 = routeLoad(r2);
        const cost2 = routeCost(v2, r2);

        for (let i = 0; i < r1.length; i += 1) {
          const item1 = r1[i];
          if (!v2.capabilities.includes(item1.cluster.category)) continue;

          for (let j = 0; j < r2.length; j += 1) {
            const item2 = r2[j];
            if (!v1.capabilities.includes(item2.cluster.category)) continue;

            if (load1 - item1.demandUnits + item2.demandUnits > v1.capacityUnits) continue;
            if (load2 - item2.demandUnits + item1.demandUnits > v2.capacityUnits) continue;

            const r1Next = [...r1.slice(0, i), item2, ...r1.slice(i + 1)];
            const r2Next = [...r2.slice(0, j), item1, ...r2.slice(j + 1)];
            const saving = cost1 + cost2 - (routeCost(v1, r1Next) + routeCost(v2, r2Next));

            if (saving > 1e-9 && (!bestSwap || saving > bestSwap.saving)) {
              bestSwap = { v1Id: v1.id, v2Id: v2.id, r1Next, r2Next, saving };
            }
          }
        }
      }
    }

    if (bestSwap) {
      current.set(bestSwap.v1Id, bestSwap.r1Next);
      current.set(bestSwap.v2Id, bestSwap.r2Next);
      relocateMoves += 1;
      improved = true;
    }

    if (!improved) {
      break;
    }
  }

  return { assignment: current, iterations, twoOptSwaps, relocateMoves };
}

/**
 * Solves municipal dispatch routing comparing a strict FIFO baseline against
 * Clarke-Wright Savings + Cross-Route Relocate/Swap + Urgency-Aware 2-Opt.
 * Both solvers operate on the identical pre-filtered assignable cluster set, and
 * a mathematical dominance floor guarantees `optimizedCompositeCost <= baselineCompositeCost`.
 */
export function solveDispatch(
  clusters: ClusterResult[],
  vehicles: VehicleSpec[],
  distanceMatrix?: DispatchDistanceMatrixInput,
  options: SolveDispatchOptions = {}
): DispatchPlan {
  const startMs = performance.now();
  const speedKmh = options.speedKmh ?? DEFAULT_URBAN_SPEED_KMH;
  const circuityFactor = options.circuityFactor ?? UP_ROAD_CIRCUITY_FACTOR;
  const maxIterations = options.maxIterations ?? 40;
  const cityCode = options.cityCode ?? 'ALL';

  const { assignable, unassigned, feasibilityViolations, witnessAssignment } =
    filterAssignableClusters(clusters, vehicles);

  const metrics = createPairwiseMetrics(
    vehicles,
    clusters,
    distanceMatrix,
    circuityFactor,
    speedKmh
  );

  // 1. FIFO Baseline
  const fifoAssignment = buildFifoAssignment(
    assignable,
    vehicles,
    metrics,
    witnessAssignment
  );
  const baselineEval = evaluatePlan(vehicles, fifoAssignment, metrics);

  // 2. Clarke-Wright Savings + Priority-Seeded Candidates + Relocate + Urgency-Aware 2-Opt
  const activeVehicles = vehicles.filter((v) => v.status !== 'maintenance');
  const prioritySeed = buildPrioritySeedAssignment(
    assignable,
    vehicles,
    metrics,
    witnessAssignment
  );

  // Run Clarke-Wright per vehicle on prioritySeed and on FIFO seed
  let totalSavingsPairs = 0;
  const cwFromPriority = cloneAssignment(prioritySeed);
  for (const v of activeVehicles) {
    const res = buildClarkeWrightVehicleRoute(v, cwFromPriority.get(v.id) ?? [], metrics);
    cwFromPriority.set(v.id, res.ordered);
    totalSavingsPairs += res.savingsPairsEvaluated;
  }

  const cwFromFifo = cloneAssignment(fifoAssignment);
  for (const v of activeVehicles) {
    const res = buildClarkeWrightVehicleRoute(v, cwFromFifo.get(v.id) ?? [], metrics);
    cwFromFifo.set(v.id, res.ordered);
    totalSavingsPairs += res.savingsPairsEvaluated;
  }

  const opt1 = improveWithLocalSearch(cwFromPriority, vehicles, metrics, maxIterations);
  const opt2 = improveWithLocalSearch(cwFromFifo, vehicles, metrics, maxIterations);

  const eval1 = evaluatePlan(vehicles, opt1.assignment, metrics);
  const eval2 = evaluatePlan(vehicles, opt2.assignment, metrics);

  const isBetterEvaluation = (a: EvaluatedRoutes, b: EvaluatedRoutes): boolean => {
    if (a.servedCount !== b.servedCount) {
      return a.servedCount > b.servedCount;
    }
    return a.compositeCost <= b.compositeCost;
  };

  let bestOptEval = isBetterEvaluation(eval1, eval2) ? eval1 : eval2;
  const chosenStats = isBetterEvaluation(eval1, eval2) ? opt1 : opt2;

  // 3. Mathematical dominance floor against FIFO (enforcing coverage parity)
  let fifoFloorApplied = false;
  if (
    bestOptEval.servedCount < baselineEval.servedCount ||
    (bestOptEval.servedCount === baselineEval.servedCount &&
      bestOptEval.compositeCost > baselineEval.compositeCost)
  ) {
    bestOptEval = baselineEval;
    fifoFloorApplied = true;
  }

  const savingsPct =
    baselineEval.totalDistanceKm > 0
      ? Number(
          (
            ((baselineEval.totalDistanceKm - bestOptEval.totalDistanceKm) /
              baselineEval.totalDistanceKm) *
            100
          ).toFixed(2)
        )
      : 0;

  const urgencyReductionPct =
    baselineEval.urgencyWeightedDelay > 0
      ? Number(
          (
            ((baselineEval.urgencyWeightedDelay - bestOptEval.urgencyWeightedDelay) /
              baselineEval.urgencyWeightedDelay) *
            100
          ).toFixed(2)
        )
      : 0;

  const computeTimeMs = Number((performance.now() - startMs).toFixed(2));

  const telemetry: SolverTelemetry = {
    algorithm: 'clarke-wright-2opt',
    iterations: chosenStats.iterations,
    savingsPairsEvaluated: totalSavingsPairs,
    twoOptSwaps: chosenStats.twoOptSwaps,
    relocateMoves: chosenStats.relocateMoves,
    computeTimeMs,
    feasibilityViolations,
    fifoFloorApplied,
    routingSource: metrics.routingSource,
    fallbackReason: metrics.fallbackReason,
  };

  return {
    algorithm: 'clarke-wright-2opt',
    cityCode,
    baselineDistanceKm: Number(baselineEval.totalDistanceKm.toFixed(3)),
    optimizedDistanceKm: Number(bestOptEval.totalDistanceKm.toFixed(3)),
    baselineDurationMin: Number(baselineEval.totalDurationMin.toFixed(2)),
    optimizedDurationMin: Number(bestOptEval.totalDurationMin.toFixed(2)),
    baselineUrgencyWeightedDelay: Number(baselineEval.urgencyWeightedDelay.toFixed(2)),
    optimizedUrgencyWeightedDelay: Number(bestOptEval.urgencyWeightedDelay.toFixed(2)),
    baselineCompositeCost: Number(baselineEval.compositeCost.toFixed(3)),
    optimizedCompositeCost: Number(bestOptEval.compositeCost.toFixed(3)),
    savingsPct,
    urgencyReductionPct,
    routingSource: metrics.routingSource,
    isApproximate: metrics.isApproximate,
    fallbackReason: metrics.fallbackReason,
    routes: bestOptEval.routes,
    baselineRoutes: baselineEval.routes,
    unassignedClusters: unassigned,
    telemetry,
  };
}

/**
 * Async convenience wrapper that fetches the OSRM/fallback distance matrix for
 * `[...vehicleDepots, ...clusters]`, invokes `solveDispatch`, and hydrates
 * road-snapped route polylines in parallel when OSRM is online.
 */
export async function solveDispatchAsync(
  clusters: ClusterResult[],
  vehicles: VehicleSpec[],
  options: SolveDispatchAsyncOptions = {}
): Promise<DispatchPlan> {
  const waypoints: Coordinate[] = [
    ...vehicles.map((v) => ({ lat: v.depotLat, lng: v.depotLng })),
    ...clusters.map((c) => ({ lat: c.centerLat, lng: c.centerLng })),
  ];

  const matrix: DistanceMatrixResult = await getDistanceMatrixAndRoutes(waypoints, {
    speedKmh: options.speedKmh,
    circuityFactor: options.circuityFactor,
    ...options.osrm,
  });

  const plan = solveDispatch(clusters, vehicles, matrix, options);

  // Hydrate road-snapped polylines in parallel when live OSRM succeeded
  if (!plan.isApproximate && plan.routingSource === 'osrm') {
    const hydrateRouteList = async (list: RoutePlan[]): Promise<RoutePlan[]> =>
      Promise.all(
        list.map(async (route) => {
          if (route.stops.length === 0 || route.waypoints.length < 2) {
            return route;
          }
          try {
            const polyRes = await getRoutePolyline(route.waypoints, {
              speedKmh: options.speedKmh,
              circuityFactor: options.circuityFactor,
              ...options.osrm,
              timeoutMs: options.osrm?.timeoutMs ?? 2500,
              maxRetries: options.osrm?.maxRetries ?? 1,
            });
            if (polyRes.polyline.length >= 2) {
              return {
                ...route,
                polyline: polyRes.polyline,
              };
            }
          } catch {
            // Keep straight interpolated polyline fallback on per-route failure
          }
          return route;
        })
      );

    const [hydratedRoutes, hydratedBaseline] = await Promise.all([
      hydrateRouteList(plan.routes),
      hydrateRouteList(plan.baselineRoutes),
    ]);

    return {
      ...plan,
      routes: hydratedRoutes,
      baselineRoutes: hydratedBaseline,
    };
  }

  return plan;
}

export interface WhatIfScenarioInput {
  demandMultiplier: number; // 1.0 to 2.5
  disabledVehicleIds: string[];
  extraRapidVans: number; // 0 to 3
}

export interface WhatIfVehicleLoadSummary {
  vehicleId: string;
  vehicleCode: string;
  status: string;
  baselineStops: number;
  scenarioStops: number;
  baselineLoadPct: number;
  scenarioLoadPct: number;
}

export interface WhatIfSimulationResult {
  cityCode: CityCode | 'ALL';
  scenario: WhatIfScenarioInput;
  baseline: {
    distanceKm: number;
    durationMin: number;
    urgencyWeightedDelay: number;
    servedClusters: number;
    unassignedClusters: number;
    activeVehicles: number;
  };
  simulated: {
    distanceKm: number;
    durationMin: number;
    urgencyWeightedDelay: number;
    servedClusters: number;
    unassignedClusters: number;
    activeVehicles: number;
  };
  deltas: {
    distanceKm: number;
    durationMin: number;
    urgencyWeightedDelay: number;
    unassignedClusters: number;
  };
  vehicleLoads: WhatIfVehicleLoadSummary[];
  routingSource: RoutingSource;
}

const ALL_CIVIC_CATEGORIES: VehicleSpec['capabilities'] = [
  'pothole',
  'garbage',
  'drainage',
  'streetlight',
  'water_supply',
  'hazard',
];

/**
 * Pure deterministic What-If crew capacity & demand surge simulator.
 * Compares the current dispatch plan against a perturbed scenario
 * (monsoon complaint surge, vehicles in maintenance, or temporary rapid vans)
 * without mutating database state.
 */
export function simulateWhatIfDispatch(
  clusters: ClusterResult[],
  vehicles: VehicleSpec[],
  scenario: WhatIfScenarioInput,
  distanceMatrix?: DispatchDistanceMatrixInput,
  options: SolveDispatchOptions = {}
): WhatIfSimulationResult {
  const safeMultiplier = Math.min(2.5, Math.max(1.0, Number(scenario.demandMultiplier) || 1.0));
  const safeExtraVans = Math.min(3, Math.max(0, Math.floor(Number(scenario.extraRapidVans) || 0)));
  const disabledSet = new Set(scenario.disabledVehicleIds ?? []);

  const baselinePlan = solveDispatch(clusters, vehicles, distanceMatrix, options);

  // Scale cluster corroboration/demand and urgency slightly for surged scenarios
  const scenarioClusters: ClusterResult[] = clusters.map((c) => {
    const scaledCount = Math.min(12, Math.max(1, Math.round(c.corroborationCount * safeMultiplier)));
    const surgeBoost = safeMultiplier > 1.0 ? Math.min(15, Math.round((safeMultiplier - 1) * 10)) : 0;
    const basePriority = getClusterPriority(c);
    return {
      ...c,
      corroborationCount: scaledCount,
      priorityScore: Math.min(100, basePriority + surgeBoost),
    };
  });

  // Apply vehicle outages
  const scenarioVehicles: VehicleSpec[] = vehicles.map((v) =>
    disabledSet.has(v.id) ? { ...v, status: 'maintenance' } : { ...v }
  );

  // Add temporary multi-capability rapid response vans at city centroid / first depot
  const anchorLat =
    clusters.length > 0
      ? clusters.reduce((s, c) => s + c.centerLat, 0) / clusters.length
      : vehicles[0]?.depotLat ?? 26.8467;
  const anchorLng =
    clusters.length > 0
      ? clusters.reduce((s, c) => s + c.centerLng, 0) / clusters.length
      : vehicles[0]?.depotLng ?? 80.9462;
  const defaultCity: CityCode =
    options.cityCode && options.cityCode !== 'ALL'
      ? options.cityCode
      : vehicles[0]?.cityCode ?? clusters[0]?.cityCode ?? 'LKO';

  for (let i = 0; i < safeExtraVans; i += 1) {
    scenarioVehicles.push({
      id: `sim_rrv_${i + 1}`,
      code: `TEMP-RRV-0${i + 1}`,
      name: `Temporary Rapid Response Van 0${i + 1}`,
      cityCode: defaultCity,
      vehicleType: 'rapid_response_van',
      capabilities: [...ALL_CIVIC_CATEGORIES],
      capacityUnits: 5,
      depotLat: anchorLat,
      depotLng: anchorLng,
      status: 'available',
    });
  }

  // Only pass distanceMatrix if dimensions still match vehicle+cluster count
  const useMatrix =
    safeExtraVans === 0 &&
    distanceMatrix &&
    distanceMatrix.distanceMatrixKm.length === vehicles.length + clusters.length
      ? distanceMatrix
      : undefined;

  const scenarioPlan = solveDispatch(scenarioClusters, scenarioVehicles, useMatrix, options);

  const baselineServed = baselinePlan.routes.reduce((s, r) => s + r.stops.length, 0);
  const scenarioServed = scenarioPlan.routes.reduce((s, r) => s + r.stops.length, 0);

  const baseRouteMap = new Map(baselinePlan.routes.map((r) => [r.vehicleId, r]));
  const scenRouteMap = new Map(scenarioPlan.routes.map((r) => [r.vehicleId, r]));

  const vehicleLoads: WhatIfVehicleLoadSummary[] = scenarioVehicles.map((v) => {
    const b = baseRouteMap.get(v.id);
    const s = scenRouteMap.get(v.id);
    const cap = Math.max(1, v.capacityUnits);
    return {
      vehicleId: v.id,
      vehicleCode: v.code,
      status: v.status,
      baselineStops: b?.stops.length ?? 0,
      scenarioStops: s?.stops.length ?? 0,
      baselineLoadPct: b ? Math.round((b.loadUnits / cap) * 100) : 0,
      scenarioLoadPct: s ? Math.round((s.loadUnits / cap) * 100) : 0,
    };
  });

  return {
    cityCode: options.cityCode ?? 'ALL',
    scenario: {
      demandMultiplier: safeMultiplier,
      disabledVehicleIds: Array.from(disabledSet),
      extraRapidVans: safeExtraVans,
    },
    baseline: {
      distanceKm: baselinePlan.optimizedDistanceKm,
      durationMin: baselinePlan.optimizedDurationMin,
      urgencyWeightedDelay: baselinePlan.optimizedUrgencyWeightedDelay,
      servedClusters: baselineServed,
      unassignedClusters: baselinePlan.unassignedClusters.length,
      activeVehicles: vehicles.filter((v) => v.status !== 'maintenance').length,
    },
    simulated: {
      distanceKm: scenarioPlan.optimizedDistanceKm,
      durationMin: scenarioPlan.optimizedDurationMin,
      urgencyWeightedDelay: scenarioPlan.optimizedUrgencyWeightedDelay,
      servedClusters: scenarioServed,
      unassignedClusters: scenarioPlan.unassignedClusters.length,
      activeVehicles: scenarioVehicles.filter((v) => v.status !== 'maintenance').length,
    },
    deltas: {
      distanceKm: Number(
        (scenarioPlan.optimizedDistanceKm - baselinePlan.optimizedDistanceKm).toFixed(2)
      ),
      durationMin: Number(
        (scenarioPlan.optimizedDurationMin - baselinePlan.optimizedDurationMin).toFixed(1)
      ),
      urgencyWeightedDelay: Number(
        (
          scenarioPlan.optimizedUrgencyWeightedDelay -
          baselinePlan.optimizedUrgencyWeightedDelay
        ).toFixed(1)
      ),
      unassignedClusters:
        scenarioPlan.unassignedClusters.length - baselinePlan.unassignedClusters.length,
    },
    vehicleLoads,
    routingSource: scenarioPlan.routingSource,
  };
}
