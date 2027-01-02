import { Coordinate, RoutePlan, SimulationFrame, VehicleSimulationState } from '../types';
import { haversineMeters } from '../spatial/h3';
import { DEFAULT_URBAN_SPEED_KMH } from '../routing/osrm';

export const SERVICE_DURATION_SEC = 180;
const ZERO_DISTANCE_EPSILON_METERS = 1e-3;

function toRadians(deg: number): number {
  return (deg * Math.PI) / 180;
}

function computeBearingDeg(
  from: Coordinate,
  to: Coordinate,
  fallbackHeadingDeg: number
): number {
  const dist = haversineMeters(from.lat, from.lng, to.lat, to.lng);
  if (!Number.isFinite(dist) || dist < ZERO_DISTANCE_EPSILON_METERS) {
    return fallbackHeadingDeg;
  }

  const dLon = toRadians(to.lng - from.lng);
  const lat1 = toRadians(from.lat);
  const lat2 = toRadians(to.lat);

  const y = Math.sin(dLon) * Math.cos(lat2);
  const x =
    Math.cos(lat1) * Math.sin(lat2) -
    Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLon);

  if (Math.abs(x) < 1e-12 && Math.abs(y) < 1e-12) {
    return fallbackHeadingDeg;
  }

  const rawDeg = (Math.atan2(y, x) * 180) / Math.PI;
  if (!Number.isFinite(rawDeg)) {
    return fallbackHeadingDeg;
  }
  return ((rawDeg % 360) + 360) % 360;
}

interface TimelineSegment {
  kind: 'travel' | 'service';
  startSec: number;
  endSec: number;
  from: Coordinate;
  to: Coordinate;
  stopIndex: number;
  clusterId: string | null;
}

function simulateVehicleRoute(
  route: RoutePlan,
  elapsedSec: number,
  speedKmh: number
): VehicleSimulationState {
  const depot: Coordinate = { lat: route.depotLat, lng: route.depotLng };

  // Guard 0-stop routes
  if (route.stops.length === 0) {
    return {
      vehicleId: route.vehicleId,
      vehicleCode: route.vehicleCode,
      vehicleName: route.vehicleName,
      vehicleType: route.vehicleType,
      lat: depot.lat,
      lng: depot.lng,
      headingDeg: 0,
      status: 'available',
      progressPct: 0,
      currentStopIndex: 0,
      totalStops: 0,
      completedStopIds: [],
      activeClusterId: null,
      etaNextStopSec: null,
    };
  }

  const safeSpeedKmh =
    Number.isFinite(speedKmh) && speedKmh > 0 ? speedKmh : DEFAULT_URBAN_SPEED_KMH;

  const segments: TimelineSegment[] = [];
  let cursorSec = 0;
  let prevCoord: Coordinate = depot;

  for (let idx = 0; idx < route.stops.length; idx += 1) {
    const stop = route.stops[idx];
    const stopCoord: Coordinate = { lat: stop.lat, lng: stop.lng };
    const straightMeters = haversineMeters(
      prevCoord.lat,
      prevCoord.lng,
      stopCoord.lat,
      stopCoord.lng
    );

    let travelSec = 0;
    if (Number.isFinite(straightMeters) && straightMeters >= ZERO_DISTANCE_EPSILON_METERS) {
      const effectiveKm =
        typeof stop.legDistanceKm === 'number' &&
        Number.isFinite(stop.legDistanceKm) &&
        stop.legDistanceKm > 0
          ? stop.legDistanceKm
          : straightMeters / 1000;
      travelSec = (effectiveKm / safeSpeedKmh) * 3600;
    }

    segments.push({
      kind: 'travel',
      startSec: cursorSec,
      endSec: cursorSec + travelSec,
      from: prevCoord,
      to: stopCoord,
      stopIndex: idx,
      clusterId: stop.clusterId,
    });
    cursorSec += travelSec;

    segments.push({
      kind: 'service',
      startSec: cursorSec,
      endSec: cursorSec + SERVICE_DURATION_SEC,
      from: stopCoord,
      to: stopCoord,
      stopIndex: idx,
      clusterId: stop.clusterId,
    });
    cursorSec += SERVICE_DURATION_SEC;

    prevCoord = stopCoord;
  }

  // Return-to-depot leg
  const returnMeters = haversineMeters(prevCoord.lat, prevCoord.lng, depot.lat, depot.lng);
  const returnSec =
    Number.isFinite(returnMeters) && returnMeters >= ZERO_DISTANCE_EPSILON_METERS
      ? ((returnMeters / 1000) / safeSpeedKmh) * 3600
      : 0;

  segments.push({
    kind: 'travel',
    startSec: cursorSec,
    endSec: cursorSec + returnSec,
    from: prevCoord,
    to: depot,
    stopIndex: route.stops.length,
    clusterId: null,
  });
  cursorSec += returnSec;

  const totalLifecycleSec = cursorSec;
  const completedStopIds: string[] = [];

  for (const seg of segments) {
    if (seg.kind === 'service' && elapsedSec >= seg.endSec && seg.clusterId) {
      completedStopIds.push(seg.clusterId);
    }
  }

  if (totalLifecycleSec <= 0 || elapsedSec >= totalLifecycleSec) {
    const lastStop = route.stops[route.stops.length - 1];
    const finalHeading = computeBearingDeg(
      { lat: lastStop.lat, lng: lastStop.lng },
      depot,
      0
    );
    return {
      vehicleId: route.vehicleId,
      vehicleCode: route.vehicleCode,
      vehicleName: route.vehicleName,
      vehicleType: route.vehicleType,
      lat: depot.lat,
      lng: depot.lng,
      headingDeg: finalHeading,
      status: 'completed',
      progressPct: 100,
      currentStopIndex: route.stops.length,
      totalStops: route.stops.length,
      completedStopIds: route.stops.map((s) => s.clusterId),
      activeClusterId: null,
      etaNextStopSec: 0,
    };
  }

  let lastValidHeading = 0;
  for (const seg of segments) {
    const segHeading = computeBearingDeg(seg.from, seg.to, lastValidHeading);
    if (seg.kind === 'travel') {
      lastValidHeading = segHeading;
    }

    if (elapsedSec <= seg.endSec) {
      const progressPct = Number(
        Math.min(100, Math.max(0, (elapsedSec / totalLifecycleSec) * 100)).toFixed(2)
      );

      if (seg.kind === 'service') {
        return {
          vehicleId: route.vehicleId,
          vehicleCode: route.vehicleCode,
          vehicleName: route.vehicleName,
          vehicleType: route.vehicleType,
          lat: seg.to.lat,
          lng: seg.to.lng,
          headingDeg: lastValidHeading,
          status: 'servicing',
          progressPct,
          currentStopIndex: seg.stopIndex,
          totalStops: route.stops.length,
          completedStopIds,
          activeClusterId: seg.clusterId,
          etaNextStopSec: 0,
        };
      }

      const spanSec = seg.endSec - seg.startSec;
      const distMeters = haversineMeters(seg.from.lat, seg.from.lng, seg.to.lat, seg.to.lng);

      // Guard zero-distance or zero-duration segments against 0/0 NaN
      if (spanSec <= 1e-6 || !Number.isFinite(distMeters) || distMeters < ZERO_DISTANCE_EPSILON_METERS) {
        return {
          vehicleId: route.vehicleId,
          vehicleCode: route.vehicleCode,
          vehicleName: route.vehicleName,
          vehicleType: route.vehicleType,
          lat: seg.to.lat,
          lng: seg.to.lng,
          headingDeg: lastValidHeading,
          status: 'en_route',
          progressPct,
          currentStopIndex: seg.stopIndex,
          totalStops: route.stops.length,
          completedStopIds,
          activeClusterId: seg.clusterId,
          etaNextStopSec: 0,
        };
      }

      const ratio = Math.min(1, Math.max(0, (elapsedSec - seg.startSec) / spanSec));
      const lat = seg.from.lat + (seg.to.lat - seg.from.lat) * ratio;
      const lng = seg.from.lng + (seg.to.lng - seg.from.lng) * ratio;
      const etaNextStopSec = Math.max(0, Math.round(seg.endSec - elapsedSec));

      return {
        vehicleId: route.vehicleId,
        vehicleCode: route.vehicleCode,
        vehicleName: route.vehicleName,
        vehicleType: route.vehicleType,
        lat,
        lng,
        headingDeg: lastValidHeading,
        status: 'en_route',
        progressPct,
        currentStopIndex: seg.stopIndex,
        totalStops: route.stops.length,
        completedStopIds,
        activeClusterId: seg.clusterId,
        etaNextStopSec,
      };
    }
  }

  return {
    vehicleId: route.vehicleId,
    vehicleCode: route.vehicleCode,
    vehicleName: route.vehicleName,
    vehicleType: route.vehicleType,
    lat: depot.lat,
    lng: depot.lng,
    headingDeg: 0,
    status: 'completed',
    progressPct: 100,
    currentStopIndex: route.stops.length,
    totalStops: route.stops.length,
    completedStopIds: route.stops.map((s) => s.clusterId),
    activeClusterId: null,
    etaNextStopSec: 0,
  };
}

export interface SimulationSnapshotOptions {
  loop?: boolean;
  speedMultiplier?: number;
}

function computeRouteLifecycleSec(route: RoutePlan, speedKmh: number): number {
  if (route.stops.length === 0) return 0;
  const safeSpeedKmh =
    Number.isFinite(speedKmh) && speedKmh > 0 ? speedKmh : DEFAULT_URBAN_SPEED_KMH;
  const depot: Coordinate = { lat: route.depotLat, lng: route.depotLng };
  let totalSec = 0;
  let prevCoord: Coordinate = depot;

  for (const stop of route.stops) {
    const stopCoord: Coordinate = { lat: stop.lat, lng: stop.lng };
    const straightMeters = haversineMeters(
      prevCoord.lat,
      prevCoord.lng,
      stopCoord.lat,
      stopCoord.lng
    );
    if (Number.isFinite(straightMeters) && straightMeters >= ZERO_DISTANCE_EPSILON_METERS) {
      const effectiveKm =
        typeof stop.legDistanceKm === 'number' &&
        Number.isFinite(stop.legDistanceKm) &&
        stop.legDistanceKm > 0
          ? stop.legDistanceKm
          : straightMeters / 1000;
      totalSec += (effectiveKm / safeSpeedKmh) * 3600;
    }
    totalSec += SERVICE_DURATION_SEC;
    prevCoord = stopCoord;
  }

  const returnMeters = haversineMeters(prevCoord.lat, prevCoord.lng, depot.lat, depot.lng);
  if (Number.isFinite(returnMeters) && returnMeters >= ZERO_DISTANCE_EPSILON_METERS) {
    totalSec += ((returnMeters / 1000) / safeSpeedKmh) * 3600;
  }
  return totalSec;
}

/**
 * Computes a pure deterministic fleet simulation snapshot at `nowMs`.
 * Guards `nowMs < simulationStartedAtMs`, 0-stop routes, zero-distance segments,
 * 180s stop servicing pauses, return-to-depot completion, and optional loop/speed playback.
 */
export function computeSimulationSnapshot(
  routes: RoutePlan[],
  simulationStartedAtMs: number,
  nowMs: number,
  speedKmh: number = DEFAULT_URBAN_SPEED_KMH,
  options: SimulationSnapshotOptions = {}
): SimulationFrame {
  const safeStartMs = Number.isFinite(simulationStartedAtMs) ? simulationStartedAtMs : nowMs;
  const safeNowMs = Number.isFinite(nowMs) ? nowMs : safeStartMs;
  const speedMultiplier =
    typeof options.speedMultiplier === 'number' &&
    Number.isFinite(options.speedMultiplier) &&
    options.speedMultiplier > 0
      ? options.speedMultiplier
      : 1;

  const rawElapsedSec = Math.max(0, ((safeNowMs - safeStartMs) / 1000) * speedMultiplier);
  let effectiveElapsedSec = rawElapsedSec;

  if (options.loop && routes.length > 0) {
    const maxLifecycleSec = routes.reduce(
      (max, route) => Math.max(max, computeRouteLifecycleSec(route, speedKmh)),
      0
    );
    if (maxLifecycleSec > 0) {
      effectiveElapsedSec = rawElapsedSec % maxLifecycleSec;
    }
  }

  return {
    simulationStartedAtMs: safeStartMs,
    nowMs: safeNowMs,
    elapsedSec: effectiveElapsedSec,
    vehicles: routes.map((route) => simulateVehicleRoute(route, effectiveElapsedSec, speedKmh)),
  };
}
