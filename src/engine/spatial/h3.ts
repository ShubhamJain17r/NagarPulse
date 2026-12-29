import {
  cellToBoundary,
  cellsToMultiPolygon,
  gridDisk,
  isValidCell,
  latLngToCell,
} from 'h3-js';

export const H3_RESOLUTION = 8;
const EARTH_RADIUS_METERS = 6_371_000;

function toRadians(deg: number): number {
  return (deg * Math.PI) / 180;
}

/**
 * Computes H3 Resolution 8 cell index for a given WGS-84 coordinate.
 */
export function toH3Res8(lat: number, lng: number): string {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    throw new RangeError(`Invalid coordinates for H3 indexing: (${lat}, ${lng})`);
  }
  return latLngToCell(lat, lng, H3_RESOLUTION);
}

/**
 * Returns the k=1 disk (center cell + up to 6 immediate neighbor cells).
 */
export function getH3Ring1(cell: string): string[] {
  if (!isValidCell(cell)) {
    return [];
  }
  return gridDisk(cell, 1);
}

/**
 * Returns a closed GeoJSON [lng, lat][] boundary ring for a single H3 cell.
 */
export function getCellBoundaryLngLat(cell: string): [number, number][] {
  if (!isValidCell(cell)) {
    return [];
  }
  const ring = cellToBoundary(cell, true) as [number, number][];
  if (ring.length > 0) {
    const first = ring[0];
    const last = ring[ring.length - 1];
    if (first[0] !== last[0] || first[1] !== last[1]) {
      return [...ring, [first[0], first[1]]];
    }
  }
  return ring;
}

/**
 * Computes the union outer [lng, lat] polygon ring(s) for a set of H3 cells
 * using `cellsToMultiPolygon(uniqueCells, true)`, with a safe `cellToBoundary`
 * fallback for single-cell or degenerate inputs.
 */
export function getCellsUnionPolygonLngLat(cells: string[]): [number, number][][] {
  const uniqueCells = Array.from(new Set(cells)).filter((c) => isValidCell(c));
  if (uniqueCells.length === 0) {
    return [];
  }

  if (uniqueCells.length === 1) {
    const boundary = getCellBoundaryLngLat(uniqueCells[0]);
    return boundary.length >= 4 ? [boundary] : [];
  }

  try {
    const multiPolygon = cellsToMultiPolygon(uniqueCells, true) as [number, number][][][];
    const outerRings = multiPolygon
      .map((polygon) => polygon[0])
      .filter((ring): ring is [number, number][] => Array.isArray(ring) && ring.length >= 4);

    if (outerRings.length > 0) {
      return outerRings;
    }
  } catch {
    // Fall back to first cell boundary below
  }

  const fallback = getCellBoundaryLngLat(uniqueCells[0]);
  return fallback.length >= 4 ? [fallback] : [];
}

/**
 * Great-circle Haversine distance in meters between two WGS-84 coordinates.
 */
export function haversineMeters(
  aLat: number,
  aLng: number,
  bLat: number,
  bLng: number
): number {
  const dLat = toRadians(bLat - aLat);
  const dLng = toRadians(bLng - aLng);
  const lat1 = toRadians(aLat);
  const lat2 = toRadians(bLat);

  const sinDLat = Math.sin(dLat / 2);
  const sinDLng = Math.sin(dLng / 2);
  const h =
    sinDLat * sinDLat + Math.cos(lat1) * Math.cos(lat2) * sinDLng * sinDLng;
  const c = 2 * Math.atan2(Math.sqrt(h), Math.sqrt(Math.max(0, 1 - h)));
  return EARTH_RADIUS_METERS * c;
}
