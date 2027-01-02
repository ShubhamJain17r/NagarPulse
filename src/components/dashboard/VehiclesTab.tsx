'use client';

import {
  Compass,
  MapPin,
  Navigation,
  Pause,
  Play,
  RotateCcw,
  Truck,
} from 'lucide-react';
import type { VehicleDto } from '@/db/repository';
import type { SimulationFrame, VehicleSimulationState } from '@/engine/types';
import { StatusBadge, type BadgeTone } from '@/components/ui';

interface VehiclesTabProps {
  vehicles: VehicleDto[];
  simulationFrame: SimulationFrame | null;
  simLoop: boolean;
  simSpeed: 1 | 5 | 10;
  onToggleLoop: () => void;
  onChangeSpeed: (speed: 1 | 5 | 10) => void;
  onReplay: () => void;
  onFocusMap?: () => void;
}

function formatDuration(totalSeconds: number): string {
  const sec = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m ${s}s`;
  return `${s}s`;
}

function formatEnumLabel(raw: string): string {
  return raw
    .split('_')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

function statusTone(
  status: VehicleSimulationState['status'] | VehicleDto['status']
): BadgeTone {
  switch (status) {
    case 'en_route':
      return 'sky';
    case 'servicing':
      return 'amber';
    case 'completed':
      return 'emerald';
    case 'maintenance':
      return 'red';
    default:
      return 'slate';
  }
}

export function VehiclesTab({
  vehicles,
  simulationFrame,
  simLoop,
  simSpeed,
  onToggleLoop,
  onChangeSpeed,
  onReplay,
  onFocusMap,
}: VehiclesTabProps) {
  const simById = new Map<string, VehicleSimulationState>(
    (simulationFrame?.vehicles ?? []).map((v) => [v.vehicleId, v])
  );

  return (
    <div className="space-y-4" data-testid="vehicles-tab">
      {/* Fleet Playback Control Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-xs">
        <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-slate-800">
          <Navigation className="h-4 w-4 text-teal-700" aria-hidden="true" />
          <span>SIMULATED FLEET TELEMETRY</span>
          {simulationFrame && (
            <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-[11px] text-slate-700 tabular-nums">
              Clock: {formatDuration(simulationFrame.elapsedSec)}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onReplay}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            Replay from Depot
          </button>

          <button
            type="button"
            aria-pressed={simLoop}
            onClick={onToggleLoop}
            className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold ${
              simLoop
                ? 'border-teal-700 bg-teal-700 text-white'
                : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            {simLoop ? (
              <Play className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <Pause className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            Loop: {simLoop ? 'On' : 'Off'}
          </button>

          <div
            role="group"
            aria-label="Simulation speed"
            className="inline-flex overflow-hidden rounded-lg border border-slate-300 bg-slate-50"
          >
            {([1, 5, 10] as const).map((spd) => (
              <button
                key={spd}
                type="button"
                onClick={() => onChangeSpeed(spd)}
                className={`min-h-[36px] px-2.5 text-xs font-bold transition ${
                  simSpeed === spd
                    ? 'bg-slate-900 text-amber-300'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                {spd}x
              </button>
            ))}
          </div>

          {onFocusMap && (
            <button
              type="button"
              onClick={onFocusMap}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100"
            >
              <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
              Focus on Map
            </button>
          )}
        </div>
      </div>

      {/* Vehicle Cards Grid */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {vehicles.map((veh) => {
          const sim = simById.get(veh.id);
          const displayStatus = sim?.status ?? veh.status;
          const lat = sim?.lat ?? veh.depotLat;
          const lng = sim?.lng ?? veh.depotLng;
          const progressPct = sim?.progressPct ?? 0;
          const totalStops = sim?.totalStops ?? 0;
          const completedCount = sim?.completedStopIds.length ?? 0;
          const currentStop =
            totalStops > 0
              ? `${Math.min((sim?.currentStopIndex ?? 0) + 1, totalStops)} / ${totalStops}`
              : 'Idle at depot';

          return (
            <article
              key={veh.id}
              data-testid={`vehicle-card-${veh.id}`}
              className="rounded-xl border border-slate-200/90 bg-white p-5 shadow-xs"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-slate-900 text-amber-300 shrink-0">
                    <Truck className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">{veh.name}</h3>
                    <p className="text-xs text-slate-500">
                      <span className="font-mono font-semibold text-slate-700">{veh.code}</span>
                      {' · '}
                      {veh.cityCode}
                      {' · '}
                      {formatEnumLabel(veh.vehicleType)}
                    </p>
                  </div>
                </div>

                <StatusBadge
                  label={formatEnumLabel(displayStatus)}
                  tone={statusTone(displayStatus)}
                  dot
                  pulse={displayStatus === 'en_route' || displayStatus === 'servicing'}
                />
              </div>

              {/* Progress bar */}
              <div className="mt-4">
                <div className="mb-1 flex items-center justify-between text-xs text-slate-600">
                  <span>Route Progress</span>
                  <span className="font-bold text-slate-900 tabular-nums">
                    {progressPct.toFixed(0)}%
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                  <div
                    className={`h-full rounded-full transition-all duration-500 ${
                      displayStatus === 'completed' ? 'bg-emerald-500' : 'bg-teal-600'
                    }`}
                    style={{ width: `${Math.min(100, Math.max(0, progressPct))}%` }}
                  />
                </div>
              </div>

              {/* Stop Timeline Dots */}
              {totalStops > 0 && (
                <div className="mt-3 flex items-center gap-1.5" aria-label="Stop progression">
                  {Array.from({ length: totalStops }).map((_, idx) => {
                    const isDone = idx < completedCount;
                    const isCurrent =
                      idx === (sim?.currentStopIndex ?? 0) && displayStatus !== 'completed';
                    return (
                      <div key={idx} className="flex flex-1 items-center gap-1">
                        <span
                          className={`h-2.5 w-2.5 shrink-0 rounded-full ${
                            isDone
                              ? 'bg-emerald-500'
                              : isCurrent
                                ? 'bg-amber-500 ring-2 ring-amber-200'
                                : 'bg-slate-200'
                          }`}
                        />
                        {idx < totalStops - 1 && (
                          <span
                            className={`h-0.5 flex-1 rounded ${
                              isDone ? 'bg-emerald-400' : 'bg-slate-200'
                            }`}
                          />
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              <dl className="mt-4 grid grid-cols-2 gap-3 text-xs">
                <div className="rounded-lg bg-slate-50 p-2.5 border border-slate-100">
                  <dt className="text-slate-500">Current Stop</dt>
                  <dd className="mt-0.5 font-semibold text-slate-900 tabular-nums">
                    {currentStop}
                  </dd>
                </div>
                <div className="rounded-lg bg-slate-50 p-2.5 border border-slate-100">
                  <dt className="text-slate-500">Live Coordinates</dt>
                  <dd className="mt-0.5 flex items-center gap-1 font-mono font-semibold text-slate-900 tabular-nums">
                    <Compass className="h-3 w-3 text-sky-600 shrink-0" aria-hidden="true" />
                    {lat.toFixed(4)}, {lng.toFixed(4)}
                  </dd>
                </div>
                <div className="rounded-lg bg-slate-50 p-2.5 border border-slate-100">
                  <dt className="text-slate-500">Capacity</dt>
                  <dd className="mt-0.5 font-semibold text-slate-900">
                    {veh.capacityUnits} cluster units
                  </dd>
                </div>
                <div className="rounded-lg bg-slate-50 p-2.5 border border-slate-100">
                  <dt className="text-slate-500">ETA Next Stop</dt>
                  <dd className="mt-0.5 font-semibold text-slate-900 tabular-nums">
                    {sim?.etaNextStopSec !== null && sim?.etaNextStopSec !== undefined
                      ? formatDuration(sim.etaNextStopSec)
                      : '—'}
                  </dd>
                </div>
              </dl>

              <div className="mt-3 flex flex-wrap gap-1.5">
                {veh.capabilities.map((cap) => (
                  <span
                    key={cap}
                    className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-700"
                  >
                    {formatEnumLabel(cap)}
                  </span>
                ))}
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}
