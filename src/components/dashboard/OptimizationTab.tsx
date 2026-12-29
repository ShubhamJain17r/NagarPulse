'use client';

import { useState } from 'react';
import {
  AlertCircle,
  ChevronDown,
  ChevronUp,
  Download,
  Lock,
  Play,
  RotateCcw,
  Route,
  TrendingDown,
} from 'lucide-react';
import type { DispatchRunDto } from '@/db/repository';
import type { CityCode } from '@/engine/types';
import type { OperatorRole } from '@/lib/auth';

interface OptimizationTabProps {
  cityCode: CityCode | 'ALL';
  operatorRole: OperatorRole;
  dispatch: DispatchRunDto | null;
  onRefreshState: () => Promise<void>;
}

export function OptimizationTab({
  cityCode,
  operatorRole,
  dispatch,
  onRefreshState,
}: OptimizationTabProps) {
  const [optimizing, setOptimizing] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [telemetryExpanded, setTelemetryExpanded] = useState(false);
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const isAdmin = operatorRole === 'admin';

  const handleOptimize = async () => {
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

  return (
    <div className="space-y-6" data-testid="optimization-tab">
      {/* Control Header */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900">
              <Route className="h-5 w-5 text-amber-600" aria-hidden="true" />
              CVRP Route Optimization (FIFO vs. Clarke-Wright + 2-Opt)
            </h2>
            <p className="mt-1 text-xs text-slate-600">
              Compares naive first-in-first-out queuing against capacity-aware,
              urgency-weighted Clarke-Wright Savings + 2-Opt dispatch.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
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
        </div>

        {/* Admin-Only Controls */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3">
          <div className="flex items-center gap-2 text-xs text-slate-700">
            <Lock className="h-4 w-4 text-slate-600" aria-hidden="true" />
            <span>
              <strong>Admin Controls:</strong>{' '}
              {isAdmin
                ? 'Authorized as admin'
                : 'Disabled for dispatcher role (server enforces 403 Forbidden)'}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={!isAdmin || resetting}
              onClick={handleReset}
              data-testid="admin-reset-dispatch-btn"
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              {resetting ? 'Resetting...' : 'Reset Demo Dispatch'}
            </button>
            <button
              type="button"
              disabled={!isAdmin || exporting}
              onClick={handleExportAudit}
              data-testid="admin-export-audit-btn"
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              {exporting ? 'Exporting...' : 'Export Audit Log'}
            </button>
          </div>
        </div>

        {actionMessage && (
          <p
            role="status"
            className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-900"
          >
            {actionMessage}
          </p>
        )}
        {actionError && (
          <p
            role="alert"
            className="mt-3 flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2 text-xs font-semibold text-red-900"
          >
            <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            {actionError}
          </p>
        )}
      </section>

      {/* Side-by-Side FIFO vs Optimized */}
      {dispatch ? (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <span
              data-testid="routing-source-badge"
              className={`rounded-full border px-3 py-1 text-xs font-bold ${
                dispatch.routingSource === 'osrm'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                  : 'border-amber-300 bg-amber-50 text-amber-900'
              }`}
            >
              Routing Source:{' '}
              {dispatch.routingSource === 'osrm' ? 'OSRM' : 'Approximate Fallback'}
            </span>
            {dispatch.fallbackReason && (
              <span className="text-xs text-slate-600">{dispatch.fallbackReason}</span>
            )}
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {/* FIFO Baseline */}
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
              <p className="text-xs font-bold uppercase tracking-wide text-slate-500">
                FIFO Baseline
              </p>
              <dl className="mt-3 space-y-2 text-sm">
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
                  <dt className="text-slate-600">Urgency Delay</dt>
                  <dd className="font-bold text-slate-900">
                    {dispatch.baselineUrgencyWeightedDelay.toFixed(1)}
                  </dd>
                </div>
              </dl>
            </section>

            {/* Optimized Clarke-Wright + 2-Opt */}
            <section className="rounded-2xl border border-cyan-300 bg-cyan-50/50 p-5 shadow-2xs">
              <p className="text-xs font-bold uppercase tracking-wide text-cyan-900">
                Optimized (Clarke-Wright + 2-Opt)
              </p>
              <dl className="mt-3 space-y-2 text-sm">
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
                  <dt className="text-slate-700">Urgency Delay</dt>
                  <dd className="font-bold text-slate-950">
                    {dispatch.optimizedUrgencyWeightedDelay.toFixed(1)}
                  </dd>
                </div>
              </dl>
            </section>

            {/* Savings Summary */}
            <section className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-5 shadow-2xs">
              <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-emerald-900">
                <TrendingDown className="h-4 w-4" aria-hidden="true" />
                Efficiency Gains
              </p>
              <div className="mt-3 space-y-2">
                <div>
                  <span className="text-xs text-slate-600">Distance Savings</span>
                  <p
                    data-testid="distance-savings-pct"
                    className="text-2xl font-extrabold text-emerald-900"
                  >
                    {dispatch.savingsPct.toFixed(1)}%
                  </p>
                </div>
                <div>
                  <span className="text-xs text-slate-600">Urgency Delay Reduction</span>
                  <p className="text-lg font-bold text-emerald-800">
                    {dispatch.urgencyReductionPct.toFixed(1)}%
                  </p>
                </div>
              </div>
            </section>
          </div>

          {/* Expandable Solver Telemetry */}
          <section className="rounded-2xl border border-slate-200 bg-white shadow-2xs">
            <button
              type="button"
              aria-expanded={telemetryExpanded}
              onClick={() => setTelemetryExpanded((prev) => !prev)}
              data-testid="solver-telemetry-toggle"
              className="flex w-full min-h-[44px] items-center justify-between px-5 py-3.5 text-left text-sm font-bold text-slate-900 hover:bg-slate-50"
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
                  <div className="rounded-xl bg-slate-50 p-3">
                    <dt className="text-slate-500">Iterations</dt>
                    <dd className="mt-0.5 font-mono font-bold text-slate-900">
                      {dispatch.telemetry.iterations}
                    </dd>
                  </div>
                  <div className="rounded-xl bg-slate-50 p-3">
                    <dt className="text-slate-500">Savings Pairs</dt>
                    <dd className="mt-0.5 font-mono font-bold text-slate-900">
                      {dispatch.telemetry.savingsPairsEvaluated}
                    </dd>
                  </div>
                  <div className="rounded-xl bg-slate-50 p-3">
                    <dt className="text-slate-500">2-Opt Swaps</dt>
                    <dd className="mt-0.5 font-mono font-bold text-slate-900">
                      {dispatch.telemetry.twoOptSwaps}
                    </dd>
                  </div>
                  <div className="rounded-xl bg-slate-50 p-3">
                    <dt className="text-slate-500">Relocate Moves</dt>
                    <dd className="mt-0.5 font-mono font-bold text-slate-900">
                      {dispatch.telemetry.relocateMoves}
                    </dd>
                  </div>
                  <div className="rounded-xl bg-slate-50 p-3">
                    <dt className="text-slate-500">Compute Time</dt>
                    <dd className="mt-0.5 font-mono font-bold text-slate-900">
                      {dispatch.telemetry.computeTimeMs.toFixed(2)} ms
                    </dd>
                  </div>
                  <div className="rounded-xl bg-slate-50 p-3">
                    <dt className="text-slate-500">Feasibility Violations</dt>
                    <dd className="mt-0.5 font-mono font-bold text-slate-900">
                      {dispatch.telemetry.feasibilityViolations}
                    </dd>
                  </div>
                  <div className="rounded-xl bg-slate-50 p-3">
                    <dt className="text-slate-500">FIFO Dominance Floor</dt>
                    <dd className="mt-0.5 font-mono font-bold text-slate-900">
                      {dispatch.telemetry.fifoFloorApplied ? 'Applied' : 'Not needed'}
                    </dd>
                  </div>
                  <div className="rounded-xl bg-slate-50 p-3">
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

          {/* Route Stops Summary */}
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
            <h3 className="mb-3 text-sm font-bold text-slate-900">
              Planned Vehicle Routes ({dispatch.routes.length})
            </h3>
            <div className="space-y-3">
              {dispatch.routes.map((route) => (
                <div
                  key={route.vehicleId}
                  className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-slate-900">
                      {route.vehicleCode} — {route.vehicleName}
                    </span>
                    <span className="font-mono text-slate-700">
                      {route.stops.length} stops · {route.totalDistanceKm.toFixed(2)} km ·{' '}
                      {route.totalDurationMin.toFixed(1)} min · Load {route.loadUnits}/
                      {route.capacityUnits}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </>
      ) : (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          No dispatch run yet for {cityCode}. Click &ldquo;Optimize Dispatch&rdquo; to compute routes.
        </div>
      )}
    </div>
  );
}
