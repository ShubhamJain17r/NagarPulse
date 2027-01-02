'use client';

import { useState } from 'react';
import {
  AlertCircle,
  ChevronDown,
  ChevronUp,
  Download,
  FlaskConical,
  Lock,
  Play,
  RotateCcw,
  Route,
  TrendingDown,
} from 'lucide-react';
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
import { ChartContainer, MetricCard, StatusBadge } from '@/components/ui';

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
    <div className="space-y-6" data-testid="optimization-tab">
      {/* Control Header */}
      <section className="rounded-xl border border-slate-200/90 bg-white p-5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900">
              <Route className="h-5 w-5 text-teal-700" aria-hidden="true" />
              CVRP Route Optimization (FIFO vs. Clarke-Wright + 2-Opt)
            </h2>
            <p className="mt-1 text-xs text-slate-600">
              Compares naive first-in-first-out queuing against capacity-aware,
              urgency-weighted Clarke-Wright Savings + 2-Opt dispatch on the identical cluster set.
            </p>
          </div>

          <button
            type="button"
            disabled={optimizing}
            onClick={handleOptimize}
            data-testid="optimize-dispatch-btn"
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-slate-900 px-5 py-2.5 text-xs font-bold text-amber-300 hover:bg-slate-800 disabled:opacity-60"
          >
            <Play className="h-4 w-4" aria-hidden="true" />
            {optimizing ? 'Optimizing...' : `Optimize Dispatch (${cityCode})`}
          </button>
        </div>

        {/* Admin-Only Controls Bar (compact & clear RBAC status) */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5">
          <div className="flex items-center gap-2 text-xs text-slate-600">
            <Lock className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
            <span>
              <strong>Admin Controls:</strong>{' '}
              {isAdmin
                ? 'Authorized as admin'
                : 'Restricted to admin role (403 enforced server-side)'}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={!isAdmin || resetting}
              onClick={handleReset}
              data-testid="admin-reset-dispatch-btn"
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              {resetting ? 'Resetting...' : 'Reset Demo Dispatch'}
            </button>
            <button
              type="button"
              disabled={!isAdmin || exporting}
              onClick={handleExportAudit}
              data-testid="admin-export-audit-btn"
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              {exporting ? 'Exporting...' : 'Export Audit Log'}
            </button>
          </div>
        </div>

        {actionMessage && (
          <p
            role="status"
            className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-900"
          >
            {actionMessage}
          </p>
        )}
        {actionError && (
          <p
            role="alert"
            className="mt-3 flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2 text-xs font-semibold text-red-900"
          >
            <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            {actionError}
          </p>
        )}
      </section>

      {/* Side-by-Side FIFO vs Optimized + Chart */}
      {dispatch ? (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <span data-testid="routing-source-badge">
              <StatusBadge
                label={`Routing: ${formatRoutingLabel(dispatch.routingSource)}`}
                tone={dispatch.routingSource === 'osrm' ? 'emerald' : 'amber'}
                dot
              />
            </span>
            {dispatch.routingSource !== 'osrm' && (
              <span className="text-xs text-slate-500">
                Using UP road-circuity distance factor (1.32× haversine at 28 km/h).
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {/* FIFO Baseline */}
            <section className="rounded-xl border border-slate-200 border-t-[3px] border-t-orange-500 bg-white p-5 shadow-xs">
              <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                FIFO Baseline
              </p>
              <dl className="mt-3 space-y-2 text-sm tabular-nums">
                <div className="flex justify-between">
                  <dt className="text-slate-600">Distance</dt>
                  <dd className="font-bold text-slate-900">
                    {dispatch.baselineDistanceKm.toFixed(2)} km
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-600">Duration</dt>
                  <dd className="font-bold text-slate-900">
                    {dispatch.baselineDurationMin.toFixed(1)} min
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-600">Urgency Delay Idx</dt>
                  <dd className="font-bold text-slate-900">
                    {(dispatch.baselineUrgencyWeightedDelay / 1000).toFixed(2)}k
                  </dd>
                </div>
              </dl>
            </section>

            {/* Optimized Clarke-Wright + 2-Opt */}
            <section className="rounded-xl border border-cyan-200 border-t-[3px] border-t-cyan-600 bg-cyan-50/40 p-5 shadow-xs">
              <p className="text-[11px] font-bold uppercase tracking-wide text-cyan-900">
                Optimized (Clarke-Wright + 2-Opt)
              </p>
              <dl className="mt-3 space-y-2 text-sm tabular-nums">
                <div className="flex justify-between">
                  <dt className="text-slate-700">Distance</dt>
                  <dd className="font-bold text-slate-950">
                    {dispatch.optimizedDistanceKm.toFixed(2)} km
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-700">Duration</dt>
                  <dd className="font-bold text-slate-950">
                    {dispatch.optimizedDurationMin.toFixed(1)} min
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-700">Urgency Delay Idx</dt>
                  <dd className="font-bold text-slate-950">
                    {(dispatch.optimizedUrgencyWeightedDelay / 1000).toFixed(2)}k
                  </dd>
                </div>
              </dl>
            </section>

            {/* Savings Summary */}
            <section className="rounded-xl border border-emerald-200 border-t-[3px] border-t-emerald-600 bg-emerald-50/50 p-5 shadow-xs">
              <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-emerald-900">
                <TrendingDown className="h-4 w-4" aria-hidden="true" />
                Efficiency Gains
              </p>
              <div className="mt-3 space-y-2 tabular-nums">
                <div>
                  <span className="text-xs text-slate-600">Distance Savings</span>
                  <p
                    data-testid="distance-savings-pct"
                    className="text-2xl font-extrabold text-emerald-900"
                  >
                    {dispatch.savingsPct.toFixed(1)}%
                  </p>
                  <p className="text-[11px] text-emerald-800">
                    {(dispatch.baselineDistanceKm - dispatch.optimizedDistanceKm).toFixed(1)} km shorter
                  </p>
                </div>
                <div className="border-t border-emerald-200/70 pt-2">
                  <span className="text-xs text-slate-600">Urgency Delay Reduction</span>
                  <p className="text-lg font-bold text-emerald-800">
                    {dispatch.urgencyReductionPct.toFixed(1)}%
                  </p>
                </div>
              </div>
            </section>
          </div>

          {/* Recharts FIFO vs Optimized Chart */}
          <ChartContainer
            title="FIFO Baseline vs. Optimized Dispatch"
            subtitle="Side-by-side reduction in total travel km, route duration, and urgency-weighted delay (×1,000)"
            badge={dispatch.routingSource === 'osrm' ? 'OSRM' : 'Circuity Est.'}
            heightClass="h-64"
          >
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={comparisonChartData}
                margin={{ top: 8, right: 16, left: -12, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis
                  dataKey="metric"
                  tick={{ fontSize: 12, fill: '#334155' }}
                  axisLine={{ stroke: '#cbd5e1' }}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fontSize: 11, fill: '#475569' }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0b1628',
                    borderColor: '#1e293b',
                    borderRadius: '8px',
                    fontSize: '12px',
                    color: '#f8fafc',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Bar dataKey="FIFO" fill="#f97316" radius={[4, 4, 0, 0]} maxBarSize={44} />
                <Bar dataKey="Optimized" fill="#0d9488" radius={[4, 4, 0, 0]} maxBarSize={44} />
              </BarChart>
            </ResponsiveContainer>
          </ChartContainer>

          {/* Expandable Solver Telemetry */}
          <section className="rounded-xl border border-slate-200 bg-white shadow-xs">
            <button
              type="button"
              aria-expanded={telemetryExpanded}
              onClick={() => setTelemetryExpanded((prev) => !prev)}
              data-testid="solver-telemetry-toggle"
              className="flex w-full min-h-[44px] items-center justify-between px-5 py-3 text-left text-sm font-bold text-slate-900 hover:bg-slate-50"
            >
              <span>Solver Telemetry ({dispatch.telemetry.algorithm})</span>
              {telemetryExpanded ? (
                <ChevronUp className="h-4 w-4" aria-hidden="true" />
              ) : (
                <ChevronDown className="h-4 w-4" aria-hidden="true" />
              )}
            </button>

            {telemetryExpanded && (
              <div
                data-testid="solver-telemetry-panel"
                className="border-t border-slate-200 p-5"
              >
                <dl className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
                  <div className="rounded-lg bg-slate-50 p-3">
                    <dt className="text-slate-500">Iterations</dt>
                    <dd className="mt-0.5 font-mono font-bold text-slate-900">
                      {dispatch.telemetry.iterations}
                    </dd>
                  </div>
                  <div className="rounded-lg bg-slate-50 p-3">
                    <dt className="text-slate-500">Savings Pairs</dt>
                    <dd className="mt-0.5 font-mono font-bold text-slate-900">
                      {dispatch.telemetry.savingsPairsEvaluated}
                    </dd>
                  </div>
                  <div className="rounded-lg bg-slate-50 p-3">
                    <dt className="text-slate-500">2-Opt Swaps</dt>
                    <dd className="mt-0.5 font-mono font-bold text-slate-900">
                      {dispatch.telemetry.twoOptSwaps}
                    </dd>
                  </div>
                  <div className="rounded-lg bg-slate-50 p-3">
                    <dt className="text-slate-500">Relocate Moves</dt>
                    <dd className="mt-0.5 font-mono font-bold text-slate-900">
                      {dispatch.telemetry.relocateMoves}
                    </dd>
                  </div>
                  <div className="rounded-lg bg-slate-50 p-3">
                    <dt className="text-slate-500">Compute Time</dt>
                    <dd className="mt-0.5 font-mono font-bold text-slate-900">
                      {dispatch.telemetry.computeTimeMs.toFixed(2)} ms
                    </dd>
                  </div>
                  <div className="rounded-lg bg-slate-50 p-3">
                    <dt className="text-slate-500">Feasibility Violations</dt>
                    <dd className="mt-0.5 font-mono font-bold text-slate-900">
                      {dispatch.telemetry.feasibilityViolations}
                    </dd>
                  </div>
                  <div className="rounded-lg bg-slate-50 p-3">
                    <dt className="text-slate-500">FIFO Dominance Floor</dt>
                    <dd className="mt-0.5 font-mono font-bold text-slate-900">
                      {dispatch.telemetry.fifoFloorApplied ? 'Applied' : 'Not needed'}
                    </dd>
                  </div>
                  <div className="rounded-lg bg-slate-50 p-3">
                    <dt className="text-slate-500">Composite Cost (Opt/FIFO)</dt>
                    <dd className="mt-0.5 font-mono font-bold text-slate-900">
                      {dispatch.optimizedCompositeCost.toFixed(2)} /{' '}
                      {dispatch.baselineCompositeCost.toFixed(2)}
                    </dd>
                  </div>
                </dl>
              </div>
            )}
          </section>

          {/* Planned Vehicle Routes Load Summary */}
          <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
            <h3 className="mb-3 text-sm font-bold text-slate-900">
              Planned Vehicle Routes ({dispatch.routes.length})
            </h3>
            <div className="space-y-2.5">
              {dispatch.routes.map((route) => {
                const loadPct = Math.min(
                  100,
                  Math.round((route.loadUnits / Math.max(1, route.capacityUnits)) * 100)
                );
                return (
                  <div
                    key={route.vehicleId}
                    className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-bold text-slate-900">
                        {route.vehicleCode} — {route.vehicleName}
                      </span>
                      <span className="font-mono text-slate-700 tabular-nums">
                        {route.stops.length} {route.stops.length === 1 ? 'stop' : 'stops'} ·{' '}
                        {route.totalDistanceKm.toFixed(2)} km · {route.totalDurationMin.toFixed(1)}{' '}
                        min · Load {route.loadUnits}/{route.capacityUnits} ({loadPct}%)
                      </span>
                    </div>
                    <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                      <div
                        className={`h-full rounded-full ${
                          loadPct >= 85 ? 'bg-amber-500' : 'bg-teal-600'
                        }`}
                        style={{ width: `${loadPct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </>
      ) : (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          No dispatch run yet for {cityCode}. Click &ldquo;Optimize Dispatch&rdquo; to compute routes.
        </div>
      )}

      {/* What-If Crew Capacity & Monsoon Surge Simulator (inspired by GHOSTQUEUE) */}
      <section
        data-testid="what-if-simulator"
        className="rounded-xl border border-slate-200/90 bg-white p-5 shadow-xs space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="flex items-center gap-2 text-base font-bold text-slate-900">
              <FlaskConical className="h-4 w-4 text-teal-700" aria-hidden="true" />
              What-If Crew Capacity &amp; Monsoon Surge Simulator
              <StatusBadge label="Simulated" tone="slate" />
            </h3>
            <p className="mt-0.5 text-xs text-slate-600">
              Stress-test municipal dispatch read-only against monsoon complaint surges, truck
              outages, or temporary rapid-response vans without modifying live records.
            </p>
          </div>
          <button
            type="button"
            disabled={simulating}
            onClick={handleRunSimulation}
            data-testid="run-whatif-btn"
            className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-teal-700 px-4 py-2 text-xs font-bold text-white hover:bg-teal-800 disabled:opacity-60"
          >
            <Play className="h-3.5 w-3.5" aria-hidden="true" />
            {simulating ? 'Simulating...' : 'Run What-If Scenario'}
          </button>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5">
            <label
              htmlFor="whatif-demand"
              className="flex items-center justify-between text-xs font-semibold text-slate-700"
            >
              <span>Monsoon Demand Multiplier</span>
              <span className="font-mono text-teal-800">{demandMultiplier.toFixed(1)}×</span>
            </label>
            <input
              id="whatif-demand"
              type="range"
              min={1}
              max={2.5}
              step={0.1}
              value={demandMultiplier}
              onChange={(e) => setDemandMultiplier(Number(e.target.value))}
              className="mt-2.5 w-full accent-teal-700"
            />
            <div className="mt-1 flex justify-between text-[10px] text-slate-500">
              <span>1.0× Normal</span>
              <span>2.5× Peak Surge</span>
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5">
            <label
              htmlFor="whatif-extra-vans"
              className="flex items-center justify-between text-xs font-semibold text-slate-700"
            >
              <span>Extra Rapid-Response Vans</span>
              <span className="font-mono text-teal-800">+{extraRapidVans}</span>
            </label>
            <select
              id="whatif-extra-vans"
              value={extraRapidVans}
              onChange={(e) => setExtraRapidVans(Number(e.target.value))}
              className="mt-2 w-full min-h-[38px] rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-semibold text-slate-900"
            >
              <option value={0}>0 (Current Fleet)</option>
              <option value={1}>+1 Rapid Response Van</option>
              <option value={2}>+2 Rapid Response Vans</option>
              <option value={3}>+3 Rapid Response Vans</option>
            </select>
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5">
            <p className="text-xs font-semibold text-slate-700">Simulate Crew Maintenance</p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {vehicles.map((v) => {
                const disabled = disabledVehicleIds.includes(v.id);
                return (
                  <button
                    key={v.id}
                    type="button"
                    aria-pressed={disabled}
                    onClick={() => toggleVehicleOutage(v.id)}
                    className={`rounded-md border px-2 py-1 font-mono text-[10px] font-bold transition ${
                      disabled
                        ? 'border-red-400 bg-red-100 text-red-900 line-through'
                        : 'border-slate-300 bg-white text-slate-700 hover:border-amber-400'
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
          <p role="alert" className="text-xs font-semibold text-red-700">
            {simError}
          </p>
        )}

        {simResult && (
          <div className="space-y-4 border-t border-slate-200 pt-4">
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <MetricCard
                label="Distance Delta"
                value={`${simResult.deltas.distanceKm >= 0 ? '+' : ''}${simResult.deltas.distanceKm.toFixed(1)}`}
                unit="km"
                accent={simResult.deltas.distanceKm <= 0 ? 'emerald' : 'amber'}
                subtext={`${simResult.baseline.distanceKm.toFixed(1)} → ${simResult.simulated.distanceKm.toFixed(1)} km`}
              />
              <MetricCard
                label="Duration Delta"
                value={`${simResult.deltas.durationMin >= 0 ? '+' : ''}${simResult.deltas.durationMin.toFixed(1)}`}
                unit="min"
                accent={simResult.deltas.durationMin <= 0 ? 'emerald' : 'amber'}
                subtext={`${simResult.baseline.durationMin.toFixed(0)} → ${simResult.simulated.durationMin.toFixed(0)} min`}
              />
              <MetricCard
                label="Urgency Idx Delta"
                value={`${simResult.deltas.urgencyWeightedDelay >= 0 ? '+' : ''}${(simResult.deltas.urgencyWeightedDelay / 1000).toFixed(2)}k`}
                accent={simResult.deltas.urgencyWeightedDelay <= 0 ? 'emerald' : 'red'}
                subtext="Weighted response delay"
              />
              <MetricCard
                label="Unassigned Hotspots"
                value={simResult.simulated.unassignedClusters}
                accent={simResult.simulated.unassignedClusters === 0 ? 'emerald' : 'red'}
                subtext={`${simResult.simulated.servedClusters} served · ${simResult.simulated.activeVehicles} crews active`}
              />
            </div>

            <ChartContainer
              title="Baseline vs. Simulated Scenario"
              subtitle={`Demand ${simResult.scenario.demandMultiplier.toFixed(1)}× · ${simResult.scenario.disabledVehicleIds.length} offline · +${simResult.scenario.extraRapidVans} rapid vans`}
              badge="Simulated"
              heightClass="h-56"
            >
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={simChartData}
                  margin={{ top: 8, right: 16, left: -12, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis
                    dataKey="metric"
                    tick={{ fontSize: 12, fill: '#334155' }}
                    axisLine={{ stroke: '#cbd5e1' }}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fontSize: 11, fill: '#475569' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0b1628',
                      borderColor: '#1e293b',
                      borderRadius: '8px',
                      fontSize: '12px',
                      color: '#f8fafc',
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  <Bar dataKey="Baseline" fill="#64748b" radius={[4, 4, 0, 0]} maxBarSize={44} />
                  <Bar dataKey="Scenario" fill="#0d9488" radius={[4, 4, 0, 0]} maxBarSize={44} />
                </BarChart>
              </ResponsiveContainer>
            </ChartContainer>
          </div>
        )}
      </section>
    </div>
  );
}
