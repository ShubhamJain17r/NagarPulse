'use client';

import 'maplibre-gl/dist/maplibre-gl.css';
import {
  Component,
  type ReactNode,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import * as maplibregl from 'maplibre-gl';
import { Deck, MapView } from '@deck.gl/core';
import { PathLayer, PolygonLayer, ScatterplotLayer, TextLayer } from '@deck.gl/layers';
import { Layers, MapPin, Navigation, Route, Truck, Maximize2 } from 'lucide-react';
import type {
  ClusterDto,
  DispatchRunDto,
  MunicipalIncidentDto,
} from '@/db/repository';
import { UP_CITIES } from '@/data/up-locations';
import type { CityCode, RoutePlan, SimulationFrame } from '@/engine/types';
import {
  DEFAULT_ONLINE_MAP_STYLE_URL,
  UP_OFFLINE_MAP_STYLE,
} from './up-map-style';

interface MapPanelProps {
  cityCode: CityCode | 'ALL';
  clusters: ClusterDto[];
  incidents: MunicipalIncidentDto[];
  dispatch: DispatchRunDto | null;
  simulationFrame: SimulationFrame | null;
}

type InspectableEntity =
  | { kind: 'cluster'; data: ClusterDto }
  | { kind: 'incident'; data: MunicipalIncidentDto };

interface LayerVisibility {
  hotspots: boolean;
  optimizedRoutes: boolean;
  fifoRoutes: boolean;
  fleet: boolean;
}

function isWebGlAvailable(): boolean {
  if (typeof document === 'undefined') return true;
  try {
    const canvas = document.createElement('canvas');
    return Boolean(
      canvas.getContext('webgl2') ||
        canvas.getContext('webgl') ||
        canvas.getContext('experimental-webgl')
    );
  } catch {
    return false;
  }
}

function subscribeNoop(): () => void {
  return () => {};
}

function getWebGlServerSnapshot(): boolean {
  return true;
}

function getCameraForCity(cityCode: CityCode | 'ALL'): {
  longitude: number;
  latitude: number;
  zoom: number;
} {
  if (cityCode === 'ALL') {
    return { longitude: 81.35, latitude: 26.2, zoom: 7.1 };
  }
  const city = UP_CITIES[cityCode];
  return { longitude: city.centerLng, latitude: city.centerLat, zoom: city.zoom };
}

function clusterFillRgba(score: number): [number, number, number, number] {
  if (score >= 75) return [239, 68, 68, 125]; // critical red
  if (score >= 50) return [245, 158, 11, 115]; // high amber
  return [20, 184, 166, 100]; // moderate teal
}

function incidentFillRgba(severity: string): [number, number, number, number] {
  if (severity === 'critical') return [248, 113, 113, 240];
  if (severity === 'high') return [251, 191, 36, 240];
  if (severity === 'medium') return [56, 189, 248, 225];
  return [148, 163, 184, 210];
}

class MapErrorBoundary extends Component<
  { fallback: ReactNode; children: ReactNode },
  { hasError: boolean }
> {
  constructor(props: { fallback: ReactNode; children: ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): { hasError: boolean } {
    return { hasError: true };
  }

  render() {
    if (this.state.hasError) {
      return this.props.fallback;
    }
    return this.props.children;
  }
}

function Fallback2DSvgMap({
  cityCode,
  clusters,
  incidents,
  dispatch,
  simulationFrame,
  layers,
  onInspect,
}: {
  cityCode: CityCode | 'ALL';
  clusters: ClusterDto[];
  incidents: MunicipalIncidentDto[];
  dispatch: DispatchRunDto | null;
  simulationFrame: SimulationFrame | null;
  layers: LayerVisibility;
  onInspect: (item: InspectableEntity) => void;
}) {
  const allLats = [
    ...incidents.map((i) => i.lat),
    ...clusters.map((c) => c.centerLat),
    ...(cityCode !== 'ALL' ? [UP_CITIES[cityCode].centerLat] : [26.85, 25.32, 26.45]),
  ];
  const allLngs = [
    ...incidents.map((i) => i.lng),
    ...clusters.map((c) => c.centerLng),
    ...(cityCode !== 'ALL' ? [UP_CITIES[cityCode].centerLng] : [80.95, 82.97, 80.33]),
  ];

  const minLat = Math.min(...allLats) - 0.04;
  const maxLat = Math.max(...allLats) + 0.04;
  const minLng = Math.min(...allLngs) - 0.05;
  const maxLng = Math.max(...allLngs) + 0.05;
  const latSpan = Math.max(0.05, maxLat - minLat);
  const lngSpan = Math.max(0.05, maxLng - minLng);

  const project = (lat: number, lng: number): [number, number] => [
    ((lng - minLng) / lngSpan) * 800,
    (1 - (lat - minLat) / latSpan) * 440,
  ];

  return (
    <div
      className="relative h-[440px] w-full overflow-hidden rounded-xl border border-slate-700 bg-slate-950"
      data-testid="map-2d-fallback"
    >
      <div className="absolute left-3 top-3 z-10 rounded-lg border border-amber-500/40 bg-slate-900/90 px-2.5 py-1 text-[11px] font-semibold text-amber-300">
        2D Vector Fallback (WebGL unavailable)
      </div>
      <svg viewBox="0 0 800 440" className="h-full w-full">
        <rect width="800" height="440" fill="#0b1220" />
        {layers.hotspots &&
          clusters.map((cluster) => {
            const ring = cluster.boundaryPolygon?.[0];
            if (!ring || ring.length === 0) return null;
            const pts = ring
              .map(([pLng, pLat]) => project(pLat, pLng).join(','))
              .join(' ');
            const fill =
              cluster.priorityScore >= 75
                ? 'rgba(239,68,68,0.38)'
                : cluster.priorityScore >= 50
                  ? 'rgba(245,158,11,0.35)'
                  : 'rgba(20,184,166,0.3)';
            return (
              <polygon
                key={cluster.id}
                points={pts}
                fill={fill}
                stroke="#f8fafc"
                strokeWidth={1.2}
                className="cursor-pointer"
                onClick={() => onInspect({ kind: 'cluster', data: cluster })}
              />
            );
          })}
        {layers.fifoRoutes &&
          (dispatch?.baselineRoutes ?? []).map((r) => {
            const pts = r.polyline.map(([pLng, pLat]) => project(pLat, pLng).join(',')).join(' ');
            return (
              <polyline
                key={`fifo-${r.vehicleId}`}
                points={pts}
                fill="none"
                stroke="#fb923c"
                strokeWidth={3}
                strokeDasharray="6 4"
              />
            );
          })}
        {layers.optimizedRoutes &&
          (dispatch?.routes ?? []).map((r) => {
            const pts = r.polyline.map(([pLng, pLat]) => project(pLat, pLng).join(',')).join(' ');
            return (
              <polyline
                key={`opt-${r.vehicleId}`}
                points={pts}
                fill="none"
                stroke="#22d3ee"
                strokeWidth={3}
              />
            );
          })}
        {incidents.map((inc) => {
          const [cx, cy] = project(inc.lat, inc.lng);
          const color =
            inc.severity === 'critical'
              ? '#f87171'
              : inc.severity === 'high'
                ? '#fbbf24'
                : '#38bdf8';
          return (
            <circle
              key={inc.id}
              cx={cx}
              cy={cy}
              r={5}
              fill={color}
              stroke="#0f172a"
              strokeWidth={1.5}
              className="cursor-pointer"
              onClick={() => onInspect({ kind: 'incident', data: inc })}
            />
          );
        })}
        {layers.fleet &&
          (simulationFrame?.vehicles ?? []).map((veh) => {
            const [vx, vy] = project(veh.lat, veh.lng);
            return (
              <g key={veh.vehicleId}>
                <circle cx={vx} cy={vy} r={8} fill="#10b981" stroke="#ffffff" strokeWidth={2} />
                <text x={vx + 10} y={vy + 4} fill="#e2e8f0" fontSize="11" fontWeight="700">
                  {veh.vehicleCode}
                </text>
              </g>
            );
          })}
      </svg>
    </div>
  );
}

function MapPanelInner({
  cityCode,
  clusters,
  incidents,
  dispatch,
  simulationFrame,
}: MapPanelProps) {
  const mapHostRef = useRef<HTMLDivElement | null>(null);
  const deckHostRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const deckRef = useRef<Deck<MapView> | null>(null);

  const webglSupported = useSyncExternalStore(
    subscribeNoop,
    isWebGlAvailable,
    getWebGlServerSnapshot
  );
  const [webglRuntimeError, setWebglRuntimeError] = useState<boolean>(false);
  const [usingOfflineBasemap, setUsingOfflineBasemap] = useState<boolean>(
    () =>
      process.env.NEXT_PUBLIC_FORCE_OFFLINE_MAP === 'true' ||
      (typeof navigator !== 'undefined' && !navigator.onLine)
  );
  const webglFailed = !webglSupported || webglRuntimeError;
  const [selectedEntity, setSelectedEntity] = useState<InspectableEntity | null>(null);
  const [layers, setLayers] = useState<LayerVisibility>({
    hotspots: true,
    optimizedRoutes: true,
    fifoRoutes: false,
    fleet: true,
  });

  const computeBounds = useMemo(() => {
    const pts: Array<[number, number]> = [];
    for (const c of clusters) pts.push([c.centerLng, c.centerLat]);
    for (const i of incidents) pts.push([i.lng, i.lat]);
    for (const r of dispatch?.routes ?? []) {
      for (const p of r.polyline) pts.push(p);
    }
    if (pts.length === 0) return null;
    let minLng = Infinity;
    let maxLng = -Infinity;
    let minLat = Infinity;
    let maxLat = -Infinity;
    for (const [lng, lat] of pts) {
      if (!Number.isFinite(lng) || !Number.isFinite(lat)) continue;
      if (lng < minLng) minLng = lng;
      if (lng > maxLng) maxLng = lng;
      if (lat < minLat) minLat = lat;
      if (lat > maxLat) maxLat = lat;
    }
    if (!Number.isFinite(minLng)) return null;
    return [
      [minLng, minLat],
      [maxLng, maxLat],
    ] as [[number, number], [number, number]];
  }, [clusters, incidents, dispatch]);

  const handleFitBounds = () => {
    const map = mapRef.current;
    if (!map) return;
    if (computeBounds) {
      map.fitBounds(computeBounds, { padding: 56, maxZoom: 13.2, duration: 500 });
    } else {
      const cam = getCameraForCity(cityCode);
      map.easeTo({ center: [cam.longitude, cam.latitude], zoom: cam.zoom, duration: 500 });
    }
  };

  // Build deck.gl layers array whenever data or toggles change
  const deckLayers = useMemo(() => {
    const built = [];

    if (layers.hotspots) {
      const polygonData = clusters.flatMap((cluster) =>
        (cluster.boundaryPolygon ?? [])
          .filter((ring) => ring.length >= 3)
          .map((ring) => ({ cluster, polygon: ring }))
      );

      built.push(
        new PolygonLayer<{ cluster: ClusterDto; polygon: [number, number][] }>({
          id: 'h3-hotspots-layer',
          data: polygonData,
          pickable: true,
          stroked: true,
          filled: true,
          lineWidthMinPixels: 1.5,
          getPolygon: (d) => d.polygon,
          getFillColor: (d) => clusterFillRgba(d.cluster.priorityScore),
          getLineColor: [248, 250, 252, 180],
        })
      );
    }

    if (layers.fifoRoutes && dispatch?.baselineRoutes) {
      const fifoRoutes = dispatch.baselineRoutes
        .filter((r) => r.polyline.length >= 2)
        .map((r) => ({
          ...r,
          // Subtle parallel offset when Optimized Routes are also shown so both stay visible
          polyline: layers.optimizedRoutes
            ? r.polyline.map(([lng, lat]): [number, number] => [lng + 0.0007, lat - 0.0007])
            : r.polyline,
        }));
      built.push(
        new PathLayer<RoutePlan>({
          id: 'fifo-routes-layer',
          data: fifoRoutes,
          pickable: false,
          widthMinPixels: 3,
          getPath: (d) => d.polyline,
          getColor: [249, 115, 22, 230],
        })
      );
    }

    if (layers.optimizedRoutes && dispatch?.routes) {
      const optRoutes = dispatch.routes.filter((r) => r.polyline.length >= 2);
      built.push(
        new PathLayer<RoutePlan>({
          id: 'optimized-routes-layer',
          data: optRoutes,
          pickable: false,
          widthMinPixels: 4.5,
          getPath: (d) => d.polyline,
          getColor: [6, 182, 212, 245],
        })
      );
    }

    built.push(
      new ScatterplotLayer<MunicipalIncidentDto>({
        id: 'incidents-scatter-layer',
        data: incidents,
        pickable: true,
        stroked: true,
        radiusMinPixels: 5,
        radiusMaxPixels: 11,
        lineWidthMinPixels: 1.5,
        getPosition: (d) => [d.lng, d.lat],
        getFillColor: (d) => incidentFillRgba(d.severity),
        getLineColor: [15, 23, 42, 230],
      })
    );

    if (layers.fleet && simulationFrame?.vehicles) {
      const labelOffsets = new Map<string, [number, number]>();
      simulationFrame.vehicles.forEach((v, idx) => {
        const slot = idx % 4;
        const offset: [number, number] =
          slot === 0
            ? [0, -22]
            : slot === 1
              ? [0, 22]
              : slot === 2
                ? [-48, -14]
                : [48, -14];
        labelOffsets.set(v.vehicleId, offset);
      });

      built.push(
        new ScatterplotLayer({
          id: 'live-fleet-scatter-layer',
          data: simulationFrame.vehicles,
          pickable: false,
          stroked: true,
          radiusMinPixels: 8,
          radiusMaxPixels: 13,
          lineWidthMinPixels: 2.5,
          getPosition: (d) => [d.lng, d.lat],
          getFillColor: [16, 185, 129, 255],
          getLineColor: [255, 255, 255, 255],
        }),
        new TextLayer({
          id: 'live-fleet-text-layer',
          data: simulationFrame.vehicles,
          getPosition: (d) => [d.lng, d.lat],
          getText: (d) => d.vehicleCode,
          getSize: 11,
          getColor: [248, 250, 252, 255],
          getPixelOffset: (d) => labelOffsets.get(d.vehicleId) ?? [0, -22],
          background: true,
          getBackgroundColor: [11, 22, 40, 225],
          backgroundPadding: [5, 2],
        })
      );
    }

    return built;
  }, [clusters, incidents, dispatch, simulationFrame, layers]);

  const deckLayersRef = useRef(deckLayers);

  // Initialize MapLibre + Deck on mount
  useEffect(() => {
    const container = mapHostRef.current;
    const deckContainer = deckHostRef.current;
    if (!container || !deckContainer || !webglSupported) return;

    const initialCamera = getCameraForCity(cityCode);
    const forceOffline =
      process.env.NEXT_PUBLIC_FORCE_OFFLINE_MAP === 'true' ||
      (typeof navigator !== 'undefined' && !navigator.onLine);
    const configuredStyle = process.env.NEXT_PUBLIC_MAP_STYLE_URL?.trim();
    const styleUrlOrObject = forceOffline
      ? UP_OFFLINE_MAP_STYLE
      : configuredStyle || DEFAULT_ONLINE_MAP_STYLE_URL;

    let map: maplibregl.Map | null = null;
    let deck: Deck<MapView> | null = null;
    let fellBackToOffline = forceOffline;

    try {
      maplibregl.setWorkerUrl('/maplibre-gl-worker.mjs');
      map = new maplibregl.Map({
        container,
        style: styleUrlOrObject,
        center: [initialCamera.longitude, initialCamera.latitude],
        zoom: initialCamera.zoom,
        attributionControl: false,
      });

      map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');

      const syncDeckView = () => {
        if (!map || !deck) return;
        const center = map.getCenter();
        deck.setProps({
          viewState: {
            longitude: center.lng,
            latitude: center.lat,
            zoom: map.getZoom(),
            bearing: map.getBearing(),
            pitch: map.getPitch(),
          },
          layers: deckLayersRef.current,
        });
      };

      deck = new Deck<MapView>({
        parent: deckContainer,
        views: new MapView({ id: 'up-map', repeat: true }),
        controller: false,
        initialViewState: {
          longitude: initialCamera.longitude,
          latitude: initialCamera.latitude,
          zoom: initialCamera.zoom,
          bearing: 0,
          pitch: 0,
        },
        layers: deckLayersRef.current,
        onError: () => {
          setWebglRuntimeError(true);
        },
      });

      map.on('error', () => {
        // Gracefully switch to inline UP GeoJSON basemap if remote vector tiles fail
        if (!fellBackToOffline && map) {
          fellBackToOffline = true;
          map.setStyle(UP_OFFLINE_MAP_STYLE);
          setUsingOfflineBasemap(true);
        }
      });
      map.on('render', syncDeckView);
      map.on('move', syncDeckView);
      map.on('resize', syncDeckView);

      map.on('click', (event: maplibregl.MapMouseEvent) => {
        if (!deck) return;
        try {
          const picked = deck.pickObject({
            x: event.point.x,
            y: event.point.y,
            radius: 12,
          });
          if (!picked || !picked.object) return;
          if (picked.layer?.id === 'incidents-scatter-layer') {
            setSelectedEntity({
              kind: 'incident',
              data: picked.object as MunicipalIncidentDto,
            });
          } else if (picked.layer?.id === 'h3-hotspots-layer') {
            const wrapped = picked.object as { cluster: ClusterDto };
            if (wrapped?.cluster) {
              setSelectedEntity({ kind: 'cluster', data: wrapped.cluster });
            }
          }
        } catch {
          // ignore picking errors
        }
      });

      mapRef.current = map;
      deckRef.current = deck;
    } catch {
      queueMicrotask(() => setWebglRuntimeError(true));
    }

    return () => {
      if (deck) {
        deck.finalize();
      }
      if (map) {
        map.remove();
      }
      deckRef.current = null;
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [webglSupported]);

  // Update deck layers when props/toggles change
  useEffect(() => {
    deckLayersRef.current = deckLayers;
    if (deckRef.current) {
      deckRef.current.setProps({ layers: deckLayers });
    }
  }, [deckLayers]);

  // Auto-fit camera bounds when city filter or active routes change
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (computeBounds) {
      map.fitBounds(computeBounds, { padding: 56, maxZoom: 13.2, duration: 550 });
    } else {
      const cam = getCameraForCity(cityCode);
      map.easeTo({
        center: [cam.longitude, cam.latitude],
        zoom: cam.zoom,
        duration: 550,
      });
    }
  }, [cityCode, computeBounds]);

  // Clear inspected entity when switching cities
  const prevCityRef = useRef<CityCode | 'ALL'>(cityCode);
  useEffect(() => {
    if (prevCityRef.current !== cityCode) {
      prevCityRef.current = cityCode;
      queueMicrotask(() => setSelectedEntity(null));
    }
  }, [cityCode]);

  const toggleLayer = (key: keyof LayerVisibility) => {
    setLayers((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  return (
    <div className="space-y-4">
      {/* Layer Toggles & Legend */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3 shadow-2xs">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            aria-pressed={layers.hotspots}
            onClick={() => toggleLayer('hotspots')}
            className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold border ${
              layers.hotspots
                ? 'border-slate-900 bg-slate-900 text-amber-300'
                : 'border-slate-300 bg-white text-slate-700'
            }`}
          >
            <Layers className="h-3.5 w-3.5" aria-hidden="true" />
            H3 Hotspots
          </button>
          <button
            type="button"
            aria-pressed={layers.optimizedRoutes}
            onClick={() => toggleLayer('optimizedRoutes')}
            className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold border ${
              layers.optimizedRoutes
                ? 'border-cyan-700 bg-cyan-950 text-cyan-200'
                : 'border-slate-300 bg-white text-slate-700'
            }`}
          >
            <Route className="h-3.5 w-3.5" aria-hidden="true" />
            Optimized Routes
          </button>
          <button
            type="button"
            aria-pressed={layers.fifoRoutes}
            onClick={() => toggleLayer('fifoRoutes')}
            className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold border ${
              layers.fifoRoutes
                ? 'border-orange-600 bg-orange-600 text-white'
                : 'border-slate-300 bg-white text-slate-700'
            }`}
          >
            <Navigation className="h-3.5 w-3.5" aria-hidden="true" />
            FIFO Baseline
          </button>
          <button
            type="button"
            aria-pressed={layers.fleet}
            onClick={() => toggleLayer('fleet')}
            className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold border ${
              layers.fleet
                ? 'border-emerald-700 bg-emerald-950 text-emerald-200'
                : 'border-slate-300 bg-white text-slate-700'
            }`}
          >
            <Truck className="h-3.5 w-3.5" aria-hidden="true" />
            Live Fleet
          </button>
          <button
            type="button"
            onClick={handleFitBounds}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100"
          >
            <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
            Fit View
          </button>
        </div>

        {/* Hotspot Legend */}
        <div className="flex flex-wrap items-center gap-3 text-xs text-slate-700">
          <span
            className={`rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase ${
              usingOfflineBasemap
                ? 'border-amber-200 bg-amber-50 text-amber-900'
                : 'border-emerald-200 bg-emerald-50 text-emerald-900'
            }`}
          >
            {usingOfflineBasemap ? 'Offline UP Basemap' : 'OpenFreeMap Streets'}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-3 w-3 rounded-sm bg-red-500" aria-hidden="true" />
            75–100
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-3 w-3 rounded-sm bg-amber-500" aria-hidden="true" />
            50–74
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-3 w-3 rounded-sm bg-teal-500" aria-hidden="true" />
            &lt;50
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-5 rounded-full bg-cyan-500" aria-hidden="true" />
            Optimized
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-5 rounded-full bg-orange-500" aria-hidden="true" />
            FIFO
          </span>
        </div>
      </div>

      {/* Map Canvas Container */}
      <div
        data-testid="map-canvas-container"
        className="relative h-[480px] w-full overflow-hidden rounded-2xl border border-slate-300 bg-slate-950 shadow-sm"
      >
        {webglFailed ? (
          <Fallback2DSvgMap
            cityCode={cityCode}
            clusters={clusters}
            incidents={incidents}
            dispatch={dispatch}
            simulationFrame={simulationFrame}
            layers={layers}
            onInspect={setSelectedEntity}
          />
        ) : (
          <>
            <div ref={mapHostRef} className="h-full w-full" />
            <div
              ref={deckHostRef}
              className="pointer-events-none absolute inset-0 h-full w-full"
            />
          </>
        )}
      </div>

      {/* Quick-Select Hotspot Bar (accessible complement to deck.gl canvas picking) */}
      {clusters.length > 0 && (
        <div
          className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white p-3 shadow-2xs"
          data-testid="map-hotspot-selector"
        >
          <span className="text-xs font-bold text-slate-600">Inspect Hotspots:</span>
          {clusters.slice(0, 10).map((cluster) => {
            const isSelected =
              selectedEntity?.kind === 'cluster' &&
              selectedEntity.data.id === cluster.id;
            return (
              <button
                key={cluster.id}
                type="button"
                aria-pressed={isSelected}
                onClick={() => setSelectedEntity({ kind: 'cluster', data: cluster })}
                className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold transition ${
                  isSelected
                    ? 'border-slate-900 bg-slate-900 text-amber-300'
                    : 'border-slate-200 bg-slate-50 text-slate-800 hover:border-amber-400 hover:bg-amber-50'
                }`}
              >
                <MapPin className="h-3 w-3 shrink-0" aria-hidden="true" />
                <span className="capitalize">{cluster.category.replace('_', ' ')}</span>
                <span className="font-mono text-[11px] opacity-80">
                  {cluster.priorityScore.toFixed(0)}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* Click-to-Inspect Details Panel */}
      {selectedEntity && (
        <div
          className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs"
          data-testid="map-inspect-panel"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2">
              <MapPin className="h-4 w-4 text-amber-600" aria-hidden="true" />
              <h3 className="text-sm font-bold text-slate-900">
                {selectedEntity.kind === 'cluster'
                  ? `H3 Cluster ${selectedEntity.data.h3Index} (${selectedEntity.data.category})`
                  : `${selectedEntity.data.referenceCode} — ${selectedEntity.data.title}`}
              </h3>
            </div>
            <button
              type="button"
              onClick={() => setSelectedEntity(null)}
              className="min-h-[36px] rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-100"
            >
              Close
            </button>
          </div>

          {selectedEntity.kind === 'cluster' ? (
            <div className="mt-2 space-y-2 text-xs text-slate-700">
              <p>
                Priority Score:{' '}
                <strong>{selectedEntity.data.priorityScore.toFixed(0)} / 100</strong> ·
                Corroboration: <strong>{selectedEntity.data.corroborationCount}</strong> ·
                Status: <strong>{selectedEntity.data.status}</strong>
              </p>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {selectedEntity.data.priorityBreakdown.factors.map((f) => (
                  <div
                    key={f.key}
                    className="rounded-lg border border-slate-200 bg-slate-50 p-2"
                  >
                    <div className="font-semibold text-slate-900">{f.label}</div>
                    <div className="text-amber-700 font-bold">
                      {f.points} / {f.maxPoints}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="mt-2 text-xs text-slate-700 space-y-1">
              <p>{selectedEntity.data.description}</p>
              <p className="text-slate-500">
                {selectedEntity.data.addressLabel} · Severity:{' '}
                <strong>{selectedEntity.data.severity}</strong> · Status:{' '}
                <strong>{selectedEntity.data.status}</strong>
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default function MapPanel(props: MapPanelProps) {
  return (
    <MapErrorBoundary
      fallback={
        <div data-testid="map-canvas-container">
          <Fallback2DSvgMap
            cityCode={props.cityCode}
            clusters={props.clusters}
            incidents={props.incidents}
            dispatch={props.dispatch}
            simulationFrame={props.simulationFrame}
            layers={{
              hotspots: true,
              optimizedRoutes: true,
              fifoRoutes: false,
              fleet: true,
            }}
            onInspect={() => undefined}
          />
        </div>
      }
    >
      <MapPanelInner {...props} />
    </MapErrorBoundary>
  );
}
