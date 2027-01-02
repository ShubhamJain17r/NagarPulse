import { Coordinate, RoutingSource } from '../types';
import { haversineMeters } from '../spatial/h3';

export const UP_ROAD_CIRCUITY_FACTOR = 1.32;
export const DEFAULT_URBAN_SPEED_KMH = 28;
export const DEFAULT_OSRM_TIMEOUT_MS = 2500;
export const DEFAULT_OSRM_MAX_RETRIES = 2;
export const DEFAULT_CACHE_MAX_ENTRIES = 200;
export const DEFAULT_CACHE_TTL_MS = 15 * 60 * 1000;
export const DEFAULT_TRANSIENT_FAILURE_TTL_MS = 15_000;

export interface RoutingLeg {
  fromIndex: number;
  toIndex: number;
  distanceKm: number;
  durationMin: number;
  polyline: [number, number][]; // [lng, lat][]
  routingSource: RoutingSource;
  isApproximate: boolean;
  fallbackReason?: string;
}

export interface DistanceMatrixResult {
  distanceMatrixKm: number[][];
  durationMatrixMin: number[][];
  legs: RoutingLeg[];
  polyline: [number, number][];
  routingSource: RoutingSource;
  isApproximate: boolean;
  fallbackReason?: string;
  cacheHit: boolean;
}

export interface RoutePolylineResult {
  distanceKm: number;
  durationMin: number;
  polyline: [number, number][];
  legs: RoutingLeg[];
  routingSource: RoutingSource;
  isApproximate: boolean;
  fallbackReason?: string;
  cacheHit: boolean;
}

export interface OsrmRequestOptions {
  baseUrl?: string;
  timeoutMs?: number;
  maxRetries?: number;
  retryBaseDelayMs?: number;
  speedKmh?: number;
  circuityFactor?: number;
  fetchFn?: typeof fetch;
  cache?: OsrmLruTtlCache;
  nowMs?: () => number;
  disableNetwork?: boolean;
  transientFailureTtlMs?: number;
}

interface CacheEntry<T> {
  value: T;
  expiresAtMs: number;
}

/**
 * Bounded LRU + TTL cache backed by insertion-ordered Map.
 * On hit, deletes and re-inserts the key so recently used entries move to the tail.
 */
export class OsrmLruTtlCache {
  private readonly store = new Map<string, CacheEntry<unknown>>();
  readonly maxEntries: number;
  readonly ttlMs: number;

  constructor(
    maxEntries: number = DEFAULT_CACHE_MAX_ENTRIES,
    ttlMs: number = DEFAULT_CACHE_TTL_MS
  ) {
    this.maxEntries = Math.max(1, maxEntries);
    this.ttlMs = Math.max(1, ttlMs);
  }

  get<T>(key: string, nowMs: number = Date.now()): T | undefined {
    const entry = this.store.get(key);
    if (!entry) return undefined;
    if (nowMs > entry.expiresAtMs) {
      this.store.delete(key);
      return undefined;
    }
    // Enforce true LRU eviction order
    this.store.delete(key);
    this.store.set(key, entry);
    return entry.value as T;
  }

  set<T>(
    key: string,
    value: T,
    nowMs: number = Date.now(),
    ttlMsOverride?: number
  ): void {
    if (this.store.has(key)) {
      this.store.delete(key);
    } else if (this.store.size >= this.maxEntries) {
      const oldestKey = this.store.keys().next().value;
      if (oldestKey !== undefined) {
        this.store.delete(oldestKey);
      }
    }
    const effectiveTtl =
      ttlMsOverride !== undefined
        ? Math.max(1, Math.min(this.ttlMs, ttlMsOverride))
        : this.ttlMs;
    this.store.set(key, {
      value,
      expiresAtMs: nowMs + effectiveTtl,
    });
  }

  clear(): void {
    this.store.clear();
  }

  get size(): number {
    return this.store.size;
  }

  keys(): string[] {
    return Array.from(this.store.keys());
  }
}

const defaultOsrmCache = new OsrmLruTtlCache();

export function clearOsrmCache(): void {
  defaultOsrmCache.clear();
}

export function getDefaultOsrmCache(): OsrmLruTtlCache {
  return defaultOsrmCache;
}

/**
 * Formats coordinates strictly in OSRM lng,lat order.
 */
export function formatOsrmCoordinates(waypoints: Coordinate[]): string {
  return waypoints.map((wp) => `${wp.lng},${wp.lat}`).join(';');
}

function buildCacheKey(kind: 'table' | 'route', baseUrl: string, waypoints: Coordinate[]): string {
  const quantized = waypoints
    .map((wp) => `${wp.lng.toFixed(4)},${wp.lat.toFixed(4)}`)
    .join(';');
  return `${kind}:${baseUrl}:${quantized}`;
}

export function interpolateLegPolyline(
  from: Coordinate,
  to: Coordinate,
  steps: number = 4
): [number, number][] {
  const safeSteps = Math.max(1, steps);
  const points: [number, number][] = [];
  for (let i = 0; i <= safeSteps; i += 1) {
    const t = i / safeSteps;
    points.push([
      from.lng + (to.lng - from.lng) * t,
      from.lat + (to.lat - from.lat) * t,
    ]);
  }
  return points;
}

export function computeApproximateLeg(
  fromIndex: number,
  toIndex: number,
  from: Coordinate,
  to: Coordinate,
  circuityFactor: number = UP_ROAD_CIRCUITY_FACTOR,
  speedKmh: number = DEFAULT_URBAN_SPEED_KMH,
  fallbackReason: string = 'Haversine circuity fallback'
): RoutingLeg {
  const straightMeters = haversineMeters(from.lat, from.lng, to.lat, to.lng);
  const distanceKm = (straightMeters / 1000) * circuityFactor;
  const durationMin = speedKmh > 0 ? (distanceKm / speedKmh) * 60 : 0;

  return {
    fromIndex,
    toIndex,
    distanceKm,
    durationMin,
    polyline: interpolateLegPolyline(from, to),
    routingSource: 'approximate-fallback',
    isApproximate: true,
    fallbackReason,
  };
}

class HttpStatusError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function isTransientOsrmError(err: unknown): boolean {
  if (err instanceof HttpStatusError) {
    return err.status >= 500;
  }
  return true;
}

async function sleep(ms: number): Promise<void> {
  if (ms <= 0) return;
  await new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchJsonWithRetry(
  url: string,
  options: {
    timeoutMs: number;
    maxRetries: number;
    retryBaseDelayMs: number;
    fetchFn: typeof fetch;
  }
): Promise<unknown> {
  let lastError: unknown;

  for (let attempt = 0; attempt <= options.maxRetries; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), options.timeoutMs);

    try {
      const res = await options.fetchFn(url, {
        method: 'GET',
        signal: controller.signal,
        headers: { Accept: 'application/json' },
      });

      if (!res.ok) {
        const err = new HttpStatusError(res.status, `OSRM HTTP ${res.status}`);
        // Do NOT retry 4xx client errors
        if (res.status >= 400 && res.status < 500) {
          throw err;
        }
        throw err;
      }

      return await res.json();
    } catch (err) {
      lastError = err;
      if (err instanceof HttpStatusError && err.status >= 400 && err.status < 500) {
        throw err;
      }
      if (attempt < options.maxRetries) {
        const delay = options.retryBaseDelayMs * Math.pow(2, attempt);
        await sleep(delay);
      }
    } finally {
      clearTimeout(timer);
    }
  }

  throw lastError;
}

interface OsrmTableResponse {
  code?: string;
  distances?: Array<Array<number | null>>;
  durations?: Array<Array<number | null>>;
}

interface OsrmRouteResponse {
  code?: string;
  routes?: Array<{
    distance?: number;
    duration?: number;
    geometry?: {
      type?: string;
      coordinates?: [number, number][];
    };
    legs?: Array<{
      distance?: number;
      duration?: number;
    }>;
  }>;
}

export const PUBLIC_OSRM_BASE_URL = 'https://router.project-osrm.org';

function resolveBaseUrl(options?: OsrmRequestOptions): string | null {
  if (options?.disableNetwork) return null;
  const raw = options?.baseUrl ?? process.env.OSRM_BASE_URL ?? '';
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (trimmed.length > 0) return trimmed;
  if (
    !process.env.VITEST &&
    process.env.NODE_ENV !== 'test' &&
    process.env.OSRM_DISABLE_PUBLIC !== 'true'
  ) {
    return PUBLIC_OSRM_BASE_URL;
  }
  return null;
}

function buildFallbackMatrixResult(
  waypoints: Coordinate[],
  circuityFactor: number,
  speedKmh: number,
  fallbackReason: string
): DistanceMatrixResult {
  const n = waypoints.length;
  const distanceMatrixKm = Array.from({ length: n }, () => new Array<number>(n).fill(0));
  const durationMatrixMin = Array.from({ length: n }, () => new Array<number>(n).fill(0));

  for (let i = 0; i < n; i += 1) {
    for (let j = 0; j < n; j += 1) {
      if (i === j) continue;
      const leg = computeApproximateLeg(
        i,
        j,
        waypoints[i],
        waypoints[j],
        circuityFactor,
        speedKmh,
        fallbackReason
      );
      distanceMatrixKm[i][j] = leg.distanceKm;
      durationMatrixMin[i][j] = leg.durationMin;
    }
  }

  const legs: RoutingLeg[] = [];
  const polyline: [number, number][] = [];
  for (let i = 0; i < n - 1; i += 1) {
    const leg = computeApproximateLeg(
      i,
      i + 1,
      waypoints[i],
      waypoints[i + 1],
      circuityFactor,
      speedKmh,
      fallbackReason
    );
    legs.push(leg);
    if (polyline.length === 0) {
      polyline.push(...leg.polyline);
    } else {
      polyline.push(...leg.polyline.slice(1));
    }
  }

  return {
    distanceMatrixKm,
    durationMatrixMin,
    legs,
    polyline,
    routingSource: 'approximate-fallback',
    isApproximate: true,
    fallbackReason,
    cacheHit: false,
  };
}

/**
 * Computes an NxN distance (km) and duration (min) matrix plus sequential leg polylines.
 * Uses OSRM `/table/v1/driving/` with `lng,lat` coordinate order, bounded LRU+TTL caching,
 * `AbortController` timeouts, retries on 5xx/network errors, per-leg fallback on `NoRoute`,
 * and explicit `approximate-fallback` tagging.
 */
export async function getDistanceMatrixAndRoutes(
  waypoints: Coordinate[],
  options: OsrmRequestOptions = {}
): Promise<DistanceMatrixResult> {
  if (waypoints.length < 2) {
    const n = waypoints.length;
    return {
      distanceMatrixKm: n === 1 ? [[0]] : [],
      durationMatrixMin: n === 1 ? [[0]] : [],
      legs: [],
      polyline: n === 1 ? [[waypoints[0].lng, waypoints[0].lat]] : [],
      routingSource: 'osrm',
      isApproximate: false,
      cacheHit: false,
    };
  }

  const circuityFactor = options.circuityFactor ?? UP_ROAD_CIRCUITY_FACTOR;
  const speedKmh = options.speedKmh ?? DEFAULT_URBAN_SPEED_KMH;
  const baseUrl = resolveBaseUrl(options);

  if (!baseUrl) {
    return buildFallbackMatrixResult(
      waypoints,
      circuityFactor,
      speedKmh,
      'OSRM_BASE_URL not configured; using UP circuity fallback'
    );
  }

  const cache = options.cache ?? defaultOsrmCache;
  const nowFn = options.nowMs ?? Date.now;
  const cacheKey = buildCacheKey('table', baseUrl, waypoints);
  const cached = cache.get<DistanceMatrixResult>(cacheKey, nowFn());
  if (cached) {
    return { ...cached, cacheHit: true };
  }

  const coords = formatOsrmCoordinates(waypoints);
  const url = `${baseUrl}/table/v1/driving/${coords}?annotations=distance,duration`;

  try {
    const json = (await fetchJsonWithRetry(url, {
      timeoutMs: options.timeoutMs ?? DEFAULT_OSRM_TIMEOUT_MS,
      maxRetries: options.maxRetries ?? DEFAULT_OSRM_MAX_RETRIES,
      retryBaseDelayMs: options.retryBaseDelayMs ?? 150,
      fetchFn: options.fetchFn ?? fetch,
    })) as OsrmTableResponse;

    if (
      !json ||
      json.code !== 'Ok' ||
      !Array.isArray(json.distances) ||
      !Array.isArray(json.durations) ||
      json.distances.length !== waypoints.length ||
      json.durations.length !== waypoints.length
    ) {
      const reason = json?.code
        ? `OSRM table returned ${json.code}`
        : 'Invalid OSRM table payload';
      const fallback = buildFallbackMatrixResult(waypoints, circuityFactor, speedKmh, reason);
      cache.set(cacheKey, fallback, nowFn());
      return fallback;
    }

    const n = waypoints.length;
    const distanceMatrixKm = Array.from({ length: n }, () => new Array<number>(n).fill(0));
    const durationMatrixMin = Array.from({ length: n }, () => new Array<number>(n).fill(0));
    let anyApproximate = false;
    let missingLegCount = 0;

    for (let i = 0; i < n; i += 1) {
      for (let j = 0; j < n; j += 1) {
        if (i === j) continue;
        const rawDist = json.distances[i]?.[j];
        const rawDur = json.durations[i]?.[j];
        if (
          typeof rawDist === 'number' &&
          Number.isFinite(rawDist) &&
          typeof rawDur === 'number' &&
          Number.isFinite(rawDur)
        ) {
          distanceMatrixKm[i][j] = rawDist / 1000;
          durationMatrixMin[i][j] = rawDur / 60;
        } else {
          anyApproximate = true;
          missingLegCount += 1;
          const approx = computeApproximateLeg(
            i,
            j,
            waypoints[i],
            waypoints[j],
            circuityFactor,
            speedKmh,
            'Partial OSRM NoRoute leg fallback'
          );
          distanceMatrixKm[i][j] = approx.distanceKm;
          durationMatrixMin[i][j] = approx.durationMin;
        }
      }
    }

    const legs: RoutingLeg[] = [];
    const polyline: [number, number][] = [];
    for (let i = 0; i < n - 1; i += 1) {
      const rawDist = json.distances[i]?.[i + 1];
      const rawDur = json.durations[i]?.[i + 1];
      const isLegApprox =
        typeof rawDist !== 'number' ||
        !Number.isFinite(rawDist) ||
        typeof rawDur !== 'number' ||
        !Number.isFinite(rawDur);

      const leg: RoutingLeg = isLegApprox
        ? computeApproximateLeg(
            i,
            i + 1,
            waypoints[i],
            waypoints[i + 1],
            circuityFactor,
            speedKmh,
            'Partial OSRM NoRoute leg fallback'
          )
        : {
            fromIndex: i,
            toIndex: i + 1,
            distanceKm: distanceMatrixKm[i][i + 1],
            durationMin: durationMatrixMin[i][i + 1],
            polyline: interpolateLegPolyline(waypoints[i], waypoints[i + 1]),
            routingSource: 'osrm',
            isApproximate: false,
          };

      legs.push(leg);
      if (polyline.length === 0) {
        polyline.push(...leg.polyline);
      } else {
        polyline.push(...leg.polyline.slice(1));
      }
    }

    const result: DistanceMatrixResult = {
      distanceMatrixKm,
      durationMatrixMin,
      legs,
      polyline,
      routingSource: anyApproximate ? 'approximate-fallback' : 'osrm',
      isApproximate: anyApproximate,
      fallbackReason: anyApproximate
        ? `OSRM NoRoute on ${missingLegCount} matrix leg(s); approximate fallback applied`
        : undefined,
      cacheHit: false,
    };

    cache.set(cacheKey, result, nowFn());
    return result;
  } catch (err) {
    const reason = err instanceof Error ? err.message : 'OSRM request failed';
    const fallback = buildFallbackMatrixResult(waypoints, circuityFactor, speedKmh, reason);
    const negativeTtl = isTransientOsrmError(err)
      ? Math.min(cache.ttlMs, options.transientFailureTtlMs ?? DEFAULT_TRANSIENT_FAILURE_TTL_MS)
      : undefined;
    cache.set(cacheKey, fallback, nowFn(), negativeTtl);
    return fallback;
  }
}

/**
 * Fetches an ordered road polyline via OSRM `/route/v1/driving/` with per-leg
 * or route-wide approximate fallback on `NoRoute` or network failure.
 */
export async function getRoutePolyline(
  waypoints: Coordinate[],
  options: OsrmRequestOptions = {}
): Promise<RoutePolylineResult> {
  if (waypoints.length < 2) {
    return {
      distanceKm: 0,
      durationMin: 0,
      polyline: waypoints.length === 1 ? [[waypoints[0].lng, waypoints[0].lat]] : [],
      legs: [],
      routingSource: 'osrm',
      isApproximate: false,
      cacheHit: false,
    };
  }

  const circuityFactor = options.circuityFactor ?? UP_ROAD_CIRCUITY_FACTOR;
  const speedKmh = options.speedKmh ?? DEFAULT_URBAN_SPEED_KMH;
  const baseUrl = resolveBaseUrl(options);

  const fallbackBuild = (reason: string): RoutePolylineResult => {
    const legs: RoutingLeg[] = [];
    const polyline: [number, number][] = [];
    let totalDist = 0;
    let totalDur = 0;

    for (let i = 0; i < waypoints.length - 1; i += 1) {
      const leg = computeApproximateLeg(
        i,
        i + 1,
        waypoints[i],
        waypoints[i + 1],
        circuityFactor,
        speedKmh,
        reason
      );
      legs.push(leg);
      totalDist += leg.distanceKm;
      totalDur += leg.durationMin;
      if (polyline.length === 0) polyline.push(...leg.polyline);
      else polyline.push(...leg.polyline.slice(1));
    }

    return {
      distanceKm: totalDist,
      durationMin: totalDur,
      polyline,
      legs,
      routingSource: 'approximate-fallback',
      isApproximate: true,
      fallbackReason: reason,
      cacheHit: false,
    };
  };

  if (!baseUrl) {
    return fallbackBuild('OSRM_BASE_URL not configured; using UP circuity fallback');
  }

  const cache = options.cache ?? defaultOsrmCache;
  const nowFn = options.nowMs ?? Date.now;
  const cacheKey = buildCacheKey('route', baseUrl, waypoints);
  const cached = cache.get<RoutePolylineResult>(cacheKey, nowFn());
  if (cached) {
    return { ...cached, cacheHit: true };
  }

  const coords = formatOsrmCoordinates(waypoints);
  const url = `${baseUrl}/route/v1/driving/${coords}?overview=full&geometries=geojson&steps=false`;

  try {
    const json = (await fetchJsonWithRetry(url, {
      timeoutMs: options.timeoutMs ?? DEFAULT_OSRM_TIMEOUT_MS,
      maxRetries: options.maxRetries ?? DEFAULT_OSRM_MAX_RETRIES,
      retryBaseDelayMs: options.retryBaseDelayMs ?? 150,
      fetchFn: options.fetchFn ?? fetch,
    })) as OsrmRouteResponse;

    const route = json?.routes?.[0];
    if (
      !json ||
      json.code !== 'Ok' ||
      !route ||
      !Array.isArray(route.geometry?.coordinates) ||
      route.geometry.coordinates.length < 2
    ) {
      const reason = json?.code
        ? `OSRM route returned ${json.code}`
        : 'Invalid OSRM route payload';
      const fallback = fallbackBuild(reason);
      cache.set(cacheKey, fallback, nowFn());
      return fallback;
    }

    const legs: RoutingLeg[] = [];
    let anyApprox = false;
    for (let i = 0; i < waypoints.length - 1; i += 1) {
      const rawLeg = route.legs?.[i];
      if (
        rawLeg &&
        typeof rawLeg.distance === 'number' &&
        Number.isFinite(rawLeg.distance) &&
        typeof rawLeg.duration === 'number' &&
        Number.isFinite(rawLeg.duration)
      ) {
        legs.push({
          fromIndex: i,
          toIndex: i + 1,
          distanceKm: rawLeg.distance / 1000,
          durationMin: rawLeg.duration / 60,
          polyline: interpolateLegPolyline(waypoints[i], waypoints[i + 1], 2),
          routingSource: 'osrm',
          isApproximate: false,
        });
      } else {
        anyApprox = true;
        legs.push(
          computeApproximateLeg(
            i,
            i + 1,
            waypoints[i],
            waypoints[i + 1],
            circuityFactor,
            speedKmh,
            'Partial OSRM route leg fallback'
          )
        );
      }
    }

    const result: RoutePolylineResult = {
      distanceKm:
        typeof route.distance === 'number' && Number.isFinite(route.distance)
          ? route.distance / 1000
          : legs.reduce((s, l) => s + l.distanceKm, 0),
      durationMin:
        typeof route.duration === 'number' && Number.isFinite(route.duration)
          ? route.duration / 60
          : legs.reduce((s, l) => s + l.durationMin, 0),
      polyline: route.geometry.coordinates,
      legs,
      routingSource: anyApprox ? 'approximate-fallback' : 'osrm',
      isApproximate: anyApprox,
      fallbackReason: anyApprox ? 'Partial OSRM route leg fallback' : undefined,
      cacheHit: false,
    };

    cache.set(cacheKey, result, nowFn());
    return result;
  } catch (err) {
    const reason = err instanceof Error ? err.message : 'OSRM route request failed';
    const fallback = fallbackBuild(reason);
    const negativeTtl = isTransientOsrmError(err)
      ? Math.min(cache.ttlMs, options.transientFailureTtlMs ?? DEFAULT_TRANSIENT_FAILURE_TTL_MS)
      : undefined;
    cache.set(cacheKey, fallback, nowFn(), negativeTtl);
    return fallback;
  }
}
