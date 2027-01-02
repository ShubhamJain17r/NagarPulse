import { describe, expect, it, vi } from 'vitest';
import {
  OsrmLruTtlCache,
  canVehicleServeCluster,
  clusterDemandUnits,
  filterAssignableClusters,
  formatOsrmCoordinates,
  getDistanceMatrixAndRoutes,
  getRoutePolyline,
  matchVehicleForCluster,
  selectBestVehicleForCluster,
  simulateWhatIfDispatch,
  solveDispatch,
  solveDispatchAsync,
  type CivicCategory,
  type ClusterResult,
  type VehicleSpec,
  type VehicleType,
} from '@/engine';

const LKO_DEPOT = { lat: 26.8467, lng: 80.9462 };
const BASE_TIME_MS = Date.UTC(2026, 10, 1, 9, 0, 0);

function makeCluster(
  overrides: Partial<ClusterResult> & { id: string }
): ClusterResult {
  return {
    cityCode: 'LKO',
    category: 'pothole',
    h3Index: '883c20b1c1fffff',
    h3Cells: ['883c20b1c1fffff'],
    centerLat: 26.855,
    centerLng: 80.955,
    boundaryPolygon: [],
    incidentIds: [`${overrides.id}-inc-1`],
    incidents: [],
    corroborationCount: 1,
    oldestCreatedAtMs: BASE_TIME_MS,
    newestCreatedAtMs: BASE_TIME_MS,
    maxSeverity: 'medium',
    status: 'open',
    priorityScore: 50,
    ...overrides,
  };
}

function makeVehicle(
  overrides: Partial<VehicleSpec> & { id: string }
): VehicleSpec {
  return {
    code: overrides.id.toUpperCase(),
    name: `Unit ${overrides.id}`,
    cityCode: 'LKO',
    vehicleType: 'road_crew',
    capabilities: ['pothole'],
    capacityUnits: 6,
    depotLat: LKO_DEPOT.lat,
    depotLng: LKO_DEPOT.lng,
    status: 'available',
    ...overrides,
  };
}

describe('VRP Engine — Capability Matching & Feasibility', () => {
  it('excludes maintenance vehicles, prefers specialized crew over rapid_response_van, and checks capacity', () => {
    const cluster = makeCluster({
      id: 'cls-pothole',
      category: 'pothole',
      corroborationCount: 3, // demand = ceil(3/2) = 2
      centerLat: 26.86,
      centerLng: 80.96,
    });
    expect(clusterDemandUnits(cluster)).toBe(2);

    const maintenanceCrew = makeVehicle({
      id: 'v-maint',
      code: 'V-01',
      vehicleType: 'road_crew',
      capabilities: ['pothole'],
      status: 'maintenance',
    });
    const smallCrew = makeVehicle({
      id: 'v-small',
      code: 'V-02',
      vehicleType: 'road_crew',
      capabilities: ['pothole'],
      capacityUnits: 1,
    });
    const rapidVan = makeVehicle({
      id: 'v-rapid',
      code: 'V-03',
      vehicleType: 'rapid_response_van',
      capabilities: ['pothole', 'hazard', 'drainage'],
      capacityUnits: 5,
      depotLat: cluster.centerLat, // closer, but generalist
      depotLng: cluster.centerLng,
    });
    const specializedCrew = makeVehicle({
      id: 'v-spec',
      code: 'V-04',
      vehicleType: 'road_crew',
      capabilities: ['pothole'],
      capacityUnits: 5,
      depotLat: 26.83,
      depotLng: 80.93,
    });

    expect(canVehicleServeCluster(maintenanceCrew, cluster)).toBe(false);
    expect(canVehicleServeCluster(smallCrew, cluster)).toBe(false);
    expect(canVehicleServeCluster(rapidVan, cluster)).toBe(true);
    expect(canVehicleServeCluster(specializedCrew, cluster)).toBe(true);

    const ranked = matchVehicleForCluster(cluster, [
      maintenanceCrew,
      smallCrew,
      rapidVan,
      specializedCrew,
    ]);
    expect(ranked.map((v) => v.id)).toEqual(['v-spec', 'v-rapid']);
    expect(selectBestVehicleForCluster(cluster, [rapidVan, specializedCrew])?.id).toBe(
      'v-spec'
    );
  });

  it('rejects unassignable clusters with NO_CAPABLE_VEHICLE and CAPACITY_EXCEEDED', () => {
    const vehicles: VehicleSpec[] = [
      makeVehicle({
        id: 'v-road',
        vehicleType: 'road_crew',
        capabilities: ['pothole'],
        capacityUnits: 2,
      }),
      makeVehicle({
        id: 'v-maint-water',
        vehicleType: 'water_tanker_crew',
        capabilities: ['water_supply'],
        capacityUnits: 5,
        status: 'maintenance',
      }),
    ];

    const cNoCapable = makeCluster({
      id: 'c-water',
      category: 'water_supply', // only maintenance vehicle supports this
      corroborationCount: 1,
      oldestCreatedAtMs: BASE_TIME_MS,
    });
    const cTooLarge = makeCluster({
      id: 'c-huge-pothole',
      category: 'pothole',
      corroborationCount: 6, // demand = 3 > max capacity 2
      oldestCreatedAtMs: BASE_TIME_MS + 1000,
    });
    const cFit1 = makeCluster({
      id: 'c-fit-1',
      category: 'pothole',
      corroborationCount: 3, // demand = 2
      oldestCreatedAtMs: BASE_TIME_MS + 2000,
    });
    const cExhausted = makeCluster({
      id: 'c-exhausted',
      category: 'pothole',
      corroborationCount: 1, // demand = 1, remaining cap = 0
      oldestCreatedAtMs: BASE_TIME_MS + 3000,
    });

    const filtered = filterAssignableClusters(
      [cNoCapable, cTooLarge, cFit1, cExhausted],
      vehicles
    );

    expect(filtered.assignable.map((a) => a.cluster.id)).toEqual(['c-fit-1']);
    expect(filtered.feasibilityViolations).toBe(3);

    const reasonsById = new Map(
      filtered.unassigned.map((u) => [u.clusterId, u.reason])
    );
    expect(reasonsById.get('c-water')).toBe('NO_CAPABLE_VEHICLE');
    expect(reasonsById.get('c-huge-pothole')).toBe('CAPACITY_EXCEEDED');
    expect(reasonsById.get('c-exhausted')).toBe('CAPACITY_EXCEEDED');
  });
});

describe('VRP Engine — Shared Assignable Set & Composite Cost Dominance', () => {
  it.each<{
    name: string;
    vehicles: VehicleSpec[];
    clusters: ClusterResult[];
  }>([
    {
      name: 'single-depot multi-stop priority inversion scenario',
      vehicles: [
        makeVehicle({
          id: 'v-1',
          vehicleType: 'road_crew',
          capabilities: ['pothole', 'hazard'],
          capacityUnits: 12,
          depotLat: 26.8467,
          depotLng: 80.9462,
        }),
      ],
      clusters: [
        // Older low-priority far cluster vs newer critical nearby cluster
        makeCluster({
          id: 'c-far-low',
          category: 'pothole',
          centerLat: 26.92,
          centerLng: 81.03,
          priorityScore: 18,
          oldestCreatedAtMs: BASE_TIME_MS,
        }),
        makeCluster({
          id: 'c-near-crit',
          category: 'hazard',
          centerLat: 26.85,
          centerLng: 80.95,
          priorityScore: 96,
          oldestCreatedAtMs: BASE_TIME_MS + 60_000,
        }),
        makeCluster({
          id: 'c-mid-high',
          category: 'pothole',
          centerLat: 26.88,
          centerLng: 80.99,
          priorityScore: 78,
          oldestCreatedAtMs: BASE_TIME_MS + 120_000,
        }),
        makeCluster({
          id: 'c-east-med',
          category: 'pothole',
          centerLat: 26.86,
          centerLng: 81.01,
          priorityScore: 52,
          oldestCreatedAtMs: BASE_TIME_MS + 180_000,
        }),
      ],
    },
    {
      name: 'heterogeneous multi-depot / mixed capacity / specialized + generalist fleet',
      vehicles: [
        makeVehicle({
          id: 'v-road-north',
          code: 'RC-N',
          vehicleType: 'road_crew',
          capabilities: ['pothole'],
          capacityUnits: 3,
          depotLat: 26.89,
          depotLng: 80.94,
        }),
        makeVehicle({
          id: 'v-drain-south',
          code: 'DJ-S',
          vehicleType: 'desilting_jetter',
          capabilities: ['drainage'],
          capacityUnits: 3,
          depotLat: 26.81,
          depotLng: 80.9,
        }),
        makeVehicle({
          id: 'v-rapid-center',
          code: 'RR-C',
          vehicleType: 'rapid_response_van',
          capabilities: ['pothole', 'drainage', 'hazard'],
          capacityUnits: 4,
          depotLat: 26.8467,
          depotLng: 80.9462,
        }),
      ],
      clusters: [
        makeCluster({
          id: 'c-1',
          category: 'pothole',
          centerLat: 26.815,
          centerLng: 80.905,
          corroborationCount: 2,
          priorityScore: 85,
          oldestCreatedAtMs: BASE_TIME_MS,
        }),
        makeCluster({
          id: 'c-2',
          category: 'drainage',
          centerLat: 26.892,
          centerLng: 80.942,
          corroborationCount: 2,
          priorityScore: 90,
          oldestCreatedAtMs: BASE_TIME_MS + 10_000,
        }),
        makeCluster({
          id: 'c-3',
          category: 'pothole',
          centerLat: 26.895,
          centerLng: 80.945,
          corroborationCount: 2,
          priorityScore: 40,
          oldestCreatedAtMs: BASE_TIME_MS + 20_000,
        }),
        makeCluster({
          id: 'c-4',
          category: 'hazard',
          centerLat: 26.848,
          centerLng: 80.948,
          corroborationCount: 1,
          priorityScore: 95,
          oldestCreatedAtMs: BASE_TIME_MS + 30_000,
        }),
        makeCluster({
          id: 'c-5',
          category: 'drainage',
          centerLat: 26.812,
          centerLng: 80.898,
          corroborationCount: 2,
          priorityScore: 60,
          oldestCreatedAtMs: BASE_TIME_MS + 40_000,
        }),
      ],
    },
  ])(
    'maintains shared assignable set and optimizedCompositeCost <= baselineCompositeCost for $name',
    ({ vehicles, clusters }) => {
      const plan = solveDispatch(clusters, vehicles, undefined, { cityCode: 'LKO' });

      const baselineAssignedIds = plan.baselineRoutes
        .flatMap((r) => r.stops.map((s) => s.clusterId))
        .sort();
      const optimizedAssignedIds = plan.routes
        .flatMap((r) => r.stops.map((s) => s.clusterId))
        .sort();

      // Exact same assignable cluster set between baseline and optimized
      expect(optimizedAssignedIds).toEqual(baselineAssignedIds);

      // Composite cost mathematical dominance
      expect(plan.optimizedCompositeCost).toBeLessThanOrEqual(
        plan.baselineCompositeCost
      );

      // Capacity and capability invariants on every route
      const vehicleMap = new Map(vehicles.map((v) => [v.id, v]));
      for (const route of plan.routes) {
        const spec = vehicleMap.get(route.vehicleId)!;
        expect(route.loadUnits).toBeLessThanOrEqual(spec.capacityUnits);
        for (const stop of route.stops) {
          expect(spec.capabilities).toContain(stop.category as CivicCategory);
        }
      }

      expect(plan.telemetry.algorithm).toBe('clarke-wright-2opt');
      expect(plan.routingSource).toBe('approximate-fallback');
      expect(plan.isApproximate).toBe(true);
    }
  );
});

describe('Routing Engine — OSRM URL Order, Short-Circuit, LRU+TTL Cache, Retry & Fallback', () => {
  it('formats OSRM coordinates strictly in lng,lat order', () => {
    const formatted = formatOsrmCoordinates([
      { lat: 26.8467, lng: 80.9462 },
      { lat: 25.3069, lng: 83.0104 },
    ]);
    expect(formatted).toBe('80.9462,26.8467;83.0104,25.3069');
  });

  it('short-circuits waypoints.length < 2 with zero network calls', async () => {
    const fetchSpy = vi.fn<typeof fetch>();

    const emptyMatrix = await getDistanceMatrixAndRoutes([], {
      baseUrl: 'http://osrm.local',
      fetchFn: fetchSpy,
    });
    expect(emptyMatrix.distanceMatrixKm).toEqual([]);
    expect(emptyMatrix.legs).toEqual([]);

    const singleMatrix = await getDistanceMatrixAndRoutes(
      [{ lat: 26.8467, lng: 80.9462 }],
      { baseUrl: 'http://osrm.local', fetchFn: fetchSpy }
    );
    expect(singleMatrix.distanceMatrixKm).toEqual([[0]]);
    expect(singleMatrix.durationMatrixMin).toEqual([[0]]);

    const singleRoute = await getRoutePolyline(
      [{ lat: 26.8467, lng: 80.9462 }],
      { baseUrl: 'http://osrm.local', fetchFn: fetchSpy }
    );
    expect(singleRoute.distanceKm).toBe(0);
    expect(singleRoute.polyline).toEqual([[80.9462, 26.8467]]);

    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('enforces true LRU reordering on cache hit and expires entries after TTL', () => {
    const cache = new OsrmLruTtlCache(2, 1000);
    cache.set('k1', 'v1', 100);
    cache.set('k2', 'v2', 100);

    // Hit k1 -> promotes k1 to tail so k2 becomes least recently used
    expect(cache.get<string>('k1', 200)).toBe('v1');
    expect(cache.keys()).toEqual(['k2', 'k1']);

    // Inserting k3 evicts k2 (LRU), keeping k1
    cache.set('k3', 'v3', 250);
    expect(cache.get<string>('k2', 300)).toBeUndefined();
    expect(cache.get<string>('k1', 300)).toBe('v1');
    expect(cache.get<string>('k3', 300)).toBe('v3');

    // TTL expiration: k1 expires after 100 + 1000 = 1100
    expect(cache.get<string>('k1', 1100)).toBe('v1');
    expect(cache.get<string>('k1', 1101)).toBeUndefined();
  });

  it('retries 5xx errors and succeeds, while NEVER retrying 4xx errors', async () => {
    const waypoints = [
      { lat: 26.8467, lng: 80.9462 },
      { lat: 26.86, lng: 80.98 },
    ];

    // 5xx retry test: 2 failures then 200 Ok
    let attempt5xx = 0;
    let capturedUrl = '';
    const fetch5xxThenOk = vi.fn<typeof fetch>(async (url) => {
      capturedUrl = String(url);
      attempt5xx += 1;
      if (attempt5xx <= 2) {
        return new Response('Upstream error', { status: 503 });
      }
      return new Response(
        JSON.stringify({
          code: 'Ok',
          distances: [
            [0, 4200],
            [4200, 0],
          ],
          durations: [
            [0, 540],
            [540, 0],
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    });

    const resOk = await getDistanceMatrixAndRoutes(waypoints, {
      baseUrl: 'http://osrm.local',
      maxRetries: 2,
      retryBaseDelayMs: 1,
      fetchFn: fetch5xxThenOk,
      cache: new OsrmLruTtlCache(),
    });

    expect(attempt5xx).toBe(3);
    expect(capturedUrl).toContain('80.9462,26.8467;80.98,26.86');
    expect(resOk.routingSource).toBe('osrm');
    expect(resOk.isApproximate).toBe(false);
    expect(resOk.distanceMatrixKm[0][1]).toBeCloseTo(4.2, 4);
    expect(resOk.durationMatrixMin[0][1]).toBeCloseTo(9, 4);

    // 4xx non-retry test: called exactly once, immediately falls back
    const fetch4xx = vi.fn<typeof fetch>(async () => {
      return new Response('Bad Request', { status: 400 });
    });

    const res4xx = await getDistanceMatrixAndRoutes(waypoints, {
      baseUrl: 'http://osrm.local',
      maxRetries: 2,
      retryBaseDelayMs: 1,
      fetchFn: fetch4xx,
      cache: new OsrmLruTtlCache(),
    });

    expect(fetch4xx).toHaveBeenCalledTimes(1);
    expect(res4xx.routingSource).toBe('approximate-fallback');
    expect(res4xx.isApproximate).toBe(true);
    expect(res4xx.fallbackReason).toContain('400');
  });

  it('handles AbortController timeouts and falls back with approximate-fallback label', async () => {
    const fetchTimeout = vi.fn<typeof fetch>((_url, init) => {
      return new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          reject(new DOMException('The operation was aborted', 'AbortError'));
        });
      });
    });

    const res = await getDistanceMatrixAndRoutes(
      [
        { lat: 26.8467, lng: 80.9462 },
        { lat: 26.87, lng: 80.99 },
      ],
      {
        baseUrl: 'http://osrm.local',
        timeoutMs: 15,
        maxRetries: 1,
        retryBaseDelayMs: 1,
        fetchFn: fetchTimeout,
        cache: new OsrmLruTtlCache(),
      }
    );

    expect(fetchTimeout).toHaveBeenCalledTimes(2);
    expect(res.routingSource).toBe('approximate-fallback');
    expect(res.isApproximate).toBe(true);
    expect(res.distanceMatrixKm[0][1]).toBeGreaterThan(0);
  });

  it('applies per-leg fallback on partial NoRoute matrix legs and on route NoRoute', async () => {
    const waypoints = [
      { lat: 26.8467, lng: 80.9462 },
      { lat: 26.86, lng: 80.97 },
      { lat: 26.88, lng: 81.0 },
    ];

    const partialNoRouteFetch = vi.fn<typeof fetch>(async () => {
      return new Response(
        JSON.stringify({
          code: 'Ok',
          distances: [
            [0, 3000, 6000],
            [3000, 0, null], // leg 1->2 NoRoute
            [6000, 3500, 0],
          ],
          durations: [
            [0, 400, 800],
            [400, 0, null],
            [800, 420, 0],
          ],
        }),
        { status: 200 }
      );
    });

    const cache = new OsrmLruTtlCache();
    const matrix = await getDistanceMatrixAndRoutes(waypoints, {
      baseUrl: 'http://osrm.local',
      fetchFn: partialNoRouteFetch,
      cache,
    });

    expect(matrix.legs[0].routingSource).toBe('osrm');
    expect(matrix.legs[0].isApproximate).toBe(false);
    expect(matrix.legs[1].routingSource).toBe('approximate-fallback');
    expect(matrix.legs[1].isApproximate).toBe(true);
    expect(matrix.routingSource).toBe('approximate-fallback');
    expect(matrix.isApproximate).toBe(true);
    expect(matrix.fallbackReason).toContain('NoRoute');

    // Second identical call hits cache
    const cachedMatrix = await getDistanceMatrixAndRoutes(waypoints, {
      baseUrl: 'http://osrm.local',
      fetchFn: partialNoRouteFetch,
      cache,
    });
    expect(cachedMatrix.cacheHit).toBe(true);
    expect(partialNoRouteFetch).toHaveBeenCalledTimes(1);

    // Route polyline NoRoute fallback
    const noRouteFetch = vi.fn<typeof fetch>(async () => {
      return new Response(JSON.stringify({ code: 'NoRoute', routes: [] }), {
        status: 200,
      });
    });
    const routeRes = await getRoutePolyline(waypoints, {
      baseUrl: 'http://osrm.local',
      fetchFn: noRouteFetch,
      cache: new OsrmLruTtlCache(),
    });
    expect(routeRes.routingSource).toBe('approximate-fallback');
    expect(routeRes.isApproximate).toBe(true);
    expect(routeRes.fallbackReason).toContain('NoRoute');
    expect(routeRes.polyline.length).toBeGreaterThan(2);
  });

  it('integrates solveDispatchAsync with OSRM matrix responses', async () => {
    const vehicles: VehicleSpec[] = [
      makeVehicle({
        id: 'v-1',
        vehicleType: 'road_crew' as VehicleType,
        capabilities: ['pothole'],
        capacityUnits: 5,
      }),
    ];
    const clusters: ClusterResult[] = [
      makeCluster({ id: 'c-a', centerLat: 26.86, centerLng: 80.96, priorityScore: 70 }),
      makeCluster({ id: 'c-b', centerLat: 26.88, centerLng: 80.99, priorityScore: 90 }),
    ];

    const osrmFetch = vi.fn<typeof fetch>(async () => {
      return new Response(
        JSON.stringify({
          code: 'Ok',
          distances: [
            [0, 2500, 6000],
            [2500, 0, 3800],
            [6000, 3800, 0],
          ],
          durations: [
            [0, 300, 720],
            [300, 0, 480],
            [720, 480, 0],
          ],
        }),
        { status: 200 }
      );
    });

    const plan = await solveDispatchAsync(clusters, vehicles, {
      cityCode: 'LKO',
      osrm: {
        baseUrl: 'http://osrm.local',
        fetchFn: osrmFetch,
        cache: new OsrmLruTtlCache(),
      },
    });

    expect(plan.routingSource).toBe('osrm');
    expect(plan.isApproximate).toBe(false);
    expect(plan.optimizedCompositeCost).toBeLessThanOrEqual(plan.baselineCompositeCost);
    expect(plan.routes[0].stops).toHaveLength(2);
  });
});

describe('VRP Engine — Gate 2 Coverage, Capacity Fragmentation & Negative-TTL Recovery Regressions', () => {
  it('Counterexample A: handles heterogeneous capabilities via exact packing so all 3 clusters are served', () => {
    const vehicles: VehicleSpec[] = [
      makeVehicle({
        id: 'V1',
        code: 'V1',
        vehicleType: 'road_crew',
        capabilities: ['pothole', 'hazard'],
        capacityUnits: 4,
      }),
      makeVehicle({
        id: 'V2',
        code: 'V2',
        vehicleType: 'electrical_ladder_van',
        capabilities: ['streetlight', 'hazard'],
        capacityUnits: 4,
      }),
    ];

    const clusters: ClusterResult[] = [
      makeCluster({
        id: 'C0',
        category: 'streetlight',
        corroborationCount: 1, // demand 1
        oldestCreatedAtMs: 100,
        priorityScore: 50,
      }),
      makeCluster({
        id: 'C1',
        category: 'hazard',
        corroborationCount: 5, // demand 3
        oldestCreatedAtMs: 200,
        priorityScore: 90,
      }),
      makeCluster({
        id: 'C2',
        category: 'pothole',
        corroborationCount: 7, // demand 4
        oldestCreatedAtMs: 300,
        priorityScore: 70,
      }),
    ];

    const plan = solveDispatch(clusters, vehicles, undefined, { cityCode: 'LKO' });
    const baselineServed = plan.baselineRoutes.reduce((s, r) => s + r.stops.length, 0);
    const optServed = plan.routes.reduce((s, r) => s + r.stops.length, 0);

    expect(plan.unassignedClusters).toEqual([]);
    expect(baselineServed).toBe(3);
    expect(optServed).toBe(3);
    expect(plan.optimizedCompositeCost).toBeLessThanOrEqual(plan.baselineCompositeCost);
  });

  it('Counterexample B: prevents capacity fragmentation so all 3 pothole clusters are served', () => {
    const vehicles: VehicleSpec[] = [
      makeVehicle({
        id: 'vA',
        code: 'VA',
        vehicleType: 'road_crew',
        capabilities: ['pothole'],
        capacityUnits: 4,
        depotLat: 26.84,
        depotLng: 80.94,
      }),
      makeVehicle({
        id: 'vB',
        code: 'VB',
        vehicleType: 'road_crew',
        capabilities: ['pothole'],
        capacityUnits: 4,
        depotLat: 26.86,
        depotLng: 80.96,
      }),
    ];

    const clusters: ClusterResult[] = [
      makeCluster({
        id: 'c1',
        category: 'pothole',
        corroborationCount: 3, // demand 2
        centerLat: 26.841,
        centerLng: 80.941,
        priorityScore: 50,
        oldestCreatedAtMs: 1000,
      }),
      makeCluster({
        id: 'c2',
        category: 'pothole',
        corroborationCount: 3, // demand 2
        centerLat: 26.842,
        centerLng: 80.942,
        priorityScore: 50,
        oldestCreatedAtMs: 2000,
      }),
      makeCluster({
        id: 'c3',
        category: 'pothole',
        corroborationCount: 5, // demand 3
        centerLat: 26.95,
        centerLng: 81.05,
        priorityScore: 95,
        oldestCreatedAtMs: 3000,
      }),
    ];

    const plan = solveDispatch(clusters, vehicles, undefined, { cityCode: 'LKO' });
    const baselineServed = plan.baselineRoutes.reduce((s, r) => s + r.stops.length, 0);
    const optServed = plan.routes.reduce((s, r) => s + r.stops.length, 0);

    expect(plan.unassignedClusters).toEqual([]);
    expect(baselineServed).toBe(3);
    expect(optServed).toBe(3);
    expect(plan.optimizedCompositeCost).toBeLessThanOrEqual(plan.baselineCompositeCost);
  });

  it('satisfies full assignable coverage parity and composite cost dominance across 50 deterministic random heterogeneous trials', () => {
    let seed = 0x20261229;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    const randInt = (min: number, max: number) =>
      Math.floor(rand() * (max - min + 1)) + min;

    const allCategories: CivicCategory[] = [
      'pothole',
      'garbage',
      'drainage',
      'streetlight',
      'water_supply',
      'hazard',
    ];
    const vehicleTypes: VehicleType[] = [
      'road_crew',
      'compactor_truck',
      'desilting_jetter',
      'electrical_ladder_van',
      'water_tanker_crew',
      'rapid_response_van',
    ];

    for (let trial = 0; trial < 50; trial += 1) {
      const numVehicles = randInt(2, 4);
      const vehicles: VehicleSpec[] = Array.from({ length: numVehicles }, (_, idx) => {
        const capCount = randInt(1, 3);
        const caps = Array.from(
          new Set(
            Array.from({ length: capCount }, () => allCategories[randInt(0, 5)])
          )
        );
        return makeVehicle({
          id: `t${trial}-v${idx}`,
          code: `T${trial}-V${idx}`,
          vehicleType: vehicleTypes[randInt(0, vehicleTypes.length - 1)],
          capabilities: caps,
          capacityUnits: randInt(3, 8),
          depotLat: 26.82 + rand() * 0.08,
          depotLng: 80.9 + rand() * 0.1,
          status: idx === numVehicles - 1 && rand() < 0.2 ? 'maintenance' : 'available',
        });
      });

      const numClusters = randInt(3, 9);
      const clusters: ClusterResult[] = Array.from({ length: numClusters }, (_, idx) =>
        makeCluster({
          id: `t${trial}-c${idx}`,
          category: allCategories[randInt(0, 5)],
          corroborationCount: randInt(1, 7), // demand 1..4
          centerLat: 26.8 + rand() * 0.14,
          centerLng: 80.88 + rand() * 0.14,
          priorityScore: randInt(10, 100),
          oldestCreatedAtMs: BASE_TIME_MS + randInt(0, 1000) * 1000,
        })
      );

      const { assignable } = filterAssignableClusters(clusters, vehicles);
      const plan = solveDispatch(clusters, vehicles, undefined, { cityCode: 'LKO' });

      const baselineServed = plan.baselineRoutes.reduce((s, r) => s + r.stops.length, 0);
      const optServed = plan.routes.reduce((s, r) => s + r.stops.length, 0);

      expect(baselineServed, `trial ${trial} baselineServed`).toBe(assignable.length);
      expect(optServed, `trial ${trial} optServed`).toBe(assignable.length);
      expect(plan.optimizedCompositeCost, `trial ${trial} dominance`).toBeLessThanOrEqual(
        plan.baselineCompositeCost
      );
    }
  });

  it('expires transient OSRM 5xx/timeout fallback after 15s negative TTL and recovers to osrm', async () => {
    let clockMs = 1_000_000;
    let shouldFail = true;
    const waypoints = [
      { lat: 26.8467, lng: 80.9462 },
      { lat: 26.865, lng: 80.975 },
    ];

    const fetchMock = vi.fn<typeof fetch>(async () => {
      if (shouldFail) {
        return new Response('Upstream unavailable', { status: 503 });
      }
      return new Response(
        JSON.stringify({
          code: 'Ok',
          distances: [
            [0, 3600],
            [3600, 0],
          ],
          durations: [
            [0, 480],
            [480, 0],
          ],
        }),
        { status: 200 }
      );
    });

    const cache = new OsrmLruTtlCache();
    const baseOpts = {
      baseUrl: 'http://osrm.local',
      maxRetries: 1,
      retryBaseDelayMs: 1,
      fetchFn: fetchMock,
      cache,
      nowMs: () => clockMs,
    };

    // 1. Initial 503 triggers fallback cached for transientFailureTtlMs (15s)
    const first = await getDistanceMatrixAndRoutes(waypoints, baseOpts);
    expect(first.routingSource).toBe('approximate-fallback');
    expect(first.isApproximate).toBe(true);
    expect(first.cacheHit).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(2);

    // 2. Within 15s negative TTL -> served from cache without hitting OSRM
    shouldFail = false;
    clockMs += 5_000;
    const withinTtl = await getDistanceMatrixAndRoutes(waypoints, baseOpts);
    expect(withinTtl.cacheHit).toBe(true);
    expect(withinTtl.routingSource).toBe('approximate-fallback');
    expect(fetchMock).toHaveBeenCalledTimes(2);

    // 3. Past 15s negative TTL -> cache expired, retries OSRM and recovers to 'osrm'
    clockMs += 10_001; // total +15,001 ms
    const recovered = await getDistanceMatrixAndRoutes(waypoints, baseOpts);
    expect(recovered.cacheHit).toBe(false);
    expect(recovered.routingSource).toBe('osrm');
    expect(recovered.isApproximate).toBe(false);
    expect(recovered.distanceMatrixKm[0][1]).toBeCloseTo(3.6, 4);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('simulates What-If monsoon surge, vehicle outages, and extra rapid vans cleanly', () => {
    const vehicles: VehicleSpec[] = [
      {
        id: 'v1',
        code: 'UP32-101',
        name: 'Road Alpha',
        cityCode: 'LKO',
        vehicleType: 'road_crew',
        capabilities: ['pothole'],
        capacityUnits: 4,
        depotLat: 26.84,
        depotLng: 80.94,
        status: 'available',
      },
    ];
    const clusters: ClusterResult[] = [
      makeCluster({
        id: 'c1',
        category: 'pothole',
        centerLat: 26.88,
        centerLng: 81.02,
        corroborationCount: 2,
        priorityScore: 70,
        oldestCreatedAtMs: BASE_TIME_MS,
      }),
      makeCluster({
        id: 'c2',
        category: 'pothole',
        centerLat: 26.81,
        centerLng: 80.89,
        corroborationCount: 2,
        priorityScore: 60,
        oldestCreatedAtMs: BASE_TIME_MS + 60_000,
      }),
    ];

    // Outage with 0 extra vans -> unassigned hotspots increase
    const outage = simulateWhatIfDispatch(
      clusters,
      vehicles,
      { demandMultiplier: 1.5, disabledVehicleIds: ['v1'], extraRapidVans: 0 },
      undefined,
      { cityCode: 'LKO' }
    );
    expect(outage.baseline.servedClusters).toBe(2);
    expect(outage.simulated.servedClusters).toBe(0);
    expect(outage.simulated.unassignedClusters).toBe(2);

    // Outage + 1 rapid van -> restores full coverage
    const recovered = simulateWhatIfDispatch(
      clusters,
      vehicles,
      { demandMultiplier: 1.0, disabledVehicleIds: ['v1'], extraRapidVans: 1 },
      undefined,
      { cityCode: 'LKO' }
    );
    expect(recovered.simulated.servedClusters).toBe(2);
    expect(recovered.simulated.unassignedClusters).toBe(0);
    expect(recovered.vehicleLoads.some((v) => v.vehicleCode.startsWith('TEMP-RRV'))).toBe(true);
  });
});
