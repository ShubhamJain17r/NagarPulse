/**
 * Driver parity normalization helpers shared between `pg` and `@electric-sql/pglite`.
 */

/**
 * Normalizes `COUNT(*)` / integer aggregate results across `pg` (string/bigint)
 * and `PGlite` (number).
 */
export function toCount(val: unknown): number {
  if (val === null || val === undefined) return 0;
  if (typeof val === 'number') return Number.isFinite(val) ? val : 0;
  if (typeof val === 'bigint') return Number(val);
  if (typeof val === 'string') {
    const parsed = Number(val);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  const coerced = Number(val);
  return Number.isFinite(coerced) ? coerced : 0;
}

/**
 * Normalizes `TIMESTAMPTZ` values across `pg` (`Date` instance) and `PGlite`
 * (`Date` or ISO-8601 string) to a canonical ISO string.
 */
export function toIsoTimestamp(val: unknown): string {
  if (val instanceof Date) {
    return val.toISOString();
  }
  if (typeof val === 'string') {
    const parsed = new Date(val);
    if (!Number.isNaN(parsed.getTime())) {
      return parsed.toISOString();
    }
    return val;
  }
  if (typeof val === 'number') {
    return new Date(val).toISOString();
  }
  return new Date().toISOString();
}

/**
 * Normalizes JSONB columns whether returned as parsed objects or raw JSON strings.
 */
export function parseJsonColumn<T>(val: unknown, fallback: T): T {
  if (val === null || val === undefined) return fallback;
  if (typeof val === 'string') {
    try {
      return JSON.parse(val) as T;
    } catch {
      return fallback;
    }
  }
  return val as T;
}
