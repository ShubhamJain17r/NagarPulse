'use client';

import { useMemo, useState } from 'react';
import { CheckCircle2, Lock, Search, ShieldCheck } from 'lucide-react';
import type { MunicipalIncidentDto } from '@/db/repository';
import type { CivicCategory } from '@/engine/types';
import { ResolveIncidentModal, VerifyOverrideModal } from './IncidentModals';

interface ReportsTabProps {
  incidents: MunicipalIncidentDto[];
  onRefreshState: () => Promise<void>;
}

function sourceBadge(source: MunicipalIncidentDto['classificationSource']) {
  if (source === 'gemini') {
    return {
      label: 'Gemini AI',
      classes: 'bg-indigo-100 text-indigo-900 border-indigo-200',
    };
  }
  if (source === 'human-override') {
    return {
      label: 'Human Override',
      classes: 'bg-emerald-100 text-emerald-900 border-emerald-200',
    };
  }
  return {
    label: 'Local Fallback',
    classes: 'bg-slate-100 text-slate-800 border-slate-200',
  };
}

export function ReportsTab({ incidents, onRefreshState }: ReportsTabProps) {
  const [statusFilter, setStatusFilter] = useState<'all' | 'open' | 'dispatched' | 'resolved'>('all');
  const [categoryFilter, setCategoryFilter] = useState<'all' | CivicCategory>('all');
  const [query, setQuery] = useState('');

  const [verifyTarget, setVerifyTarget] = useState<MunicipalIncidentDto | null>(null);
  const [resolveTarget, setResolveTarget] = useState<MunicipalIncidentDto | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return incidents.filter((inc) => {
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
  }, [incidents, statusFilter, categoryFilter, query]);

  return (
    <div className="space-y-4" data-testid="reports-tab">
      {/* Filter Bar */}
      <div className="grid grid-cols-1 gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs sm:grid-cols-4">
        <div className="sm:col-span-2">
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
              placeholder="Search reference code, title, or ward..."
              className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-slate-50 pl-9 pr-3 text-sm"
            />
          </div>
        </div>

        <div>
          <label htmlFor="reports-status-filter" className="sr-only">
            Filter by status
          </label>
          <select
            id="reports-status-filter"
            value={statusFilter}
            onChange={(e) =>
              setStatusFilter(e.target.value as 'all' | 'open' | 'dispatched' | 'resolved')
            }
            className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 text-sm"
          >
            <option value="all">All Statuses</option>
            <option value="open">Open / Triaged</option>
            <option value="dispatched">Dispatched</option>
            <option value="resolved">Resolved</option>
          </select>
        </div>

        <div>
          <label htmlFor="reports-category-filter" className="sr-only">
            Filter by category
          </label>
          <select
            id="reports-category-filter"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value as 'all' | CivicCategory)}
            className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 text-sm"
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
      </div>

      {/* Reports List */}
      <div className="space-y-3">
        {filtered.map((inc) => {
          const src = sourceBadge(inc.classificationSource);
          return (
            <article
              key={inc.id}
              data-testid={`incident-row-${inc.id}`}
              className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-bold text-slate-900">
                      {inc.referenceCode}
                    </span>
                    <span
                      className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${src.classes}`}
                    >
                      {src.label}
                    </span>
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold capitalize text-slate-800">
                      {inc.category.replace('_', ' ')} · {inc.severity} ({inc.urgencyScore})
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
                        inc.status === 'resolved'
                          ? 'bg-emerald-100 text-emerald-900'
                          : inc.status === 'dispatched'
                            ? 'bg-sky-100 text-sky-900'
                            : 'bg-amber-100 text-amber-900'
                      }`}
                    >
                      {inc.status}
                    </span>
                    {inc.isPrivate && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-purple-100 px-2 py-0.5 text-[11px] font-semibold text-purple-900">
                        <Lock className="h-3 w-3" aria-hidden="true" />
                        Private
                      </span>
                    )}
                    {inc.isDemoData && (
                      <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-900 border border-amber-200">
                        DEMO DATA
                      </span>
                    )}
                  </div>

                  <h3 className="text-sm font-bold text-slate-900">{inc.title}</h3>
                  <p className="text-xs text-slate-700">{inc.description}</p>
                  <p className="text-xs text-slate-500">
                    {inc.addressLabel} · {inc.cityCode} ({inc.areaType})
                    {inc.reporterName ? ` · Reporter: ${inc.reporterName}` : ''}
                    {inc.reporterPhone ? ` (${inc.reporterPhone})` : ''}
                  </p>
                  {inc.aiReasoning && (
                    <p className="text-[11px] text-slate-500 italic">
                      Triage note: {inc.aiReasoning}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {inc.hasImage && inc.imageUrl && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={inc.imageUrl}
                      alt={`Attachment for ${inc.referenceCode}`}
                      className="h-16 w-20 rounded-lg border border-slate-300 object-cover"
                    />
                  )}
                  <button
                    type="button"
                    onClick={() => setVerifyTarget(inc)}
                    data-testid={`verify-btn-${inc.id}`}
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                  >
                    <ShieldCheck className="h-3.5 w-3.5 text-amber-600" aria-hidden="true" />
                    Verify / Override
                  </button>
                  {inc.status !== 'resolved' && (
                    <button
                      type="button"
                      onClick={() => setResolveTarget(inc)}
                      data-testid={`resolve-btn-${inc.id}`}
                      className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                      Resolve
                    </button>
                  )}
                </div>
              </div>
            </article>
          );
        })}

        {filtered.length === 0 && (
          <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
            No reports match the current filters.
          </div>
        )}
      </div>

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
