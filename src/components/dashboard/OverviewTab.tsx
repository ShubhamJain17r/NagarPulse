'use client';

import { useMemo } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  ClipboardList,
  Layers,
  Send,
  ShieldAlert,
  Truck,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type {
  AuditLogDto,
  ClusterDto,
  MunicipalIncidentDto,
  MunicipalStateDto,
} from '@/db/repository';
import { ChartContainer, MetricCard, StatusBadge } from '@/components/ui';

interface OverviewTabProps {
  stats: MunicipalStateDto['stats'];
  clusters: ClusterDto[];
  incidents?: MunicipalIncidentDto[];
  auditLogs: AuditLogDto[];
}

function formatCategoryLabel(category: string): string {
  return category
    .split('_')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

function formatAuditEntry(log: AuditLogDto): { title: string; detail: string } {
  const ref = typeof log.payload?.referenceCode === 'string' ? log.payload.referenceCode : '';
  const city = typeof log.payload?.cityCode === 'string' ? log.payload.cityCode : '';
  switch (log.action) {
    case 'dispatch_optimized': {
      const pct =
        typeof log.payload?.savingsPct === 'number'
          ? `${log.payload.savingsPct.toFixed(1)}% km saved`
          : 'Routes updated';
      return {
        title: `Dispatch Optimized${city ? ` (${city})` : ''}`,
        detail: pct,
      };
    }
    case 'dispatch_reset':
      return {
        title: `Demo Dispatch Reset${city ? ` (${city})` : ''}`,
        detail: 'Returned active crews & clusters to open queue',
      };
    case 'incident_created':
      return {
        title: 'New Report Filed',
        detail: [ref, city, typeof log.payload?.category === 'string' ? formatCategoryLabel(log.payload.category) : '']
          .filter(Boolean)
          .join(' · '),
      };
    case 'triage_overridden':
      return {
        title: 'Triage Verified / Overridden',
        detail: ref || 'Operator updated classification',
      };
    case 'incident_resolved':
      return {
        title: 'Incident Resolved',
        detail: ref || 'Marked completed by operator',
      };
    case 'operator_login':
      return {
        title: 'Operator Sign In',
        detail: `${log.actorId} (${log.actorRole})`,
      };
    default:
      return {
        title: formatCategoryLabel(log.action),
        detail: ref || city || log.entityType,
      };
  }
}

const CATEGORY_COLORS: Record<string, string> = {
  pothole: '#d97706',
  garbage: '#64748b',
  drainage: '#0284c7',
  streetlight: '#8b5cf6',
  water_supply: '#0d9488',
  hazard: '#dc2626',
};

export function OverviewTab({
  stats,
  clusters,
  incidents = [],
  auditLogs,
}: OverviewTabProps) {
  const activeClusters = useMemo(
    () => clusters.filter((c) => c.status !== 'resolved'),
    [clusters]
  );

  const categoryChartData = useMemo(() => {
    const grouped = new Map<string, { count: number; prioritySum: number }>();
    for (const c of activeClusters) {
      const prev = grouped.get(c.category) ?? { count: 0, prioritySum: 0 };
      grouped.set(c.category, {
        count: prev.count + 1,
        prioritySum: prev.prioritySum + c.priorityScore,
      });
    }
    return Array.from(grouped.entries()).map(([cat, agg]) => ({
      key: cat,
      category: formatCategoryLabel(cat),
      avgPriority: Math.round(agg.prioritySum / Math.max(1, agg.count)),
      hotspots: agg.count,
    }));
  }, [activeClusters]);

  const areaPipelineData = useMemo(() => {
    const urban = { open: 0, dispatched: 0, resolved: 0 };
    const rural = { open: 0, dispatched: 0, resolved: 0 };
    for (const inc of incidents) {
      const bucket = inc.areaType === 'rural' ? rural : urban;
      if (inc.status === 'resolved') bucket.resolved += 1;
      else if (inc.status === 'dispatched' || inc.status === 'in_progress') bucket.dispatched += 1;
      else bucket.open += 1;
    }
    return [
      { area: 'Urban Wards', Open: urban.open, Dispatched: urban.dispatched, Resolved: urban.resolved },
      { area: 'Rural Panchayats', Open: rural.open, Dispatched: rural.dispatched, Resolved: rural.resolved },
    ];
  }, [incidents]);

  return (
    <div className="space-y-6" data-testid="overview-tab">
      {/* Executive KPI Cards */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
        <MetricCard
          label="Total Reports"
          value={stats.totalIncidents}
          icon={ClipboardList}
          accent="slate"
          subtext="All statuses in view"
        />
        <MetricCard
          label="Open / Triaged"
          value={stats.openIncidents}
          icon={AlertTriangle}
          accent="amber"
          subtext="Awaiting crew dispatch"
        />
        <MetricCard
          label="Dispatched"
          value={stats.dispatchedIncidents}
          icon={Send}
          accent="sky"
          subtext="Assigned to field crews"
        />
        <MetricCard
          label="Resolved"
          value={stats.resolvedIncidents}
          icon={CheckCircle2}
          accent="emerald"
          subtext="Verified complete"
        />
        <MetricCard
          label="Active Clusters"
          value={stats.activeClusters}
          icon={Layers}
          accent="teal"
          subtext="Deduplicated hotspots"
        />
        <MetricCard
          label="Fleet Ready"
          value={stats.availableVehicles}
          icon={Truck}
          accent="teal"
          subtext="Available at depot"
        />
      </div>

      {/* Live Recharts Analytics Row */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <ChartContainer
          title="Active Hotspot Priority by Category"
          subtitle="Average explainable 0–100 priority score across active H3 clusters"
          badge="Live State"
          heightClass="h-60"
          empty={categoryChartData.length === 0}
        >
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={categoryChartData}
              margin={{ top: 8, right: 12, left: -16, bottom: 0 }}
            >
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
              <XAxis
                dataKey="category"
                tick={{ fontSize: 11, fill: '#475569' }}
                axisLine={{ stroke: '#cbd5e1' }}
                tickLine={false}
              />
              <YAxis
                domain={[0, 100]}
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
                formatter={(val) => [`${val}/100`, 'Avg Priority']}
              />
              <Bar dataKey="avgPriority" name="Avg Priority" radius={[4, 4, 0, 0]} maxBarSize={38}>
                {categoryChartData.map((row) => (
                  <Cell
                    key={row.key}
                    fill={CATEGORY_COLORS[row.key] ?? '#0d9488'}
                  />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </ChartContainer>

        <ChartContainer
          title="Urban vs. Rural Resolution Pipeline"
          subtitle="Ticket distribution across UP urban wards and gram panchayats"
          badge="Live State"
          heightClass="h-60"
          empty={incidents.length === 0}
        >
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={areaPipelineData}
              margin={{ top: 8, right: 12, left: -16, bottom: 0 }}
            >
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
              <XAxis
                dataKey="area"
                tick={{ fontSize: 11, fill: '#475569' }}
                axisLine={{ stroke: '#cbd5e1' }}
                tickLine={false}
              />
              <YAxis
                allowDecimals={false}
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
              <Legend wrapperStyle={{ fontSize: '11px' }} />
              <Bar dataKey="Open" stackId="a" fill="#d97706" radius={[0, 0, 0, 0]} maxBarSize={56} />
              <Bar dataKey="Dispatched" stackId="a" fill="#0284c7" maxBarSize={56} />
              <Bar dataKey="Resolved" stackId="a" fill="#0d9488" radius={[4, 4, 0, 0]} maxBarSize={56} />
            </BarChart>
          </ResponsiveContainer>
        </ChartContainer>
      </div>

      {/* Priority Clusters + Recent Activity */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <section
          aria-labelledby="priority-clusters-heading"
          className="rounded-xl border border-slate-200/90 bg-white p-5 shadow-xs lg:col-span-2"
        >
          <div className="mb-4 flex items-center justify-between gap-2">
            <h2
              id="priority-clusters-heading"
              className="flex items-center gap-2 text-base font-bold text-slate-900"
            >
              <ShieldAlert className="h-4 w-4 text-teal-700" aria-hidden="true" />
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
              {activeClusters.slice(0, 8).map((cluster) => {
                const countLabel =
                  cluster.corroborationCount === 1
                    ? '1 report'
                    : `${cluster.corroborationCount} reports`;
                const zoneName = cluster.priorityBreakdown.nearestSensitiveZone?.name;
                return (
                  <article
                    key={cluster.id}
                    className="rounded-xl border border-slate-200 bg-slate-50/70 p-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-md bg-slate-900 px-2 py-0.5 font-mono text-xs font-bold text-amber-300 tabular-nums">
                          {cluster.priorityScore.toFixed(0)}/100
                        </span>
                        <span className="text-sm font-bold text-slate-900">
                          {formatCategoryLabel(cluster.category)}
                        </span>
                        <StatusBadge label={`${cluster.cityCode} · ${countLabel}`} tone="neutral" />
                        <StatusBadge
                          label={cluster.status}
                          tone={cluster.status === 'dispatched' ? 'sky' : 'amber'}
                          capitalize
                          dot
                        />
                      </div>
                      <span
                        title={`H3 Cell ${cluster.h3Index}`}
                        className="rounded bg-white px-2 py-0.5 font-mono text-[10px] text-slate-500 border border-slate-200"
                      >
                        {cluster.h3Index.slice(0, 9)}…
                      </span>
                    </div>

                    <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
                      {cluster.priorityBreakdown.factors.map((factor) => (
                        <div
                          key={factor.key}
                          className="rounded-lg border border-slate-200 bg-white p-2"
                          title={factor.explanation}
                        >
                          <div className="flex items-center justify-between text-[11px] text-slate-600">
                            <span className="truncate">{factor.label}</span>
                            <span className="font-bold text-slate-900 tabular-nums">
                              {factor.points}/{factor.maxPoints}
                            </span>
                          </div>
                          <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                            <div
                              className={`h-full rounded-full ${
                                factor.points / Math.max(1, factor.maxPoints) >= 0.75
                                  ? 'bg-amber-500'
                                  : 'bg-teal-600'
                              }`}
                              style={{
                                width: `${Math.min(
                                  100,
                                  (factor.points / Math.max(1, factor.maxPoints)) * 100
                                )}%`,
                              }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>

                    {zoneName && (
                      <p className="mt-2 flex items-center gap-1.5 text-xs text-slate-600">
                        <AlertTriangle
                          className="h-3.5 w-3.5 text-amber-600 shrink-0"
                          aria-hidden="true"
                        />
                        Nearest sensitive zone: {zoneName} (
                        {Math.round(
                          cluster.priorityBreakdown.nearestSensitiveZone?.distanceMeters ?? 0
                        )}
                        m)
                      </p>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </section>

        {/* Human-Readable Recent Activity */}
        <section
          aria-labelledby="recent-activity-heading"
          className="rounded-xl border border-slate-200/90 bg-white p-5 shadow-xs"
        >
          <h2
            id="recent-activity-heading"
            className="mb-4 flex items-center gap-2 text-base font-bold text-slate-900"
          >
            <Activity className="h-4 w-4 text-teal-700" aria-hidden="true" />
            Recent Activity
          </h2>
          <ol className="space-y-2.5">
            {auditLogs.slice(0, 10).map((log) => {
              const formatted = formatAuditEntry(log);
              return (
                <li
                  key={log.id}
                  className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-slate-900">{formatted.title}</span>
                    <StatusBadge label={log.actorRole} tone="slate" capitalize />
                  </div>
                  {formatted.detail && (
                    <p className="mt-1 text-[11px] text-slate-700">{formatted.detail}</p>
                  )}
                  <p className="mt-0.5 text-[10px] text-slate-400">
                    {new Date(log.createdAt).toLocaleString()}
                  </p>
                </li>
              );
            })}
          </ol>
        </section>
      </div>
    </div>
  );
}
