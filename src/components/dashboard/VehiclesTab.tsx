'use client';

import { Compass, Navigation, Truck } from 'lucide-react';
import type { VehicleDto } from '@/db/repository';
import type { SimulationFrame, VehicleSimulationState } from '@/engine/types';

interface VehiclesTabProps {
  vehicles: VehicleDto[];
  simulationFrame: SimulationFrame | null;
}

function statusPillClasses(status: VehicleSimulationState['status'] | VehicleDto['status']) {
  switch (status) {
    case 'en_route':
      return 'bg-cyan-100 text-cyan-900 border-cyan-200';
    case 'servicing':
      return 'bg-amber-100 text-amber-900 border-amber-200';
    case 'completed':
      return 'bg-emerald-100 text-emerald-900 border-emerald-200';
    case 'maintenance':
      return 'bg-red-100 text-red-900 border-red-200';
    default:
      return 'bg-slate-100 text-slate-800 border-slate-200';
  }
}

export function VehiclesTab({ vehicles, simulationFrame }: VehiclesTabProps) {
  const simById = new Map<string, VehicleSimulationState>(
    (simulationFrame?.vehicles ?? []).map((v) => [v.vehicleId, v])
  );

  return (
    <div className="space-y-4" data-testid="vehicles-tab">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs font-semibold text-amber-950">
        <span className="flex items-center gap-2">
          <Navigation className="h-4 w-4 text-amber-700" aria-hidden="true" />
          SIMULATED FLEET TELEMETRY — Live 1s deterministic simulation along assigned UP routes
        </span>
        {simulationFrame && (
          <span className="font-mono text-[11px]">
            Elapsed: {Math.floor(simulationFrame.elapsedSec)}s
          </span>
        )}
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {vehicles.map((veh) => {
          const sim = simById.get(veh.id);
          const displayStatus = sim?.status ?? veh.status;
          const lat = sim?.lat ?? veh.depotLat;
          const lng = sim?.lng ?? veh.depotLng;
          const progressPct = sim?.progressPct ?? 0;
          const totalStops = sim?.totalStops ?? 0;
          const currentStop =
            totalStops > 0
              ? `${Math.min((sim?.currentStopIndex ?? 0) + 1, totalStops)} / ${totalStops}`
              : 'Idle at depot';

          return (
            <article
              key={veh.id}
              data-testid={`vehicle-card-${veh.id}`}
              className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-slate-900 text-amber-300">
                    <Truck className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">{veh.name}</h3>
                    <p className="font-mono text-xs text-slate-500">
                      {veh.code} · {veh.cityCode} · {veh.vehicleType.replace('_', ' ')}
                    </p>
                  </div>
                </div>

                <span
                  className={`rounded-full border px-2.5 py-0.5 text-xs font-bold ${statusPillClasses(
                    displayStatus
                  )}`}
                >
                  {displayStatus}
                </span>
              </div>

              {/* Progress bar */}
              <div className="mt-4">
                <div className="mb-1 flex items-center justify-between text-xs text-slate-600">
                  <span>Route Progress</span>
                  <span className="font-bold text-slate-900">
                    {progressPct.toFixed(0)}%
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                  <div
                    className="h-full rounded-full bg-emerald-500 transition-all duration-500"
                    style={{ width: `${Math.min(100, Math.max(0, progressPct))}%` }}
                  />
                </div>
              </div>

              <dl className="mt-4 grid grid-cols-2 gap-3 text-xs">
                <div className="rounded-xl bg-slate-50 p-2.5">
                  <dt className="text-slate-500">Current Stop</dt>
                  <dd className="mt-0.5 font-semibold text-slate-900">{currentStop}</dd>
                </div>
                <div className="rounded-xl bg-slate-50 p-2.5">
                  <dt className="text-slate-500">Live Coordinates</dt>
                  <dd className="mt-0.5 flex items-center gap-1 font-mono font-semibold text-slate-900">
                    <Compass className="h-3 w-3 text-sky-600" aria-hidden="true" />
                    {lat.toFixed(4)}, {lng.toFixed(4)}
                  </dd>
                </div>
                <div className="rounded-xl bg-slate-50 p-2.5">
                  <dt className="text-slate-500">Capacity</dt>
                  <dd className="mt-0.5 font-semibold text-slate-900">
                    {veh.capacityUnits} cluster units
                  </dd>
                </div>
                <div className="rounded-xl bg-slate-50 p-2.5">
                  <dt className="text-slate-500">ETA Next Stop</dt>
                  <dd className="mt-0.5 font-semibold text-slate-900">
                    {sim?.etaNextStopSec !== null && sim?.etaNextStopSec !== undefined
                      ? `${Math.ceil(sim.etaNextStopSec / 60)} min (${sim.etaNextStopSec}s)`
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
                    {cap.replace('_', ' ')}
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
