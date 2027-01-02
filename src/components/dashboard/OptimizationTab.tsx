'use client';

import { useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { DispatchRunDto, VehicleDto } from '@/db/repository';
import type { CityCode } from '@/engine/types';
import type { WhatIfSimulationResult } from '@/engine/vrp/solver';
import type { OperatorRole } from '@/lib/auth';
import { ChartContainer } from '@/components/ui';

interface OptimizationTabProps {
  cityCode: CityCode | 'ALL';
  operatorRole: OperatorRole;
  dispatch: DispatchRunDto | null;
  vehicles?: VehicleDto[];
  onRefreshState: () => Promise<void>;
}

function formatRoutingLabel(source: DispatchRunDto['routingSource']): string {
  return source === 'osrm' ? 'Road Network (OSRM)' : 'Approximate UP Circuity';
}

export function OptimizationTab({
  cityCode,
  operatorRole,
  dispatch,
  vehicles = [],
  onRefreshState,
}: OptimizationTabProps) {
  const [optimizing, setOptimizing] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [telemetryExpanded, setTelemetryExpanded] = useState(false);
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  // What-If Crew Capacity & Monsoon Surge Simulator state
  const [demandMultiplier, setDemandMultiplier] = useState(1.5);
  const [disabledVehicleIds, setDisabledVehicleIds] = useState<string[]>([]);
  const [extraRapidVans, setExtraRapidVans] = useState(0);
  const [simulating, setSimulating] = useState(false);
  const [simError, setSimError] = useState<string | null>(null);
  const [simResult, setSimResult] = useState<WhatIfSimulationResult | null>(null);

  const isAdmin = operatorRole === 'admin';

  const handleOptimize = async () => {
    if (optimizing) return;
    setActionError(null);
    setActionMessage(null);
    setOptimizing(true);
    try {
      const res = await fetch('/api/dispatch/optimize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cityCode }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        setActionError(body.error || `Optimization failed (${res.status})`);
        return;
      }
      await onRefreshState();
      setActionMessage(`Dispatch optimized for ${cityCode}.`);
    } catch {
      setActionError('Network error running dispatch optimization.');
    } finally {
      setOptimizing(false);
    }
  };

  const handleReset = async () => {
    if (resetting) return;
    setActionError(null);
    setActionMessage(null);
    setResetting(true);
    try {
      const res = await fetch('/api/dispatch/reset', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cityCode }),
      });
      if (res.status === 403) {
        setActionError('Forbidden (403): Admin role required to reset demo dispatch.');
        return;
      }
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        setActionError(body.error || `Reset failed (${res.status})`);
        return;
      }
      await onRefreshState();
      setActionMessage(`Demo dispatch reset for ${cityCode}.`);
    } catch {
      setActionError('Network error resetting dispatch.');
    } finally {
      setResetting(false);
    }
  };

  const handleExportAudit = async () => {
    if (exporting) return;
    setActionError(null);
    setActionMessage(null);
    setExporting(true);
    try {
      const res = await fetch(`/api/audit/export?city=${encodeURIComponent(cityCode)}`);
      if (res.status === 403) {
        setActionError('Forbidden (403): Admin role required to export audit logs.');
        return;
      }
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        setActionError(body.error || `Export failed (${res.status})`);
        return;
      }
      const data = await res.json();
      const blob = new Blob([JSON.stringify(data, null, 2)], {
        type: 'application/json',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `nagarpulse-audit-${cityCode.toLowerCase()}.json`;
      a.click();
      URL.revokeObjectURL(url);
      setActionMessage(`Exported ${data.count ?? 0} audit log entries.`);
    } catch {
      setActionError('Network error exporting audit log.');
    } finally {
      setExporting(false);
    }
  };

  const toggleVehicleOutage = (vehicleId: string) => {
    setDisabledVehicleIds((prev) =>
      prev.includes(vehicleId) ? prev.filter((id) => id !== vehicleId) : [...prev, vehicleId]
    );
  };

  const handleRunSimulation = async () => {
    if (simulating) return;
    setSimError(null);
    setSimulating(true);
    try {
      const res = await fetch('/api/dispatch/simulate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          cityCode,
          demandMultiplier,
          disabledVehicleIds,
          extraRapidVans,
        }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        setSimError(body.error || `Simulation failed (${res.status})`);
        return;
      }
      const data = (await res.json()) as WhatIfSimulationResult;
      setSimResult(data);
    } catch {
      setSimError('Network error running what-if simulation.');
    } finally {
      setSimulating(false);
    }
  };

  const comparisonChartData = dispatch
    ? [
        {
          metric: 'Distance (km)',
          FIFO: Number(dispatch.baselineDistanceKm.toFixed(1)),
          Optimized: Number(dispatch.optimizedDistanceKm.toFixed(1)),
        },
        {
          metric: 'Duration (min)',
          FIFO: Number(dispatch.baselineDurationMin.toFixed(1)),
          Optimized: Number(dispatch.optimizedDurationMin.toFixed(1)),
        },
        {
          metric: 'Urgency Idx',
          FIFO: Number((dispatch.baselineUrgencyWeightedDelay / 1000).toFixed(1)),
          Optimized: Number((dispatch.optimizedUrgencyWeightedDelay / 1000).toFixed(1)),
        },
      ]
    : [];

  const simChartData = simResult
    ? [
        {
          metric: 'Distance (km)',
          Baseline: Number(simResult.baseline.distanceKm.toFixed(1)),
          Scenario: Number(simResult.simulated.distanceKm.toFixed(1)),
        },
        {
          metric: 'Duration (min)',
          Baseline: Number(simResult.baseline.durationMin.toFixed(1)),
          Scenario: Number(simResult.simulated.durationMin.toFixed(1)),
        },
        {
          metric: 'Urgency Idx',
          Baseline: Number((simResult.baseline.urgencyWeightedDelay / 1000).toFixed(1)),
          Scenario: Number((simResult.simulated.urgencyWeightedDelay / 1000).toFixed(1)),
        },
      ]
    : [];

  return (
    <div className="space-y-5" data-testid="optimization-tab">
      {/* Compact Header Bar */}
      <section className="rounded-lg border border-zinc-200 bg-white px-5 py-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-baseline gap-3">
            <h2 className="text-base font-semibold text-zinc-900">
              Route Optimization
            </h2>
            {dispatch && (
              <span
                data-testid="routing-source-badge"
                className="text-xs text-zinc-500"
              >
                Routing: {formatRoutingLabel(dispatch.routingSource)}
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={!isAdmin || resetting}
              onClick={handleReset}
              data-testid="admin-reset-dispatch-btn"
              title={isAdmin ? 'Reset demo dispatch' : 'Admin role required'}
              className="min-h-[36px] rounded-md border border-zinc-300 bg-white px-3 text-xs font-medium text-zinc-700 hover:bg-zinc-50 disabled:cursor-not-allowed disabled:opacity-45"
            >
              {resetting ? 'Resetting...' : 'Reset Demo Dispatch'}
            </button>
            <button
              type="button"
              disabled={!isAdmin || exporting}
              onClick={handleExportAudit}
              data-testid="admin-export-audit-btn"
              title={isAdmin ? 'Export audit log JSON' : 'Admin role required'}
              className="min-h-[36px] rounded-md border border-zinc-300 bg-white px-3 text-xs font-medium text-zinc-700 hover:bg-zinc-50 disabled:cursor-not-allowed disabled:opacity-45"
            >
              {exporting ? 'Exporting...' : 'Export Audit Log'}
            </button>
            <button
              type="button"
              disabled={optimizing}
              onClick={handleOptimize}
              data-testid="optimize-dispatch-btn"
              className="min-h-[36px] rounded-md bg-zinc-900 px-4 text-xs font-medium text-white hover:bg-zinc-800 disabled:opacity-60"
            >
              {optimizing ? 'Optimizing...' : `Optimize Dispatch (${cityCode})`}
            </button>
          </div>
        </div>

        {!isAdmin && (
          <p className="mt-2 text-[11px] text-zinc-400">
            Reset and audit export require admin role.
          </p>
        )}

        {actionMessage && (
          <p role="status" className="mt-3 text-xs font-medium text-emerald-700">
            {actionMessage}
          </p>
        )}
        {actionError && (
          <p role="alert" className="mt-3 text-xs font-medium text-red-700">
            {actionError}
          </p>
        )}
      </section>

      {dispatch ? (
        <>
          {/* Unified 3-Column Comparison Card */}
          <section className="grid grid-cols-1 divide-y divide-zinc-200 overflow-hidden rounded-lg border border-zinc-200 bg-white md:grid-cols-3 md:divide-x md:divide-y-0">
            <div className="p-5">
              <p className="text-[11px] font-medium uppercase tracking-wide text-zinc-500">
                FIFO Baseline
              </p>
              <dl className="mt-3 space-y-2 text-sm tabular-nums">
                <div className="flex justify-between">
                  <dt className="text-zinc-500">Distance</dt>
                  <dd className="font-medium text-zinc-900">
                    {dispatch.baselineDistanceKm.toFixed(2)} km
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-zinc-500">Duration</dt>
                  <dd className="font-medium text-zinc-900">
                    {dispatch.baselineDurationMin.toFixed(1)} min
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-zinc-500">Urgency Delay</dt>
                  <dd className="font-medium text-zinc-900">
                    {(dispatch.baselineUrgencyWeightedDelay / 1000).toFixed(2)}k
                  </dd>
                </div>
              </dl>
            </div>

            <div className="p-5">
              <p className="text-[11px] font-medium uppercase tracking-wide text-zinc-500">
                Optimized (Clarke-Wright + 2-Opt)
              </p>
              <dl className="mt-3 space-y-2 text-sm tabular-nums">
                <div className="flex justify-between">
                  <dt className="text-zinc-500">Distance</dt>
                  <dd className="font-semibold text-zinc-900">
                    {dispatch.optimizedDistanceKm.toFixed(2)} km
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-zinc-500">Duration</dt>
                  <dd className="font-semibold text-zinc-900">
                    {dispatch.optimizedDurationMin.toFixed(1)} min
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-zinc-500">Urgency Delay</dt>
                  <dd className="font-semibold text-zinc-900">
                    {(dispatch.optimizedUrgencyWeightedDelay / 1000).toFixed(2)}k
                  </dd>
                </div>
              </dl>
            </div>

            <div className="p-5 bg-zinc-50/40">
              <p className="text-[11px] font-medium uppercase tracking-wide text-zinc-500">
                Efficiency Gains
              </p>
              <div className="mt-3 space-y-2.5 tabular-nums">
                <div>
                  <p
                    data-testid="distance-savings-pct"
                    className="text-2xl font-semibold tracking-tight text-emerald-700 leading-none"
                  >
                    {dispatch.savingsPct.toFixed(1)}%
                  </p>
                  <p className="mt-1 text-xs text-zinc-500">
                    {(dispatch.baselineDistanceKm - dispatch.optimizedDistanceKm).toFixed(1)} km distance saved
                  </p>
                </div>
                <div className="border-t border-zinc-200 pt-2 text-xs text-zinc-600">
                  Urgency delay reduced by{' '}
                  <span className="font-semibold text-zinc-900">
                    {dispatch.urgencyReductionPct.toFixed(1)}%
                  </span>
                </div>
              </div>
            </div>
          </section>

          {/* Chart + Planned Routes Side by Side */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            <ChartContainer
              title="FIFO vs. Optimized"
              className="lg:col-span-7"
              heightClass="h-60"
            >
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={comparisonChartData}
                  margin={{ top: 8, right: 16, left: -12, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#e4e4e7" vertical={false} />
                  <XAxis
                    dataKey="metric"
                    tick={{ fontSize: 11, fill: '#52525b' }}
                    axisLine={{ stroke: '#d4d4d8' }}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fontSize: 11, fill: '#71717a' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#ffffff',
                      borderColor: '#e4e4e7',
                      borderRadius: '6px',
                      fontSize: '12px',
                      color: '#18181b',
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '11px', color: '#52525b' }} />
                  <Bar dataKey="FIFO" fill="#d97706" radius={[3, 3, 0, 0]} maxBarSize={42} />
                  <Bar dataKey="Optimized" fill="#0f766e" radius={[3, 3, 0, 0]} maxBarSize={42} />
                </BarChart>
              </ResponsiveContainer>
            </ChartContainer>

            <section className="overflow-hidden rounded-lg border border-zinc-200 bg-white lg:col-span-5">
              <div className="flex items-center justify-between border-b border-zinc-100 px-4 py-3">
                <h3 className="text-sm font-semibold text-zinc-900">
                  Planned Routes
                </h3>
                <span className="text-xs text-zinc-500 tabular-nums">
                  {dispatch.routes.length} crews
                </span>
              </div>
              <ul className="divide-y divide-zinc-100">
                {dispatch.routes.map((route) => {
                  const loadPct = Math.min(
                    100,
                    Math.round((route.loadUnits / Math.max(1, route.capacityUnits)) * 100)
                  );
                  return (
                    <li key={route.vehicleId} className="px-4 py-3 text-xs">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="font-medium text-zinc-900 truncate">
                          {route.vehicleCode} · {route.vehicleName}
                        </span>
                        <span className="font-mono text-[11px] text-zinc-500 shrink-0 tabular-nums">
                          {route.stops.length} {route.stops.length === 1 ? 'stop' : 'stops'} ·{' '}
                          {route.totalDistanceKm.toFixed(1)} km
                        </span>
                      </div>
                      <div className="mt-1.5 flex items-center gap-2">
                        <div className="h-1 flex-1 overflow-hidden rounded-full bg-zinc-100">
                          <div
                            className={`h-full rounded-full ${
                              loadPct >= 85 ? 'bg-amber-600' : 'bg-teal-700'
                            }`}
                            style={{ width: `${loadPct}%` }}
                          />
                        </div>
                        <span className="font-mono text-[10px] text-zinc-500 tabular-nums shrink-0">
                          {route.loadUnits}/{route.capacityUnits} ({loadPct}%)
                        </span>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          </div>

          {/* Expandable Solver Telemetry */}
          <section className="rounded-lg border border-zinc-200 bg-white">
            <button
              type="button"
              aria-expanded={telemetryExpanded}
              onClick={() => setTelemetryExpanded((prev) => !prev)}
              data-testid="solver-telemetry-toggle"
              className="flex w-full min-h-[42px] items-center justify-between px-4 py-2.5 text-left text-xs font-medium text-zinc-800 hover:bg-zinc-50"
            >
              <span>Solver Telemetry ({dispatch.telemetry.algorithm})</span>
              {telemetryExpanded ? (
                <ChevronUp className="h-4 w-4 text-zinc-500" aria-hidden="true" />
              ) : (
                <ChevronDown className="h-4 w-4 text-zinc-500" aria-hidden="true" />
              )}
            </button>

            {telemetryExpanded && (
              <div
                data-testid="solver-telemetry-panel"
                className="border-t border-zinc-200 px-4 py-4"
              >
                <dl className="grid grid-cols-2 gap-x-6 gap-y-3 text-xs sm:grid-cols-4">
                  <div>
                    <dt className="text-zinc-500">Iterations</dt>
                    <dd className="mt-0.5 font-mono font-medium text-zinc-900 tabular-nums">
                      {dispatch.telemetry.iterations}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-zinc-500">Savings Pairs</dt>
                    <dd className="mt-0.5 font-mono font-medium text-zinc-900 tabular-nums">
                      {dispatch.telemetry.savingsPairsEvaluated}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-zinc-500">2-Opt Swaps</dt>
                    <dd className="mt-0.5 font-mono font-medium text-zinc-900 tabular-nums">
                      {dispatch.telemetry.twoOptSwaps}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-zinc-500">Relocate Moves</dt>
                    <dd className="mt-0.5 font-mono font-medium text-zinc-900 tabular-nums">
                      {dispatch.telemetry.relocateMoves}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-zinc-500">Compute Time</dt>
                    <dd className="mt-0.5 font-mono font-medium text-zinc-900 tabular-nums">
                      {dispatch.telemetry.computeTimeMs.toFixed(2)} ms
                    </dd>
                  </div>
                  <div>
                    <dt className="text-zinc-500">Feasibility Violations</dt>
                    <dd className="mt-0.5 font-mono font-medium text-zinc-900 tabular-nums">
                      {dispatch.telemetry.feasibilityViolations}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-zinc-500">FIFO Dominance Floor</dt>
                    <dd className="mt-0.5 font-mono font-medium text-zinc-900">
                      {dispatch.telemetry.fifoFloorApplied ? 'Applied' : 'Not needed'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-zinc-500">Composite Cost (Opt/FIFO)</dt>
                    <dd className="mt-0.5 font-mono font-medium text-zinc-900 tabular-nums">
                      {dispatch.optimizedCompositeCost.toFixed(2)} /{' '}
                      {dispatch.baselineCompositeCost.toFixed(2)}
                    </dd>
                  </div>
                </dl>
              </div>
            )}
          </section>
        </>
      ) : (
        <div className="rounded-lg border border-zinc-200 bg-white p-8 text-center text-sm text-zinc-500">
          No dispatch run yet for {cityCode}. Click &ldquo;Optimize Dispatch&rdquo; to compute routes.
        </div>
      )}

      {/* Compact What-If Scenario Simulator */}
      <section
        data-testid="what-if-simulator"
        className="rounded-lg border border-zinc-200 bg-white p-5 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-zinc-900">
              What-If Capacity Simulator
            </h3>
            <p className="mt-0.5 text-xs text-zinc-500">
              Read-only stress test against demand surges and crew outages.
            </p>
          </div>
          <button
            type="button"
            disabled={simulating}
            onClick={handleRunSimulation}
            data-testid="run-whatif-btn"
            className="min-h-[36px] rounded-md border border-zinc-900 bg-white px-3.5 text-xs font-medium text-zinc-900 hover:bg-zinc-900 hover:text-white disabled:opacity-60"
          >
            {simulating ? 'Simulating...' : 'Run Scenario'}
          </button>
        </div>

        <div className="grid grid-cols-1 gap-5 border-t border-zinc-100 pt-4 md:grid-cols-3">
          <div>
            <label
              htmlFor="whatif-demand"
              className="flex items-center justify-between text-xs text-zinc-600"
            >
              <span>Demand Multiplier</span>
              <span className="font-mono font-medium text-zinc-900 tabular-nums">
                {demandMultiplier.toFixed(1)}×
              </span>
            </label>
            <input
              id="whatif-demand"
              type="range"
              min={1}
              max={2.5}
              step={0.1}
              value={demandMultiplier}
              onChange={(e) => setDemandMultiplier(Number(e.target.value))}
              className="mt-2.5 w-full accent-zinc-900"
            />
          </div>

          <div>
            <label
              htmlFor="whatif-extra-vans"
              className="block text-xs text-zinc-600"
            >
              Extra Rapid Vans
            </label>
            <select
              id="whatif-extra-vans"
              value={extraRapidVans}
              onChange={(e) => setExtraRapidVans(Number(e.target.value))}
              className="mt-1.5 w-full min-h-[36px] rounded-md border border-zinc-300 bg-white px-2.5 text-xs text-zinc-900"
            >
              <option value={0}>0 (Current Fleet)</option>
              <option value={1}>+1 Rapid Van</option>
              <option value={2}>+2 Rapid Vans</option>
              <option value={3}>+3 Rapid Vans</option>
            </select>
          </div>

          <div>
            <p className="text-xs text-zinc-600">Crews Offline</p>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {vehicles.map((v) => {
                const disabled = disabledVehicleIds.includes(v.id);
                return (
                  <button
                    key={v.id}
                    type="button"
                    aria-pressed={disabled}
                    onClick={() => toggleVehicleOutage(v.id)}
                    className={`rounded-md border px-2 py-1 font-mono text-[10px] font-medium ${
                      disabled
                        ? 'border-red-300 bg-red-50 text-red-700 line-through'
                        : 'border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50'
                    }`}
                  >
                    {v.code}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {simError && (
          <p role="alert" className="text-xs font-medium text-red-700">
            {simError}
          </p>
        )}

        {simResult && (
          <div className="space-y-4 border-t border-zinc-200 pt-4">
            <div className="grid grid-cols-2 divide-y divide-zinc-200 overflow-hidden rounded-lg border border-zinc-200 sm:grid-cols-4 sm:divide-x sm:divide-y-0">
              <div className="px-4 py-3">
                <p className="text-[11px] text-zinc-500">Distance Delta</p>
                <p className="mt-0.5 text-lg font-semibold text-zinc-900 tabular-nums">
                  {simResult.deltas.distanceKm >= 0 ? '+' : ''}
                  {simResult.deltas.distanceKm.toFixed(1)} km
                </p>
              </div>
              <div className="px-4 py-3">
                <p className="text-[11px] text-zinc-500">Duration Delta</p>
                <p className="mt-0.5 text-lg font-semibold text-zinc-900 tabular-nums">
                  {simResult.deltas.durationMin >= 0 ? '+' : ''}
                  {simResult.deltas.durationMin.toFixed(1)} min
                </p>
              </div>
              <div className="px-4 py-3">
                <p className="text-[11px] text-zinc-500">Urgency Delta</p>
                <p className="mt-0.5 text-lg font-semibold text-zinc-900 tabular-nums">
                  {simResult.deltas.urgencyWeightedDelay >= 0 ? '+' : ''}
                  {(simResult.deltas.urgencyWeightedDelay / 1000).toFixed(2)}k
                </p>
              </div>
              <div className="px-4 py-3">
                <p className="text-[11px] text-zinc-500">Unassigned Hotspots</p>
                <p
                  className={`mt-0.5 text-lg font-semibold tabular-nums ${
                    simResult.simulated.unassignedClusters === 0
                      ? 'text-emerald-700'
                      : 'text-red-700'
                  }`}
                >
                  {simResult.simulated.unassignedClusters}
                </p>
              </div>
            </div>

            <div className="h-52 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={simChartData}
                  margin={{ top: 8, right: 16, left: -12, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#e4e4e7" vertical={false} />
                  <XAxis
                    dataKey="metric"
                    tick={{ fontSize: 11, fill: '#52525b' }}
                    axisLine={{ stroke: '#d4d4d8' }}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fontSize: 11, fill: '#71717a' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#ffffff',
                      borderColor: '#e4e4e7',
                      borderRadius: '6px',
                      fontSize: '12px',
                      color: '#18181b',
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '11px', color: '#52525b' }} />
                  <Bar dataKey="Baseline" fill="#71717a" radius={[3, 3, 0, 0]} maxBarSize={42} />
                  <Bar dataKey="Scenario" fill="#0f766e" radius={[3, 3, 0, 0]} maxBarSize={42} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
