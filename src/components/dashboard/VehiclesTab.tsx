'use client';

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
      {/* Playback Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-zinc-200 bg-white px-4 py-3">
        <div className="flex flex-wrap items-center gap-2.5 text-xs">
          <span className="font-medium text-zinc-900">
            SIMULATED FLEET TELEMETRY
          </span>
          {simulationFrame && (
            <span className="font-mono text-[11px] text-zinc-500 tabular-nums">
              Clock {formatDuration(simulationFrame.elapsedSec)}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onReplay}
            className="min-h-[32px] rounded-md border border-zinc-300 bg-white px-2.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
          >
            Replay from Depot
          </button>

          <button
            type="button"
            aria-pressed={simLoop}
            onClick={onToggleLoop}
            className={`min-h-[32px] rounded-md border px-2.5 text-xs font-medium ${
              simLoop
                ? 'border-zinc-900 bg-zinc-900 text-white'
                : 'border-zinc-300 bg-white text-zinc-700 hover:bg-zinc-50'
            }`}
          >
            Loop: {simLoop ? 'On' : 'Off'}
          </button>

          <div
            role="group"
            aria-label="Simulation speed"
            className="inline-flex overflow-hidden rounded-md border border-zinc-300 bg-white"
          >
            {([1, 5, 10] as const).map((spd) => (
              <button
                key={spd}
                type="button"
                onClick={() => onChangeSpeed(spd)}
                className={`min-h-[32px] px-2.5 text-xs font-medium tabular-nums ${
                  simSpeed === spd
                    ? 'bg-zinc-900 text-white'
                    : 'text-zinc-600 hover:bg-zinc-50'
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
              className="min-h-[32px] rounded-md border border-zinc-300 bg-white px-2.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
            >
              View on Map
            </button>
          )}
        </div>
      </div>

      {/* Vehicle Cards */}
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
              className="rounded-lg border border-zinc-200 bg-white p-4"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-zinc-900">{veh.name}</h3>
                  <p className="mt-0.5 text-xs text-zinc-500">
                    <span className="font-mono text-zinc-700">{veh.code}</span>
                    {' · '}
                    {veh.cityCode}
                    {' · '}
                    {formatEnumLabel(veh.vehicleType)}
                  </p>
                </div>

                <StatusBadge
                  label={formatEnumLabel(displayStatus)}
                  tone={statusTone(displayStatus)}
                  dot
                  pulse={displayStatus === 'en_route' || displayStatus === 'servicing'}
                />
              </div>

              {/* Progress */}
              <div className="mt-4">
                <div className="mb-1 flex items-center justify-between text-xs text-zinc-500">
                  <span>Progress</span>
                  <span className="font-medium text-zinc-900 tabular-nums">
                    {progressPct.toFixed(0)}%
                  </span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-100">
                  <div
                    className={`h-full rounded-full transition-all duration-500 ${
                      displayStatus === 'completed' ? 'bg-emerald-600' : 'bg-teal-700'
                    }`}
                    style={{ width: `${Math.min(100, Math.max(0, progressPct))}%` }}
                  />
                </div>
              </div>

              {totalStops > 0 && (
                <div className="mt-3 flex items-center gap-1.5" aria-label="Stop progression">
                  {Array.from({ length: totalStops }).map((_, idx) => {
                    const isDone = idx < completedCount;
                    const isCurrent =
                      idx === (sim?.currentStopIndex ?? 0) && displayStatus !== 'completed';
                    return (
                      <div key={idx} className="flex flex-1 items-center gap-1">
                        <span
                          className={`h-2 w-2 shrink-0 rounded-full ${
                            isDone
                              ? 'bg-emerald-600'
                              : isCurrent
                                ? 'bg-amber-600 ring-2 ring-amber-100'
                                : 'bg-zinc-200'
                          }`}
                        />
                        {idx < totalStops - 1 && (
                          <span
                            className={`h-px flex-1 ${
                              isDone ? 'bg-emerald-400' : 'bg-zinc-200'
                            }`}
                          />
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-2.5 border-t border-zinc-100 pt-3.5 text-xs">
                <div>
                  <dt className="text-zinc-500">Current Stop</dt>
                  <dd className="mt-0.5 font-medium text-zinc-900 tabular-nums">
                    {currentStop}
                  </dd>
                </div>
                <div>
                  <dt className="text-zinc-500">Coordinates</dt>
                  <dd className="mt-0.5 font-mono font-medium text-zinc-900 tabular-nums">
                    {lat.toFixed(4)}, {lng.toFixed(4)}
                  </dd>
                </div>
                <div>
                  <dt className="text-zinc-500">Capacity</dt>
                  <dd className="mt-0.5 font-medium text-zinc-900">
                    {veh.capacityUnits} units
                  </dd>
                </div>
                <div>
                  <dt className="text-zinc-500">ETA Next Stop</dt>
                  <dd className="mt-0.5 font-medium text-zinc-900 tabular-nums">
                    {sim?.etaNextStopSec !== null && sim?.etaNextStopSec !== undefined
                      ? formatDuration(sim.etaNextStopSec)
                      : '—'}
                  </dd>
                </div>
              </dl>

              {veh.capabilities.length > 0 && (
                <p className="mt-3 border-t border-zinc-100 pt-2.5 text-[11px] text-zinc-500">
                  {veh.capabilities.map(formatEnumLabel).join(' · ')}
                </p>
              )}
            </article>
          );
        })}
      </div>
    </div>
  );
}
