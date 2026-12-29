'use client';

import { Activity, AlertTriangle, CheckCircle2, Layers, ShieldAlert, Truck } from 'lucide-react';
import type {
  AuditLogDto,
  ClusterDto,
  MunicipalStateDto,
} from '@/db/repository';

interface OverviewTabProps {
  stats: MunicipalStateDto['stats'];
  clusters: ClusterDto[];
  auditLogs: AuditLogDto[];
}

export function OverviewTab({ stats, clusters, auditLogs }: OverviewTabProps) {
  const activeClusters = clusters.filter((c) => c.status !== 'resolved');

  return (
    <div className="space-y-6" data-testid="overview-tab">
      {/* KPI Cards */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
          <p className="text-xs font-semibold text-slate-500">Total Reports</p>
          <p className="mt-1 text-2xl font-extrabold text-slate-900">
            {stats.totalIncidents}
          </p>
        </div>
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 shadow-2xs">
          <p className="text-xs font-semibold text-amber-800">Open / Triaged</p>
          <p className="mt-1 text-2xl font-extrabold text-amber-950">
            {stats.openIncidents}
          </p>
        </div>
        <div className="rounded-2xl border border-sky-200 bg-sky-50 p-4 shadow-2xs">
          <p className="text-xs font-semibold text-sky-800">Dispatched</p>
          <p className="mt-1 text-2xl font-extrabold text-sky-950">
            {stats.dispatchedIncidents}
          </p>
        </div>
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 shadow-2xs">
          <p className="text-xs font-semibold text-emerald-800">Resolved</p>
          <p className="mt-1 text-2xl font-extrabold text-emerald-950">
            {stats.resolvedIncidents}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
          <p className="flex items-center gap-1 text-xs font-semibold text-slate-500">
            <Layers className="h-3.5 w-3.5" aria-hidden="true" />
            Active Clusters
          </p>
          <p className="mt-1 text-2xl font-extrabold text-slate-900">
            {stats.activeClusters}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
          <p className="flex items-center gap-1 text-xs font-semibold text-slate-500">
            <Truck className="h-3.5 w-3.5" aria-hidden="true" />
            Fleet Ready
          </p>
          <p className="mt-1 text-2xl font-extrabold text-slate-900">
            {stats.availableVehicles}
          </p>
        </div>
      </div>

      {/* Priority Clusters + Recent Activity */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Explainable H3 Priority Clusters */}
        <section
          aria-labelledby="priority-clusters-heading"
          className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs lg:col-span-2"
        >
          <div className="mb-4 flex items-center justify-between gap-2">
            <h2
              id="priority-clusters-heading"
              className="flex items-center gap-2 text-base font-bold text-slate-900"
            >
              <ShieldAlert className="h-4 w-4 text-amber-600" aria-hidden="true" />
              Explainable Priority Clusters (H3 Res-8)
            </h2>
            <span className="text-xs font-semibold text-slate-500">
              {activeClusters.length} active
            </span>
          </div>

          {activeClusters.length === 0 ? (
            <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
              <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              All active clusters in this view are resolved.
            </div>
          ) : (
            <div className="space-y-3">
              {activeClusters.slice(0, 8).map((cluster) => (
                <article
                  key={cluster.id}
                  className="rounded-xl border border-slate-200 bg-slate-50/70 p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-md bg-slate-900 px-2 py-0.5 font-mono text-xs font-bold text-amber-300">
                        {cluster.priorityScore.toFixed(0)}/100
                      </span>
                      <span className="text-sm font-bold capitalize text-slate-900">
                        {cluster.category.replace('_', ' ')}
                      </span>
                      <span className="rounded-full bg-white px-2 py-0.5 text-xs font-semibold text-slate-700 border border-slate-200">
                        {cluster.cityCode} · {cluster.corroborationCount} reports
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                          cluster.status === 'dispatched'
                            ? 'bg-sky-100 text-sky-900'
                            : 'bg-amber-100 text-amber-900'
                        }`}
                      >
                        {cluster.status}
                      </span>
                    </div>
                    <span className="font-mono text-[11px] text-slate-500">
                      H3 {cluster.h3Index}
                    </span>
                  </div>

                  {/* Factor breakdown bar */}
                  <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {cluster.priorityBreakdown.factors.map((factor) => (
                      <div
                        key={factor.key}
                        className="rounded-lg border border-slate-200 bg-white p-2"
                        title={factor.explanation}
                      >
                        <div className="flex items-center justify-between text-[11px] text-slate-600">
                          <span className="truncate">{factor.label}</span>
                          <span className="font-bold text-slate-900">
                            {factor.points}/{factor.maxPoints}
                          </span>
                        </div>
                        <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                          <div
                            className="h-full rounded-full bg-amber-500"
                            style={{
                              width: `${Math.min(100, (factor.points / Math.max(1, factor.maxPoints)) * 100)}%`,
                            }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>

                  {cluster.priorityBreakdown.nearestSensitiveZone && (
                    <p className="mt-2 flex items-center gap-1.5 text-xs text-slate-600">
                      <AlertTriangle className="h-3.5 w-3.5 text-amber-600 shrink-0" aria-hidden="true" />
                      Near {cluster.priorityBreakdown.nearestSensitiveZone.name} (
                      {Math.round(
                        cluster.priorityBreakdown.nearestSensitiveZone.distanceMeters
                      )}
                      m)
                    </p>
                  )}
                </article>
              ))}
            </div>
          )}
        </section>

        {/* Recent Activity */}
        <section
          aria-labelledby="recent-activity-heading"
          className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs"
        >
          <h2
            id="recent-activity-heading"
            className="mb-4 flex items-center gap-2 text-base font-bold text-slate-900"
          >
            <Activity className="h-4 w-4 text-sky-600" aria-hidden="true" />
            Recent Activity
          </h2>
          <ol className="space-y-3">
            {auditLogs.slice(0, 10).map((log) => (
              <li
                key={log.id}
                className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-slate-900">{log.action}</span>
                  <span className="rounded bg-slate-200 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700">
                    {log.actorRole}
                  </span>
                </div>
                <p className="mt-1 font-mono text-[11px] text-slate-600">
                  {log.entityType}:{log.entityId}
                </p>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  {new Date(log.createdAt).toLocaleString()}
                </p>
              </li>
            ))}
          </ol>
        </section>
      </div>
    </div>
  );
}
