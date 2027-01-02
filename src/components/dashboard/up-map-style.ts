import type { StyleSpecification } from 'maplibre-gl';
import { UP_CITIES, UP_LOCATIONS } from '@/data/up-locations';

function createCircleRing(
  centerLng: number,
  centerLat: number,
  radiusLng: number,
  radiusLat: number,
  points: number = 24
): [number, number][] {
  const ring: [number, number][] = [];
  for (let i = 0; i <= points; i += 1) {
    const angle = (i / points) * Math.PI * 2;
    ring.push([
      Number((centerLng + Math.cos(angle) * radiusLng).toFixed(5)),
      Number((centerLat + Math.sin(angle) * radiusLat).toFixed(5)),
    ]);
  }
  return ring;
}

function buildCityGridLines(): Array<{
  type: 'Feature';
  properties: { kind: string; city: string };
  geometry: { type: 'LineString'; coordinates: [number, number][] };
}> {
  const features: Array<{
    type: 'Feature';
    properties: { kind: string; city: string };
    geometry: { type: 'LineString'; coordinates: [number, number][] };
  }> = [];

  for (const city of Object.values(UP_CITIES)) {
    const span = 0.14;
    for (let i = -3; i <= 3; i += 1) {
      const offset = i * 0.035;
      features.push({
        type: 'Feature',
        properties: { kind: 'grid', city: city.code },
        geometry: {
          type: 'LineString',
          coordinates: [
            [city.centerLng - span, city.centerLat + offset],
            [city.centerLng + span, city.centerLat + offset],
          ],
        },
      });
      features.push({
        type: 'Feature',
        properties: { kind: 'grid', city: city.code },
        geometry: {
          type: 'LineString',
          coordinates: [
            [city.centerLng + offset, city.centerLat - span],
            [city.centerLng + offset, city.centerLat + span],
          ],
        },
      });
    }
  }

  // Regional UP corridors connecting Lucknow <-> Kanpur and Lucknow <-> Varanasi
  features.push({
    type: 'Feature',
    properties: { kind: 'corridor', city: 'UP' },
    geometry: {
      type: 'LineString',
      coordinates: [
        [UP_CITIES.KNU.centerLng, UP_CITIES.KNU.centerLat],
        [UP_CITIES.LKO.centerLng, UP_CITIES.LKO.centerLat],
        [81.65, 26.25],
        [82.45, 25.75],
        [UP_CITIES.VNS.centerLng, UP_CITIES.VNS.centerLat],
      ],
    },
  });

  // Gomti & Ganga stylized river paths
  features.push({
    type: 'Feature',
    properties: { kind: 'river', city: 'LKO' },
    geometry: {
      type: 'LineString',
      coordinates: [
        [80.82, 26.94],
        [80.9, 26.87],
        [80.95, 26.855],
        [81.02, 26.835],
        [81.12, 26.78],
      ],
    },
  });

  features.push({
    type: 'Feature',
    properties: { kind: 'river', city: 'VNS' },
    geometry: {
      type: 'LineString',
      coordinates: [
        [82.98, 25.24],
        [83.01, 25.285],
        [83.018, 25.312],
        [83.035, 25.345],
        [83.08, 25.38],
      ],
    },
  });

  features.push({
    type: 'Feature',
    properties: { kind: 'river', city: 'KNU' },
    geometry: {
      type: 'LineString',
      coordinates: [
        [80.22, 26.54],
        [80.3, 26.495],
        [80.36, 26.475],
        [80.44, 26.43],
      ],
    },
  });

  return features;
}

export const DEFAULT_ONLINE_MAP_STYLE_URL = 'https://tiles.openfreemap.org/styles/liberty';

export const UP_OFFLINE_MAP_STYLE: StyleSpecification = {
  version: 8,
  name: 'NagarPulse UP Inline GeoJSON Basemap',
  sources: {
    'up-regions': {
      type: 'geojson',
      data: {
        type: 'FeatureCollection',
        features: [
          {
            type: 'Feature',
            properties: { kind: 'state', name: 'Uttar Pradesh' },
            geometry: {
              type: 'Polygon',
              coordinates: [
                [
                  [77.0, 24.0],
                  [84.6, 24.0],
                  [84.6, 30.6],
                  [77.0, 30.6],
                  [77.0, 24.0],
                ],
              ],
            },
          },
          ...Object.values(UP_CITIES).map((city) => ({
            type: 'Feature' as const,
            properties: { kind: 'metro', code: city.code, name: city.name },
            geometry: {
              type: 'Polygon' as const,
              coordinates: [
                createCircleRing(city.centerLng, city.centerLat, 0.12, 0.1),
              ],
            },
          })),
        ],
      },
    },
    'up-roads': {
      type: 'geojson',
      data: {
        type: 'FeatureCollection',
        features: buildCityGridLines(),
      },
    },
    'up-wards': {
      type: 'geojson',
      data: {
        type: 'FeatureCollection',
        features: UP_LOCATIONS.map((loc) => ({
          type: 'Feature',
          properties: {
            id: loc.id,
            cityCode: loc.cityCode,
            areaType: loc.areaType,
            name: loc.wardName || loc.village || loc.landmark,
          },
          geometry: {
            type: 'Point',
            coordinates: [loc.lng, loc.lat],
          },
        })),
      },
    },
  },
  layers: [
    {
      id: 'bg-canvas',
      type: 'background',
      paint: {
        'background-color': '#0b1220',
      },
    },
    {
      id: 'up-state-fill',
      type: 'fill',
      source: 'up-regions',
      filter: ['==', ['get', 'kind'], 'state'],
      paint: {
        'fill-color': '#0f172a',
        'fill-opacity': 0.9,
      },
    },
    {
      id: 'up-metro-fill',
      type: 'fill',
      source: 'up-regions',
      filter: ['==', ['get', 'kind'], 'metro'],
      paint: {
        'fill-color': '#1e293b',
        'fill-opacity': 0.75,
      },
    },
    {
      id: 'up-metro-outline',
      type: 'line',
      source: 'up-regions',
      filter: ['==', ['get', 'kind'], 'metro'],
      paint: {
        'line-color': '#334155',
        'line-width': 1.5,
      },
    },
    {
      id: 'up-grid-lines',
      type: 'line',
      source: 'up-roads',
      filter: ['==', ['get', 'kind'], 'grid'],
      paint: {
        'line-color': '#1e293b',
        'line-width': 1,
      },
    },
    {
      id: 'up-corridor-lines',
      type: 'line',
      source: 'up-roads',
      filter: ['==', ['get', 'kind'], 'corridor'],
      paint: {
        'line-color': '#475569',
        'line-width': 2.2,
        'line-dasharray': [4, 2],
      },
    },
    {
      id: 'up-river-lines',
      type: 'line',
      source: 'up-roads',
      filter: ['==', ['get', 'kind'], 'river'],
      paint: {
        'line-color': '#0284c7',
        'line-width': 4,
        'line-opacity': 0.45,
      },
    },
    {
      id: 'up-ward-anchors',
      type: 'circle',
      source: 'up-wards',
      paint: {
        'circle-radius': 3.5,
        'circle-color': '#64748b',
        'circle-stroke-width': 1,
        'circle-stroke-color': '#0f172a',
      },
    },
  ],
};
