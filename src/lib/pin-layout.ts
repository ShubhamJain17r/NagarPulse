export interface PinCoordinateInput {
  id: string;
  lat: number;
  lng: number;
}

export interface PinLayoutResult {
  id: string;
  xPct: number;
  yPct: number;
}

export interface BoundingBox {
  minLat: number;
  maxLat: number;
  minLng: number;
  maxLng: number;
  latSpan: number;
  lngSpan: number;
}

const MIN_X_PCT = 10;
const MAX_X_PCT = 90;
const MIN_Y_PCT = 16;
const MAX_Y_PCT = 84;
const CLAMP_MIN_X = 8;
const CLAMP_MAX_X = 92;
const CLAMP_MIN_Y = 12;
const CLAMP_MAX_Y = 88;

export function computePinBoundingBox(
  points: Array<{ lat: number; lng: number }>,
  extraPoint?: { lat: number; lng: number }
): BoundingBox {
  const lats = extraPoint
    ? [...points.map((p) => p.lat), extraPoint.lat]
    : points.map((p) => p.lat);
  const lngs = extraPoint
    ? [...points.map((p) => p.lng), extraPoint.lng]
    : points.map((p) => p.lng);

  const minLat = Math.min(...lats) - 0.02;
  const maxLat = Math.max(...lats) + 0.02;
  const minLng = Math.min(...lngs) - 0.025;
  const maxLng = Math.max(...lngs) + 0.025;

  return {
    minLat,
    maxLat,
    minLng,
    maxLng,
    latSpan: Math.max(0.03, maxLat - minLat),
    lngSpan: Math.max(0.03, maxLng - minLng),
  };
}

export function projectToPercent(
  lat: number,
  lng: number,
  box: BoundingBox
): { xPct: number; yPct: number } {
  const xPct = ((lng - box.minLng) / box.lngSpan) * 100;
  const yPct = (1 - (lat - box.minLat) / box.latSpan) * 100;
  return {
    xPct: Math.min(MAX_X_PCT, Math.max(MIN_X_PCT, xPct)),
    yPct: Math.min(MAX_Y_PCT, Math.max(MIN_Y_PCT, yPct)),
  };
}

/**
 * Computes deterministic non-overlapping visual pin positions (in canvas %)
 * while leaving the underlying geographic lat/lng coordinates untouched.
 */
export function computeNonOverlappingPins(
  points: PinCoordinateInput[],
  box: BoundingBox,
  minDistPct = 11.5,
  maxIterations = 28
): Map<string, PinLayoutResult> {
  const nodes = points.map((p) => {
    const pos = projectToPercent(p.lat, p.lng, box);
    return {
      id: p.id,
      xPct: pos.xPct,
      yPct: pos.yPct,
    };
  });

  for (let iter = 0; iter < maxIterations; iter += 1) {
    let moved = false;
    for (let i = 0; i < nodes.length; i += 1) {
      for (let j = i + 1; j < nodes.length; j += 1) {
        const a = nodes[i];
        const b = nodes[j];
        let dx = b.xPct - a.xPct;
        let dy = b.yPct - a.yPct;
        let dist = Math.hypot(dx, dy);

        if (dist < minDistPct) {
          if (dist < 0.001) {
            const angle = ((i + j) % 8) * (Math.PI / 4);
            dx = Math.cos(angle);
            dy = Math.sin(angle);
            dist = 1;
          }
          const push = (minDistPct - dist) * 0.55;
          const nx = (dx / dist) * push;
          const ny = (dy / dist) * push;

          a.xPct = Math.min(CLAMP_MAX_X, Math.max(CLAMP_MIN_X, a.xPct - nx));
          a.yPct = Math.min(CLAMP_MAX_Y, Math.max(CLAMP_MIN_Y, a.yPct - ny));
          b.xPct = Math.min(CLAMP_MAX_X, Math.max(CLAMP_MIN_X, b.xPct + nx));
          b.yPct = Math.min(CLAMP_MAX_Y, Math.max(CLAMP_MIN_Y, b.yPct + ny));
          moved = true;
        }
      }
    }
    if (!moved) break;
  }

  const out = new Map<string, PinLayoutResult>();
  for (const node of nodes) {
    out.set(node.id, node);
  }
  return out;
}
