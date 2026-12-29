import { NextResponse } from 'next/server';

export type RateLimitRouteKey = 'login' | 'triage' | 'incidents' | 'lookup';

interface RateLimitPolicy {
  maxRequests: number;
  windowMs: number;
}

const ROUTE_POLICIES: Record<RateLimitRouteKey, RateLimitPolicy> = {
  login: { maxRequests: 10, windowMs: 60_000 },
  triage: { maxRequests: 20, windowMs: 60_000 },
  incidents: { maxRequests: 15, windowMs: 60_000 },
  lookup: { maxRequests: 30, windowMs: 60_000 },
};

declare global {
  var __nagarpulseRateLimits: Map<string, number[]> | undefined;
}

function getRateLimitStore(): Map<string, number[]> {
  if (!globalThis.__nagarpulseRateLimits) {
    globalThis.__nagarpulseRateLimits = new Map<string, number[]>();
  }
  return globalThis.__nagarpulseRateLimits;
}

export function resetRateLimits(): void {
  getRateLimitStore().clear();
}

export function extractClientIp(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded && forwarded.trim().length > 0) {
    const firstIp = forwarded.split(',')[0]?.trim();
    if (firstIp) return firstIp;
  }
  const realIp = request.headers.get('x-real-ip')?.trim();
  if (realIp) return realIp;
  return '127.0.0.1';
}

export type RateLimitResult =
  | { allowed: true; remaining: number; limit: number }
  | { allowed: false; retryAfterSec: number; response: NextResponse };

/**
 * Sliding-window rate limiter keyed by `(routeKey, clientIp)`.
 * Returns HTTP `429` with `Retry-After` header when exceeded.
 */
export function checkRateLimit(
  request: Request,
  routeKey: RateLimitRouteKey,
  overridePolicy?: Partial<RateLimitPolicy>,
  nowMs: number = Date.now()
): RateLimitResult {
  const base = ROUTE_POLICIES[routeKey];
  const maxRequests = overridePolicy?.maxRequests ?? base.maxRequests;
  const windowMs = overridePolicy?.windowMs ?? base.windowMs;

  const clientIp = extractClientIp(request);
  const store = getRateLimitStore();
  const compositeKey = `${routeKey}:${clientIp}`;

  const cutoff = nowMs - windowMs;
  const existing = store.get(compositeKey) ?? [];
  const active = existing.filter((ts) => ts > cutoff);

  if (active.length >= maxRequests) {
    const oldestActive = active[0] ?? nowMs;
    const retryAfterMs = Math.max(1000, oldestActive + windowMs - nowMs);
    const retryAfterSec = Math.ceil(retryAfterMs / 1000);
    store.set(compositeKey, active);

    return {
      allowed: false,
      retryAfterSec,
      response: NextResponse.json(
        {
          error: 'Too many requests. Please retry shortly.',
          retryAfterSec,
        },
        {
          status: 429,
          headers: {
            'Retry-After': String(retryAfterSec),
          },
        }
      ),
    };
  }

  active.push(nowMs);
  store.set(compositeKey, active);

  // Opportunistic bounded cleanup if map grows large
  if (store.size > 2000) {
    for (const [key, timestamps] of store.entries()) {
      if (timestamps.length === 0 || timestamps[timestamps.length - 1] <= cutoff) {
        store.delete(key);
      }
    }
  }

  return {
    allowed: true,
    remaining: Math.max(0, maxRequests - active.length),
    limit: maxRequests,
  };
}
