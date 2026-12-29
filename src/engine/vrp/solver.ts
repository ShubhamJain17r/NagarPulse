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

  // Reserve fleet capacity sequentially in FIFO order so every assignable cluster
  // is guaranteed to fit in BOTH the FIFO baseline and the Optimized solver.
  const remainingCapacity = new Map<string, number>();
  for (const v of activeVehicles) {
    remainingCapacity.set(v.id, v.capacityUnits);
  }

  const assignable: NormalizedCluster[] = [];
  for (const item of candidatePool) {
    const rankedVehicles = matchVehicleForCluster(item.cluster, activeVehicles);
    const chosen = rankedVehicles.find(
      (v) => (remainingCapacity.get(v.id) ?? 0) >= item.demandUnits
    );

    if (!chosen) {
      feasibilityViolations += 1;
      unassigned.push({
        clusterId: item.cluster.id,
        category: item.cluster.category,
        demandUnits: item.demandUnits,
        priorityScore: item.priorityScore,
        reason: 'CAPACITY_EXCEEDED',
        detail: `Remaining capable fleet capacity exhausted before cluster "${item.cluster.id}" (${item.demandUnits} units).`,
      });
      continue;
    }

    remainingCapacity.set(chosen.id, (remainingCapacity.get(chosen.id) ?? 0) - item.demandUnits);
    assignable.push(item);
  }

  return { assignable, unassigned, feasibilityViolations };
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

  for (const v of vehicles) {
    const items = assignment.get(v.id) ?? [];
    const evaluated = evaluateVehicleAssignment(v, items, metrics);
    const { urgencyWeightedDelay: routeDelay, ...routePlan } = evaluated;
    routes.push(routePlan);
    totalDistanceKm += routePlan.totalDistanceKm;
    totalDurationMin += routePlan.totalDurationMin;
    urgencyWeightedDelay += routeDelay;
  }

  const compositeCost = totalDistanceKm + URGENCY_DELAY_WEIGHT * urgencyWeightedDelay;
  return {
    routes,
    totalDistanceKm,
    totalDurationMin,
    urgencyWeightedDelay,
    compositeCost,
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

function buildFifoAssignment(
  assignable: NormalizedCluster[],
  vehicles: VehicleSpec[],
  metrics: PairwiseMetrics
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

  for (const item of fifoQueue) {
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

    const chosen = eligible[0];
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
  metrics: PairwiseMetrics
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

  for (const item of prioritized) {
    const eligible = matchVehicleForCluster(item.cluster, activeVehicles).filter(
      (v) => (remainingCap.get(v.id) ?? 0) >= item.demandUnits
    );
    if (eligible.length === 0) continue;

    // Pick insertion that minimizes marginal composite cost across eligible vehicles
    let bestVehicle = eligible[0];
    let bestPos = 0;
    let bestDelta = Number.POSITIVE_INFINITY;

    for (const v of eligible) {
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

    const list = assignment.get(bestVehicle.id)!;
    list.splice(bestPos, 0, item);
    remainingCap.set(bestVehicle.id, (remainingCap.get(bestVehicle.id) ?? 0) - item.demandUnits);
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

  const { assignable, unassigned, feasibilityViolations } = filterAssignableClusters(
    clusters,
    vehicles
  );

  const metrics = createPairwiseMetrics(
    vehicles,
    clusters,
    distanceMatrix,
    circuityFactor,
    speedKmh
  );

  // 1. FIFO Baseline
  const fifoAssignment = buildFifoAssignment(assignable, vehicles, metrics);
  const baselineEval = evaluatePlan(vehicles, fifoAssignment, metrics);

  // 2. Clarke-Wright Savings + Priority-Seeded Candidates + Relocate + Urgency-Aware 2-Opt
  const activeVehicles = vehicles.filter((v) => v.status !== 'maintenance');
  const prioritySeed = buildPrioritySeedAssignment(assignable, vehicles, metrics);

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

  let bestOptEval = eval1.compositeCost <= eval2.compositeCost ? eval1 : eval2;
  const chosenStats = eval1.compositeCost <= eval2.compositeCost ? opt1 : opt2;

  // 3. Mathematical dominance floor against FIFO
  let fifoFloorApplied = false;
  if (bestOptEval.compositeCost > baselineEval.compositeCost) {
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
 * `[...vehicleDepots, ...clusters]` before invoking `solveDispatch`.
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

  return solveDispatch(clusters, vehicles, matrix, options);
}
