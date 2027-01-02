'use client';

import { useMemo, useState } from 'react';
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
import { ChartContainer, StatusBadge } from '@/components/ui';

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
        title: `Dispatch optimized${city ? ` (${city})` : ''}`,
        detail: pct,
      };
    }
    case 'dispatch_reset':
      return {
        title: `Dispatch reset${city ? ` (${city})` : ''}`,
        detail: 'Returned active crews to open queue',
      };
    case 'incident_created':
      return {
        title: 'Report filed',
        detail: [
          ref,
          city,
          typeof log.payload?.category === 'string'
            ? formatCategoryLabel(log.payload.category)
            : '',
        ]
          .filter(Boolean)
          .join(' · '),
      };
    case 'triage_overridden':
      return {
        title: 'Triage updated',
        detail: ref || 'Operator override',
      };
    case 'incident_resolved':
      return {
        title: 'Report resolved',
        detail: ref || 'Marked resolved',
      };
    case 'operator_login':
      return {
        title: 'Operator sign in',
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
  pothole: '#b45309',
  garbage: '#64748b',
  drainage: '#0369a1',
  streetlight: '#6d28d9',
  water_supply: '#0f766e',
  hazard: '#b91c1c',
};

const FACTOR_SHORT: Record<string, string> = {
  urgency: 'Urg',
  corroboration: 'Rep',
  sensitive_zone: 'Zone',
  sensitiveZone: 'Zone',
  aging: 'Age',
  age: 'Age',
};

function shortFactorLabel(key: string, fallbackLabel: string): string {
  return FACTOR_SHORT[key] ?? fallbackLabel.split(' ')[0];
}

export function OverviewTab({
  stats,
  clusters,
  incidents = [],
  auditLogs,
}: OverviewTabProps) {
  const [showAllClusters, setShowAllClusters] = useState(false);
  const [expandedClusterIds, setExpandedClusterIds] = useState<string[]>([]);

  const activeClusters = useMemo(
    () => clusters.filter((c) => c.status !== 'resolved'),
    [clusters]
  );

  const visibleClusters = showAllClusters
    ? activeClusters
    : activeClusters.slice(0, 10);

  const toggleClusterDetails = (id: string) => {
    setExpandedClusterIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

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

  const kpis = [
    { label: 'Total Reports', value: stats.totalIncidents },
    { label: 'Open', value: stats.openIncidents },
    { label: 'Dispatched', value: stats.dispatchedIncidents },
    { label: 'Resolved', value: stats.resolvedIncidents },
    { label: 'Active Clusters', value: stats.activeClusters },
    { label: 'Fleet Ready', value: stats.availableVehicles },
  ];

  return (
    <div className="space-y-5" data-testid="overview-tab">
      {/* Unified KPI Strip */}
      <div className="grid grid-cols-2 divide-y divide-zinc-200 overflow-hidden rounded-lg border border-zinc-200 bg-white sm:grid-cols-3 sm:divide-x lg:grid-cols-6 lg:divide-y-0">
        {kpis.map((item) => (
          <div key={item.label} className="px-4 py-3.5">
            <p className="text-[11px] font-medium text-zinc-500">{item.label}</p>
            <p className="mt-1 text-2xl font-semibold tracking-tight text-zinc-900 tabular-nums leading-none">
              {item.value}
            </p>
          </div>
        ))}
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <ChartContainer
          title="Priority by Category"
          heightClass="h-52"
          empty={categoryChartData.length === 0}
        >
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={categoryChartData}
              margin={{ top: 8, right: 12, left: -18, bottom: 0 }}
            >
              <CartesianGrid strokeDasharray="3 3" stroke="#e4e4e7" vertical={false} />
              <XAxis
                dataKey="category"
                tick={{ fontSize: 11, fill: '#52525b' }}
                axisLine={{ stroke: '#d4d4d8' }}
                tickLine={false}
              />
              <YAxis
                domain={[0, 100]}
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
                  boxShadow: '0 1px 2px 0 rgb(0 0 0 / 0.05)',
                }}
                formatter={(val) => [`${val}/100`, 'Avg Priority']}
              />
              <Bar dataKey="avgPriority" name="Avg Priority" radius={[3, 3, 0, 0]} maxBarSize={36}>
                {categoryChartData.map((row) => (
                  <Cell
                    key={row.key}
                    fill={CATEGORY_COLORS[row.key] ?? '#0f766e'}
                  />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </ChartContainer>

        <ChartContainer
          title="Urban vs. Rural Pipeline"
          heightClass="h-52"
          empty={incidents.length === 0}
        >
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={areaPipelineData}
              margin={{ top: 8, right: 12, left: -18, bottom: 0 }}
            >
              <CartesianGrid strokeDasharray="3 3" stroke="#e4e4e7" vertical={false} />
              <XAxis
                dataKey="area"
                tick={{ fontSize: 11, fill: '#52525b' }}
                axisLine={{ stroke: '#d4d4d8' }}
                tickLine={false}
              />
              <YAxis
                allowDecimals={false}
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
                  boxShadow: '0 1px 2px 0 rgb(0 0 0 / 0.05)',
                }}
              />
              <Legend wrapperStyle={{ fontSize: '11px', color: '#52525b' }} />
              <Bar dataKey="Open" stackId="a" fill="#d97706" maxBarSize={52} />
              <Bar dataKey="Dispatched" stackId="a" fill="#0284c7" maxBarSize={52} />
              <Bar dataKey="Resolved" stackId="a" fill="#0f766e" radius={[3, 3, 0, 0]} maxBarSize={52} />
            </BarChart>
          </ResponsiveContainer>
        </ChartContainer>
      </div>

      {/* Priority Clusters + Recent Activity */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <section
          aria-labelledby="priority-clusters-heading"
          className="overflow-hidden rounded-lg border border-zinc-200 bg-white lg:col-span-2"
        >
          <div className="flex items-center justify-between gap-2 border-b border-zinc-100 px-4 py-3">
            <h2
              id="priority-clusters-heading"
              className="text-sm font-semibold text-zinc-900"
            >
              Priority Clusters
            </h2>
            <span className="text-xs text-zinc-500 tabular-nums">
              {activeClusters.length} active
            </span>
          </div>

          {activeClusters.length === 0 ? (
            <div className="px-4 py-8 text-center text-sm text-zinc-500">
              All clusters resolved.
            </div>
          ) : (
            <>
              <ul className="divide-y divide-zinc-100">
                {visibleClusters.map((cluster) => {
                  const countLabel =
                    cluster.corroborationCount === 1
                      ? '1 report'
                      : `${cluster.corroborationCount} reports`;
                  const zone = cluster.priorityBreakdown.nearestSensitiveZone;
                  const expanded = expandedClusterIds.includes(cluster.id);
                  const inlineBreakdown = cluster.priorityBreakdown.factors
                    .map((f) => `${shortFactorLabel(f.key, f.label)} ${f.points}`)
                    .join(' · ');

                  return (
                    <li key={cluster.id} className="px-4 py-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2.5 min-w-0">
                          <span className="inline-flex h-6 w-8 shrink-0 items-center justify-center rounded bg-zinc-100 font-mono text-xs font-semibold text-zinc-900 tabular-nums">
                            {cluster.priorityScore.toFixed(0)}
                          </span>
                          <span className="text-xs font-semibold text-zinc-900">
                            {formatCategoryLabel(cluster.category)}
                          </span>
                          <span className="text-xs text-zinc-500">
                            {cluster.cityCode} · {countLabel}
                          </span>
                          <StatusBadge
                            label={cluster.status}
                            tone={cluster.status === 'dispatched' ? 'sky' : 'amber'}
                            capitalize
                          />
                        </div>

                        <div className="flex items-center gap-3 text-[11px] text-zinc-500">
                          <span className="hidden font-mono tabular-nums sm:inline">
                            {zone ? `${Math.round(zone.distanceMeters)}m` : '—'}
                          </span>
                          <button
                            type="button"
                            aria-expanded={expanded}
                            onClick={() => toggleClusterDetails(cluster.id)}
                            className="font-medium text-zinc-600 hover:text-zinc-900 underline-offset-2 hover:underline"
                          >
                            {expanded ? 'Hide' : 'Details'}
                          </button>
                        </div>
                      </div>

                      <div className="mt-1 flex flex-wrap items-center justify-between gap-2 pl-[42px] text-[11px] text-zinc-500">
                        <span className="font-mono tabular-nums">{inlineBreakdown}</span>
                        {zone && (
                          <span className="truncate max-w-[260px]">
                            {zone.name} ({Math.round(zone.distanceMeters)}m)
                          </span>
                        )}
                      </div>

                      {expanded && (
                        <div className="mt-3 grid grid-cols-2 gap-3 border-t border-zinc-100 pt-3 pl-[42px] sm:grid-cols-4">
                          {cluster.priorityBreakdown.factors.map((factor) => (
                            <div key={factor.key} title={factor.explanation}>
                              <div className="flex items-center justify-between text-[11px] text-zinc-600">
                                <span className="truncate">{factor.label}</span>
                                <span className="font-medium text-zinc-900 tabular-nums">
                                  {factor.points}/{factor.maxPoints}
                                </span>
                              </div>
                              <div className="mt-1 h-1 w-full overflow-hidden rounded-full bg-zinc-100">
                                <div
                                  className={`h-full rounded-full ${
                                    factor.points / Math.max(1, factor.maxPoints) >= 0.75
                                      ? 'bg-amber-600'
                                      : 'bg-teal-700'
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
                      )}
                    </li>
                  );
                })}
              </ul>

              {activeClusters.length > 10 && (
                <div className="border-t border-zinc-100 px-4 py-2.5 text-center">
                  <button
                    type="button"
                    onClick={() => setShowAllClusters((prev) => !prev)}
                    className="text-xs font-medium text-zinc-700 hover:text-zinc-900"
                  >
                    {showAllClusters
                      ? 'Show fewer'
                      : `Show all (${activeClusters.length})`}
                  </button>
                </div>
              )}
            </>
          )}
        </section>

        {/* Recent Activity */}
        <section
          aria-labelledby="recent-activity-heading"
          className="overflow-hidden rounded-lg border border-zinc-200 bg-white"
        >
          <div className="border-b border-zinc-100 px-4 py-3">
            <h2
              id="recent-activity-heading"
              className="text-sm font-semibold text-zinc-900"
            >
              Recent Activity
            </h2>
          </div>
          <ol className="divide-y divide-zinc-100">
            {auditLogs.slice(0, 10).map((log) => {
              const formatted = formatAuditEntry(log);
              return (
                <li key={log.id} className="px-4 py-2.5 text-xs">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="font-medium text-zinc-900">{formatted.title}</span>
                    <span className="text-[11px] text-zinc-400 capitalize shrink-0">
                      {log.actorRole}
                    </span>
                  </div>
                  {formatted.detail && (
                    <p className="mt-0.5 text-[11px] text-zinc-600">{formatted.detail}</p>
                  )}
                  <p className="mt-0.5 text-[10px] text-zinc-400 tabular-nums">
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
