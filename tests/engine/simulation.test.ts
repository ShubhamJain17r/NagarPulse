import { describe, expect, it } from 'vitest';
import {
  SERVICE_DURATION_SEC,
  computeSimulationSnapshot,
  type RoutePlan,
} from '@/engine';

const DEPOT = { lat: 26.8467, lng: 80.9462 };
const STOP_1 = { lat: 26.8557, lng: 80.9462 }; // ~1.0 km north of depot
const STOP_2 = { lat: 26.8557, lng: 80.9562 }; // ~1.0 km east of stop 1
const START_MS = Date.UTC(2026, 10, 1, 12, 0, 0);

function makeRoute(overrides: Partial<RoutePlan> = {}): RoutePlan {
  return {
    vehicleId: 'veh-1',
    vehicleCode: 'RC-01',
    vehicleName: 'Road Crew 01',
    vehicleType: 'road_crew',
    depotLat: DEPOT.lat,
    depotLng: DEPOT.lng,
    stops: [
      {
        clusterId: 'cls-1',
        h3Index: '883c20b1c1fffff',
        category: 'pothole',
        priorityScore: 80,
        demandUnits: 1,
        lat: STOP_1.lat,
        lng: STOP_1.lng,
        arrivalMin: 2.5,
        departureMin: 5.5,
        legDistanceKm: 1.0,
        legDurationMin: 2.5,
        routingSource: 'approximate-fallback',
        isApproximate: true,
      },
      {
        clusterId: 'cls-2',
        h3Index: '883c20b1c3fffff',
        category: 'pothole',
        priorityScore: 65,
        demandUnits: 1,
        lat: STOP_2.lat,
        lng: STOP_2.lng,
        arrivalMin: 8.0,
        departureMin: 11.0,
        legDistanceKm: 1.0,
        legDurationMin: 2.5,
        routingSource: 'approximate-fallback',
        isApproximate: true,
      },
    ],
    waypoints: [DEPOT, STOP_1, STOP_2, DEPOT],
    polyline: [
      [DEPOT.lng, DEPOT.lat],
      [STOP_1.lng, STOP_1.lat],
      [STOP_2.lng, STOP_2.lat],
      [DEPOT.lng, DEPOT.lat],
    ],
    totalDistanceKm: 3.4,
    totalDurationMin: 14,
    loadUnits: 2,
    capacityUnits: 4,
    routingSource: 'approximate-fallback',
    isApproximate: true,
    ...overrides,
  };
}

describe('Simulation Engine — Deterministic Fleet Movement', () => {
  it('produces identical deterministic snapshots for identical inputs', () => {
    const routes = [makeRoute()];
    const snapA = computeSimulationSnapshot(routes, START_MS, START_MS + 90_000, 30);
    const snapB = computeSimulationSnapshot(routes, START_MS, START_MS + 90_000, 30);
    expect(snapA).toEqual(snapB);
  });

  it('clamps elapsedSec to 0 when nowMs < simulationStartedAtMs', () => {
    const route = makeRoute();
    const frame = computeSimulationSnapshot([route], START_MS, START_MS - 45_000, 30);

    expect(frame.elapsedSec).toBe(0);
    expect(frame.vehicles).toHaveLength(1);
    const v = frame.vehicles[0];
    expect(v.lat).toBeCloseTo(DEPOT.lat, 6);
    expect(v.lng).toBeCloseTo(DEPOT.lng, 6);
    expect(v.progressPct).toBe(0);
    expect(v.status).toBe('en_route');
    expect(v.activeClusterId).toBe('cls-1');
  });

  it('handles 0-stop routes as available at depot with zero progress and null ETA', () => {
    const idleRoute = makeRoute({
      vehicleId: 'veh-idle',
      vehicleCode: 'IDLE-01',
      stops: [],
      waypoints: [DEPOT],
      polyline: [[DEPOT.lng, DEPOT.lat]],
      totalDistanceKm: 0,
      totalDurationMin: 0,
      loadUnits: 0,
    });

    const frame = computeSimulationSnapshot([idleRoute], START_MS, START_MS + 120_000, 28);
    expect(frame.vehicles[0]).toEqual({
      vehicleId: 'veh-idle',
      vehicleCode: 'IDLE-01',
      vehicleName: 'Road Crew 01',
      vehicleType: 'road_crew',
      lat: DEPOT.lat,
      lng: DEPOT.lng,
      headingDeg: 0,
      status: 'available',
      progressPct: 0,
      currentStopIndex: 0,
      totalStops: 0,
      completedStopIds: [],
      activeClusterId: null,
      etaNextStopSec: null,
    });
  });

  it('guards zero-distance segments against 0/0 and atan2(0,0) NaN values', () => {
    // Stop located at exact depot coordinates + second stop at same coordinates
    const zeroDistRoute = makeRoute({
      stops: [
        {
          clusterId: 'cls-zero-1',
          h3Index: '883c20b1c1fffff',
          category: 'pothole',
          priorityScore: 90,
          demandUnits: 1,
          lat: DEPOT.lat,
          lng: DEPOT.lng,
          arrivalMin: 0,
          departureMin: 3,
          legDistanceKm: 0,
          legDurationMin: 0,
          routingSource: 'approximate-fallback',
          isApproximate: true,
        },
        {
          clusterId: 'cls-zero-2',
          h3Index: '883c20b1c1fffff',
          category: 'pothole',
          priorityScore: 80,
          demandUnits: 1,
          lat: DEPOT.lat,
          lng: DEPOT.lng,
          arrivalMin: 3,
          departureMin: 6,
          legDistanceKm: 0,
          legDurationMin: 0,
          routingSource: 'approximate-fallback',
          isApproximate: true,
        },
      ],
    });

    for (const offsetSec of [0, 1, 90, 180, 250, 360, 1000]) {
      const frame = computeSimulationSnapshot(
        [zeroDistRoute],
        START_MS,
        START_MS + offsetSec * 1000,
        28
      );
      const v = frame.vehicles[0];
      expect(Number.isFinite(v.lat)).toBe(true);
      expect(Number.isFinite(v.lng)).toBe(true);
      expect(Number.isFinite(v.headingDeg)).toBe(true);
      expect(Number.isFinite(v.progressPct)).toBe(true);
      expect(v.lat).toBeCloseTo(DEPOT.lat, 6);
      expect(v.lng).toBeCloseTo(DEPOT.lng, 6);
    }
  });

  it('pauses for 180s servicing at each stop, interpolates en-route, and completes on return to depot', () => {
    expect(SERVICE_DURATION_SEC).toBe(180);

    // At 36 km/h (0.01 km/sec), 1.0 km leg takes exactly 100 seconds
    const speedKmh = 36;
    const route = makeRoute();

    // 1) Halfway to stop 1 (50s): en_route, lat halfway between DEPOT and STOP_1
    const midLeg1 = computeSimulationSnapshot([route], START_MS, START_MS + 50_000, speedKmh);
    const vMid1 = midLeg1.vehicles[0];
    expect(vMid1.status).toBe('en_route');
    expect(vMid1.currentStopIndex).toBe(0);
    expect(vMid1.activeClusterId).toBe('cls-1');
    expect(vMid1.lat).toBeCloseTo((DEPOT.lat + STOP_1.lat) / 2, 5);
    expect(vMid1.lng).toBeCloseTo(DEPOT.lng, 5);
    expect(vMid1.headingDeg).toBeCloseTo(0, 1); // due north
    expect(vMid1.etaNextStopSec).toBe(50);

    // 2) Servicing stop 1 (100s travel + 90s into 180s service = 190s)
    const servicing1 = computeSimulationSnapshot(
      [route],
      START_MS,
      START_MS + 190_000,
      speedKmh
    );
    const vServ1 = servicing1.vehicles[0];
    expect(vServ1.status).toBe('servicing');
    expect(vServ1.currentStopIndex).toBe(0);
    expect(vServ1.activeClusterId).toBe('cls-1');
    expect(vServ1.lat).toBeCloseTo(STOP_1.lat, 6);
    expect(vServ1.lng).toBeCloseTo(STOP_1.lng, 6);
    expect(vServ1.etaNextStopSec).toBe(0);
    expect(vServ1.completedStopIds).toEqual([]);

    // 3) En-route to stop 2 after 180s service pause completes (100 + 180 + 50 = 330s)
    const leg2 = computeSimulationSnapshot([route], START_MS, START_MS + 330_000, speedKmh);
    const vLeg2 = leg2.vehicles[0];
    expect(vLeg2.status).toBe('en_route');
    expect(vLeg2.currentStopIndex).toBe(1);
    expect(vLeg2.activeClusterId).toBe('cls-2');
    expect(vLeg2.completedStopIds).toEqual(['cls-1']);
    expect(vLeg2.headingDeg).toBeCloseTo(90, 1); // heading east

    // 4) Well past full lifecycle -> completed back at depot
    const completed = computeSimulationSnapshot(
      [route],
      START_MS,
      START_MS + 3_600_000,
      speedKmh
    );
    const vDone = completed.vehicles[0];
    expect(vDone.status).toBe('completed');
    expect(vDone.progressPct).toBe(100);
    expect(vDone.lat).toBeCloseTo(DEPOT.lat, 6);
    expect(vDone.lng).toBeCloseTo(DEPOT.lng, 6);
    expect(vDone.completedStopIds).toEqual(['cls-1', 'cls-2']);
    expect(vDone.activeClusterId).toBeNull();
    expect(vDone.etaNextStopSec).toBe(0);

    // 5) With loop: true and speedMultiplier: 5, truck wraps smoothly instead of staying completed
    const looped = computeSimulationSnapshot(
      [route],
      START_MS,
      START_MS + 3_600_000,
      speedKmh,
      { loop: true, speedMultiplier: 5 }
    );
    expect(looped.vehicles[0].status).not.toBe('completed');
    expect(looped.vehicles[0].progressPct).toBeLessThan(100);
    expect(looped.vehicles[0].progressPct).toBeGreaterThanOrEqual(0);
  });
});
