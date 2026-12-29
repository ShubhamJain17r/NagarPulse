'use client';

import { MapPin } from 'lucide-react';
import type { UpLocationRecord } from '@/data/up-locations';
import { UP_CITIES } from '@/data/up-locations';
import type { AreaType, CityCode } from '@/engine/types';

interface WardPinPickerProps {
  cityCode: CityCode;
  areaType: AreaType;
  locations: UpLocationRecord[];
  selectedLocationId: string;
  lat: number;
  lng: number;
  lang: 'hi' | 'en';
  heading: string;
  helpText: string;
  selectedLabel: string;
  onSelectLocation: (loc: UpLocationRecord) => void;
  onCustomCoordinate?: (lat: number, lng: number) => void;
}

export function WardPinPicker({
  cityCode,
  areaType,
  locations,
  selectedLocationId,
  lat,
  lng,
  lang,
  heading,
  helpText,
  selectedLabel,
  onSelectLocation,
  onCustomCoordinate,
}: WardPinPickerProps) {
  const cityLocations = locations.filter((l) => l.cityCode === cityCode);
  const matchingLocations = cityLocations.filter((l) => l.areaType === areaType);
  const displayLocations = matchingLocations.length > 0 ? matchingLocations : cityLocations;

  const cityCenter = UP_CITIES[cityCode];
  // Compute bounding box from the active area locations so pins spread cleanly across the canvas
  const bboxLocations = displayLocations.length > 0 ? displayLocations : cityLocations;
  const lats = [...bboxLocations.map((l) => l.lat), lat];
  const lngs = [...bboxLocations.map((l) => l.lng), lng];

  const minLat = Math.min(...lats) - 0.02;
  const maxLat = Math.max(...lats) + 0.02;
  const minLng = Math.min(...lngs) - 0.025;
  const maxLng = Math.max(...lngs) + 0.025;

  const latSpan = Math.max(0.03, maxLat - minLat);
  const lngSpan = Math.max(0.03, maxLng - minLng);

  const toPercent = (pointLat: number, pointLng: number) => {
    const xPct = ((pointLng - minLng) / lngSpan) * 100;
    const yPct = (1 - (pointLat - minLat) / latSpan) * 100;
    return {
      xPct: Math.min(90, Math.max(10, xPct)),
      yPct: Math.min(84, Math.max(16, yPct)),
    };
  };

  const activePin = toPercent(lat, lng);
  const selectedLocation =
    displayLocations.find((l) => l.id === selectedLocationId) ?? null;

  const handleCanvasClick = (event: React.MouseEvent<HTMLDivElement>) => {
    if (!onCustomCoordinate) return;
    if ((event.target as HTMLElement).closest('button')) return;
    const rect = event.currentTarget.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const xRatio = (event.clientX - rect.left) / rect.width;
    const yRatio = (event.clientY - rect.top) / rect.height;
    const clickedLng = Number((minLng + xRatio * lngSpan).toFixed(5));
    const clickedLat = Number((maxLat - yRatio * latSpan).toFixed(5));
    onCustomCoordinate(clickedLat, clickedLng);
  };

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">{heading}</h3>
          <p className="text-xs text-slate-600">{helpText}</p>
        </div>
        <span className="rounded-full bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-900 border border-amber-200">
          {selectedLabel}: {lat.toFixed(4)}, {lng.toFixed(4)}
        </span>
      </div>

      {/* Interactive Pin Map Canvas */}
      <div
        onClick={handleCanvasClick}
        className="relative h-60 w-full overflow-hidden rounded-lg border border-slate-300 bg-gradient-to-br from-emerald-50 via-slate-50 to-sky-50"
        data-testid="citizen-pin-canvas"
      >
        {/* Subtle decorative grid + river arc (no external tiles needed) */}
        <svg
          className="pointer-events-none absolute inset-0 h-full w-full"
          viewBox="0 0 400 240"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <defs>
            <pattern id="upGrid" width="40" height="40" patternUnits="userSpaceOnUse">
              <path
                d="M 40 0 L 0 0 0 40"
                fill="none"
                stroke="#cbd5e1"
                strokeWidth="0.7"
                strokeDasharray="3 3"
              />
            </pattern>
          </defs>
          <rect width="400" height="240" fill="url(#upGrid)" />
          <path
            d="M -10 155 Q 110 105 215 138 T 415 95"
            fill="none"
            stroke="#bae6fd"
            strokeWidth="12"
            strokeLinecap="round"
            opacity="0.75"
          />
          <text
            x="16"
            y="24"
            fill="#475569"
            fontSize="11"
            fontWeight="600"
          >
            {lang === 'hi' ? cityCenter.nameHi : cityCenter.name} — Uttar Pradesh
          </text>
        </svg>

        {/* Active custom/selected crosshair marker */}
        <div
          style={{ left: `${activePin.xPct}%`, top: `${activePin.yPct}%` }}
          className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 z-10"
          aria-hidden="true"
        >
          <span className="block h-7 w-7 rounded-full border-2 border-amber-500 bg-amber-400/30 animate-pulse" />
        </div>

        {/* Compact numbered markers to prevent label overlap on mobile & desktop */}
        {displayLocations.map((loc, idx) => {
          const pos = toPercent(loc.lat, loc.lng);
          const isSelected = loc.id === selectedLocationId;
          const shortName = loc.wardName || loc.village || loc.landmark;

          return (
            <button
              key={loc.id}
              type="button"
              onClick={() => onSelectLocation(loc)}
              aria-pressed={isSelected}
              aria-label={`${idx + 1}. ${shortName}`}
              style={{ left: `${pos.xPct}%`, top: `${pos.yPct}%` }}
              className={`absolute -translate-x-1/2 -translate-y-1/2 inline-flex h-8 w-8 items-center justify-center rounded-full text-xs font-extrabold shadow-md transition ${
                isSelected
                  ? 'z-30 bg-slate-900 text-amber-300 ring-2 ring-amber-400 scale-110'
                  : 'z-20 bg-white text-slate-900 border-2 border-slate-400 hover:bg-amber-50 hover:border-amber-500'
              }`}
              title={`${idx + 1}. ${shortName}`}
            >
              {idx + 1}
            </button>
          );
        })}

        {/* Single compact badge for the currently selected pin */}
        {selectedLocation && (
          <div className="pointer-events-none absolute bottom-2 left-2 z-30 inline-flex max-w-[calc(100%-1rem)] items-center gap-1.5 rounded-full bg-slate-900/95 px-3 py-1 text-xs font-semibold text-amber-300 shadow">
            <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="truncate">
              {selectedLocation.wardName || selectedLocation.village || selectedLocation.landmark}
            </span>
          </div>
        )}
      </div>

      {/* Non-overlapping, touch-friendly ward/village selector grid */}
      <div
        className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3"
        data-testid="citizen-pin-list"
      >
        {displayLocations.map((loc, idx) => {
          const isSelected = loc.id === selectedLocationId;
          const shortName = loc.wardName || loc.village || loc.landmark;

          return (
            <button
              key={`btn-${loc.id}`}
              type="button"
              onClick={() => onSelectLocation(loc)}
              aria-pressed={isSelected}
              className={`inline-flex min-h-[44px] items-center gap-2 rounded-xl border px-3 py-2 text-left text-xs font-semibold transition ${
                isSelected
                  ? 'border-slate-900 bg-slate-900 text-amber-300 shadow-xs'
                  : 'border-slate-200 bg-slate-50 text-slate-800 hover:border-amber-400 hover:bg-amber-50'
              }`}
            >
              <span
                className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${
                  isSelected
                    ? 'bg-amber-400 text-slate-950'
                    : 'bg-white text-slate-700 border border-slate-300'
                }`}
              >
                {idx + 1}
              </span>
              <span className="truncate">{shortName}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
