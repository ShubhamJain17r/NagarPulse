'use client';

import { useMemo, useState } from 'react';
import {
  ArrowUpDown,
  CheckCircle2,
  Eye,
  Lock,
  Search,
  ShieldCheck,
} from 'lucide-react';
import type { MunicipalIncidentDto } from '@/db/repository';
import type { CivicCategory } from '@/engine/types';
import { SlideOverDrawer, StatusBadge, type BadgeTone } from '@/components/ui';
import { ResolveIncidentModal, VerifyOverrideModal } from './IncidentModals';

interface ReportsTabProps {
  incidents: MunicipalIncidentDto[];
  onRefreshState: () => Promise<void>;
}

type SortKey = 'createdAt' | 'urgencyScore' | 'referenceCode';

function sourceBadge(source: MunicipalIncidentDto['classificationSource']): {
  label: string;
  tone: BadgeTone;
} {
  if (source === 'gemini') return { label: 'Gemini AI', tone: 'indigo' };
  if (source === 'human-override') return { label: 'Human Override', tone: 'emerald' };
  return { label: 'Local Fallback', tone: 'slate' };
}

function statusTone(status: MunicipalIncidentDto['status']): BadgeTone {
  if (status === 'resolved') return 'emerald';
  if (status === 'dispatched' || status === 'in_progress') return 'sky';
  return 'amber';
}

function severityTone(severity: MunicipalIncidentDto['severity']): BadgeTone {
  if (severity === 'critical') return 'red';
  if (severity === 'high') return 'amber';
  if (severity === 'medium') return 'sky';
  return 'slate';
}

function formatCategory(category: string): string {
  return category
    .split('_')
    .map((p) => p.charAt(0).toUpperCase() + p.slice(1))
    .join(' ');
}

export function ReportsTab({ incidents, onRefreshState }: ReportsTabProps) {
  const [statusFilter, setStatusFilter] = useState<'all' | 'open' | 'dispatched' | 'resolved'>('all');
  const [categoryFilter, setCategoryFilter] = useState<'all' | CivicCategory>('all');
  const [query, setQuery] = useState('');
  const [sortKey, setSortKey] = useState<SortKey>('urgencyScore');
  const [sortAsc, setSortAsc] = useState(false);

  const [inspected, setInspected] = useState<MunicipalIncidentDto | null>(null);
  const [verifyTarget, setVerifyTarget] = useState<MunicipalIncidentDto | null>(null);
  const [resolveTarget, setResolveTarget] = useState<MunicipalIncidentDto | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = incidents.filter((inc) => {
      if (statusFilter === 'open' && inc.status !== 'reported' && inc.status !== 'triaged') {
        return false;
      }
      if (
        statusFilter === 'dispatched' &&
        inc.status !== 'dispatched' &&
        inc.status !== 'in_progress'
      ) {
        return false;
      }
      if (statusFilter === 'resolved' && inc.status !== 'resolved') {
        return false;
      }
      if (categoryFilter !== 'all' && inc.category !== categoryFilter) {
        return false;
      }
      if (q) {
        const hay = `${inc.referenceCode} ${inc.title} ${inc.addressLabel} ${inc.description}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    list.sort((a, b) => {
      let cmp = 0;
      if (sortKey === 'urgencyScore') cmp = a.urgencyScore - b.urgencyScore;
      else if (sortKey === 'referenceCode') cmp = a.referenceCode.localeCompare(b.referenceCode);
      else cmp = new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
      return sortAsc ? cmp : -cmp;
    });

    return list;
  }, [incidents, statusFilter, categoryFilter, query, sortKey, sortAsc]);

  const toggleSort = (nextKey: SortKey) => {
    if (sortKey === nextKey) setSortAsc((prev) => !prev);
    else {
      setSortKey(nextKey);
      setSortAsc(nextKey === 'referenceCode');
    }
  };

  return (
    <div className="space-y-4" data-testid="reports-tab">
      {/* Compact Filter Bar */}
      <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs sm:grid-cols-12">
        <div className="sm:col-span-5">
          <label htmlFor="reports-search" className="sr-only">
            Search reports
          </label>
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              id="reports-search"
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search reference code, title, ward or village..."
              className="w-full min-h-[40px] rounded-lg border border-slate-300 bg-slate-50 pl-9 pr-3 text-xs focus:bg-white focus:border-teal-600"
            />
          </div>
        </div>

        <div className="sm:col-span-2">
          <label htmlFor="reports-status-filter" className="sr-only">
            Filter by status
          </label>
          <select
            id="reports-status-filter"
            value={statusFilter}
            onChange={(e) =>
              setStatusFilter(e.target.value as 'all' | 'open' | 'dispatched' | 'resolved')
            }
            className="w-full min-h-[40px] rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-800"
          >
            <option value="all">All Statuses</option>
            <option value="open">Open / Triaged</option>
            <option value="dispatched">Dispatched</option>
            <option value="resolved">Resolved</option>
          </select>
        </div>

        <div className="sm:col-span-3">
          <label htmlFor="reports-category-filter" className="sr-only">
            Filter by category
          </label>
          <select
            id="reports-category-filter"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value as 'all' | CivicCategory)}
            className="w-full min-h-[40px] rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-800"
          >
            <option value="all">All Categories</option>
            <option value="pothole">Pothole</option>
            <option value="garbage">Garbage</option>
            <option value="drainage">Drainage</option>
            <option value="streetlight">Streetlight</option>
            <option value="water_supply">Water Supply</option>
            <option value="hazard">Hazard</option>
          </select>
        </div>

        <div className="sm:col-span-2 flex items-center justify-end gap-2 text-xs text-slate-500">
          <span className="font-semibold tabular-nums text-slate-700">{filtered.length}</span>{' '}
          {filtered.length === 1 ? 'report' : 'reports'}
        </div>
      </div>

      {/* Unified Responsive Table-Card List (single DOM node per incident -> unique testids) */}
      <div className="rounded-xl border border-slate-200 bg-white shadow-xs overflow-hidden">
        {/* Desktop Column Headers */}
        <div className="hidden lg:grid lg:grid-cols-12 lg:items-center gap-3 border-b border-slate-200 bg-slate-50 px-4 py-2.5 text-[11px] font-bold uppercase tracking-wider text-slate-500">
          <button
            type="button"
            onClick={() => toggleSort('referenceCode')}
            className="col-span-2 flex items-center gap-1 text-left hover:text-slate-900"
          >
            Reference
            <ArrowUpDown className="h-3 w-3" aria-hidden="true" />
          </button>
          <div className="col-span-3">Issue &amp; Location</div>
          <button
            type="button"
            onClick={() => toggleSort('urgencyScore')}
            className="col-span-2 flex items-center gap-1 text-left hover:text-slate-900"
          >
            Category / Score
            <ArrowUpDown className="h-3 w-3" aria-hidden="true" />
          </button>
          <div className="col-span-2">Triage &amp; Status</div>
          <button
            type="button"
            onClick={() => toggleSort('createdAt')}
            className="col-span-1 flex items-center gap-1 text-left hover:text-slate-900"
          >
            Age
            <ArrowUpDown className="h-3 w-3" aria-hidden="true" />
          </button>
          <div className="col-span-2 text-right">Actions</div>
        </div>

        <div className="divide-y divide-slate-100">
          {filtered.map((inc) => {
            const src = sourceBadge(inc.classificationSource);
            return (
              <article
                key={inc.id}
                data-testid={`incident-row-${inc.id}`}
                className="grid grid-cols-1 gap-3 px-4 py-3.5 transition-colors hover:bg-slate-50/80 lg:grid-cols-12 lg:items-center"
              >
                {/* Reference */}
                <div className="lg:col-span-2 space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setInspected(inc)}
                      className="font-mono text-xs font-bold text-slate-900 hover:text-teal-700 hover:underline"
                    >
                      {inc.referenceCode}
                    </button>
                    {inc.isPrivate && (
                      <span
                        title="Private Report"
                        className="inline-flex items-center rounded bg-purple-100 px-1 py-0.5 text-purple-800"
                      >
                        <Lock className="h-3 w-3" aria-hidden="true" />
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-1">
                    <span className="text-[10px] font-semibold uppercase text-slate-500">
                      {inc.cityCode} · {inc.areaType}
                    </span>
                    {inc.isDemoData && (
                      <span className="rounded bg-amber-50 px-1 text-[9px] font-bold text-amber-800 border border-amber-200">
                        DEMO
                      </span>
                    )}
                  </div>
                </div>

                {/* Title & Location */}
                <div className="lg:col-span-3 min-w-0">
                  <p className="text-xs font-bold text-slate-900 truncate">{inc.title}</p>
                  <p className="mt-0.5 text-[11px] text-slate-500 truncate">
                    {inc.addressLabel}
                  </p>
                </div>

                {/* Category & Severity */}
                <div className="lg:col-span-2 flex flex-wrap items-center gap-1.5">
                  <span className="text-xs font-semibold text-slate-800">
                    {formatCategory(inc.category)}
                  </span>
                  <StatusBadge
                    label={`${inc.severity} · ${inc.urgencyScore}`}
                    tone={severityTone(inc.severity)}
                    capitalize
                  />
                </div>

                {/* Triage Source & Status */}
                <div className="lg:col-span-2 flex flex-wrap items-center gap-1.5">
                  <StatusBadge label={src.label} tone={src.tone} />
                  <StatusBadge
                    label={inc.status}
                    tone={statusTone(inc.status)}
                    capitalize
                    dot
                  />
                </div>

                {/* Timestamp */}
                <div className="lg:col-span-1 text-[11px] text-slate-500 tabular-nums">
                  {new Date(inc.createdAt).toLocaleDateString(undefined, {
                    month: 'short',
                    day: 'numeric',
                  })}
                </div>

                {/* Actions */}
                <div className="lg:col-span-2 flex flex-wrap items-center gap-1.5 lg:justify-end">
                  <button
                    type="button"
                    onClick={() => setInspected(inc)}
                    title="Inspect details"
                    aria-label={`Inspect ${inc.referenceCode}`}
                    className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                  >
                    <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setVerifyTarget(inc)}
                    data-testid={`verify-btn-${inc.id}`}
                    className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-800 hover:bg-slate-50"
                  >
                    <ShieldCheck className="h-3.5 w-3.5 text-amber-600" aria-hidden="true" />
                    Verify
                  </button>
                  {inc.status !== 'resolved' && (
                    <button
                      type="button"
                      onClick={() => setResolveTarget(inc)}
                      data-testid={`resolve-btn-${inc.id}`}
                      className="inline-flex min-h-[36px] items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                      Resolve
                    </button>
                  )}
                </div>
              </article>
            );
          })}

          {filtered.length === 0 && (
            <div className="p-8 text-center text-sm text-slate-500">
              No reports match the current filters.
            </div>
          )}
        </div>
      </div>

      {/* Portal Slide-Over Detail Drawer */}
      <SlideOverDrawer
        open={Boolean(inspected)}
        onClose={() => setInspected(null)}
        title={inspected?.title ?? 'Report Details'}
        subtitle={inspected?.referenceCode}
        headerBadge={
          inspected ? (
            <StatusBadge
              label={inspected.status}
              tone={statusTone(inspected.status)}
              capitalize
              dot
            />
          ) : null
        }
        footer={
          inspected ? (
            <>
              <button
                type="button"
                onClick={() => {
                  const t = inspected;
                  setInspected(null);
                  setVerifyTarget(t);
                }}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100"
              >
                <ShieldCheck className="h-3.5 w-3.5 text-amber-600" aria-hidden="true" />
                Verify / Override
              </button>
              {inspected.status !== 'resolved' && (
                <button
                  type="button"
                  onClick={() => {
                    const t = inspected;
                    setInspected(null);
                    setResolveTarget(t);
                  }}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Mark Resolved
                </button>
              )}
            </>
          ) : null
        }
      >
        {inspected && (
          <>
            <div className="flex flex-wrap gap-2">
              <StatusBadge
                label={sourceBadge(inspected.classificationSource).label}
                tone={sourceBadge(inspected.classificationSource).tone}
              />
              <StatusBadge
                label={`${formatCategory(inspected.category)} · ${inspected.severity} (${inspected.urgencyScore})`}
                tone={severityTone(inspected.severity)}
                capitalize
              />
              {inspected.isPrivate && (
                <StatusBadge label="Private Report" tone="indigo" />
              )}
              {inspected.isDemoData && (
                <StatusBadge label="Demo Data" tone="amber" />
              )}
            </div>

            <div>
              <h4 className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                Description
              </h4>
              <p className="mt-1 text-sm text-slate-800 leading-relaxed">
                {inspected.description}
              </p>
            </div>

            {inspected.hasImage && inspected.imageUrl && (
              <div>
                <h4 className="mb-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-500">
                  Citizen Attachment
                </h4>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={inspected.imageUrl}
                  alt={`Attachment for ${inspected.referenceCode}`}
                  className="max-h-64 w-full rounded-xl border border-slate-200 object-cover"
                />
              </div>
            )}

            <dl className="grid grid-cols-2 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs">
              <div className="col-span-2">
                <dt className="text-slate-500">Location</dt>
                <dd className="mt-0.5 font-semibold text-slate-900">{inspected.addressLabel}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Coordinates</dt>
                <dd className="mt-0.5 font-mono text-slate-800">
                  {inspected.lat.toFixed(4)}, {inspected.lng.toFixed(4)}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Filed At</dt>
                <dd className="mt-0.5 text-slate-800">
                  {new Date(inspected.createdAt).toLocaleString()}
                </dd>
              </div>
              {(inspected.reporterName || inspected.reporterPhone) && (
                <div className="col-span-2 border-t border-slate-200 pt-2">
                  <dt className="text-slate-500">Reporter (Operator-Only PII)</dt>
                  <dd className="mt-0.5 font-semibold text-slate-900">
                    {inspected.reporterName || '—'}
                    {inspected.reporterPhone ? ` · ${inspected.reporterPhone}` : ''}
                  </dd>
                </div>
              )}
            </dl>

            {inspected.aiReasoning && (
              <div className="rounded-xl border border-indigo-100 bg-indigo-50/70 p-3.5 text-xs text-indigo-950">
                <p className="font-bold">AI / Triage Assessment</p>
                <p className="mt-1 leading-relaxed">{inspected.aiReasoning}</p>
              </div>
            )}

            {inspected.resolutionNote && (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-xs text-emerald-950">
                <p className="font-bold">Resolution Note</p>
                <p className="mt-1">{inspected.resolutionNote}</p>
              </div>
            )}
          </>
        )}
      </SlideOverDrawer>

      {verifyTarget && (
        <VerifyOverrideModal
          incident={verifyTarget}
          onClose={() => setVerifyTarget(null)}
          onCompleted={onRefreshState}
        />
      )}

      {resolveTarget && (
        <ResolveIncidentModal
          incident={resolveTarget}
          onClose={() => setResolveTarget(null)}
          onCompleted={onRefreshState}
        />
      )}
    </div>
  );
}
