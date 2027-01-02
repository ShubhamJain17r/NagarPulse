'use client';

import { useMemo, useState } from 'react';
import { ArrowUpDown, Lock, Search } from 'lucide-react';
import type { MunicipalIncidentDto } from '@/db/repository';
import type { CivicCategory } from '@/engine/types';
import { SlideOverDrawer, StatusBadge, type BadgeTone } from '@/components/ui';
import { ResolveIncidentModal, VerifyOverrideModal } from './IncidentModals';

interface ReportsTabProps {
  incidents: MunicipalIncidentDto[];
  onRefreshState: () => Promise<void>;
}

type SortKey = 'createdAt' | 'urgencyScore' | 'referenceCode';

function sourceLabel(source: MunicipalIncidentDto['classificationSource']): string {
  if (source === 'gemini') return 'Gemini AI';
  if (source === 'human-override') return 'Human Override';
  return 'Local Fallback';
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
      {/* Flat Filter Bar */}
      <div className="grid grid-cols-1 gap-2.5 rounded-lg border border-zinc-200 bg-white p-3 sm:grid-cols-12">
        <div className="sm:col-span-5">
          <label htmlFor="reports-search" className="sr-only">
            Search reports
          </label>
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400"
              aria-hidden="true"
            />
            <input
              id="reports-search"
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search reference, title, or ward..."
              className="w-full min-h-[38px] rounded-md border border-zinc-300 bg-white pl-8 pr-3 text-xs text-zinc-900 placeholder:text-zinc-400"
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
            className="w-full min-h-[38px] rounded-md border border-zinc-300 bg-white px-2.5 text-xs text-zinc-800"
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
            className="w-full min-h-[38px] rounded-md border border-zinc-300 bg-white px-2.5 text-xs text-zinc-800"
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

        <div className="sm:col-span-2 flex items-center justify-end text-xs text-zinc-500 tabular-nums">
          {filtered.length} {filtered.length === 1 ? 'report' : 'reports'}
        </div>
      </div>

      {/* Table List (single DOM node per incident -> unique testids) */}
      <div className="overflow-hidden rounded-lg border border-zinc-200 bg-white">
        <div className="hidden lg:grid lg:grid-cols-12 lg:items-center gap-3 border-b border-zinc-200 bg-zinc-50 px-4 py-2.5 text-[11px] font-medium text-zinc-500">
          <button
            type="button"
            onClick={() => toggleSort('referenceCode')}
            className="col-span-2 flex items-center gap-1 text-left hover:text-zinc-900"
          >
            Reference
            <ArrowUpDown className="h-3 w-3" aria-hidden="true" />
          </button>
          <div className="col-span-3">Issue &amp; Location</div>
          <button
            type="button"
            onClick={() => toggleSort('urgencyScore')}
            className="col-span-2 flex items-center gap-1 text-left hover:text-zinc-900"
          >
            Category / Score
            <ArrowUpDown className="h-3 w-3" aria-hidden="true" />
          </button>
          <div className="col-span-2">Status / Source</div>
          <button
            type="button"
            onClick={() => toggleSort('createdAt')}
            className="col-span-1 flex items-center gap-1 text-left hover:text-zinc-900"
          >
            Date
            <ArrowUpDown className="h-3 w-3" aria-hidden="true" />
          </button>
          <div className="col-span-2 text-right">Actions</div>
        </div>

        <div className="divide-y divide-zinc-100">
          {filtered.map((inc) => (
            <article
              key={inc.id}
              data-testid={`incident-row-${inc.id}`}
              className="grid grid-cols-1 gap-2.5 px-4 py-3 transition-colors hover:bg-zinc-50/70 lg:grid-cols-12 lg:items-center"
            >
              {/* Reference */}
              <div className="lg:col-span-2 space-y-0.5">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setInspected(inc)}
                    className="font-mono text-xs font-medium text-zinc-900 hover:underline underline-offset-2"
                  >
                    {inc.referenceCode}
                  </button>
                  {inc.isPrivate && (
                    <Lock
                      className="h-3 w-3 text-zinc-400"
                      aria-label="Private Report"
                    />
                  )}
                </div>
                <p className="text-[11px] text-zinc-500 capitalize">
                  {inc.cityCode} · {inc.areaType}
                </p>
              </div>

              {/* Title & Location */}
              <div className="lg:col-span-3 min-w-0">
                <p className="truncate text-xs font-medium text-zinc-900">{inc.title}</p>
                <p className="mt-0.5 truncate text-[11px] text-zinc-500">
                  {inc.addressLabel}
                </p>
              </div>

              {/* Category & Score */}
              <div className="lg:col-span-2 flex flex-wrap items-center gap-1.5">
                <span className="text-xs text-zinc-800">
                  {formatCategory(inc.category)}
                </span>
                <StatusBadge
                  label={`${inc.severity} · ${inc.urgencyScore}`}
                  tone={severityTone(inc.severity)}
                  capitalize
                />
              </div>

              {/* Status & Triage Source (keep lowercase `resolved` in DOM text for E2E) */}
              <div className="lg:col-span-2 flex flex-col items-start gap-0.5">
                <StatusBadge
                  label={inc.status}
                  tone={statusTone(inc.status)}
                  capitalize
                  dot
                />
                <span className="text-[11px] text-zinc-500">
                  {sourceLabel(inc.classificationSource)}
                </span>
              </div>

              {/* Date */}
              <div className="lg:col-span-1 text-[11px] text-zinc-500 tabular-nums">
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
                  aria-label={`Inspect ${inc.referenceCode}`}
                  className="inline-flex min-h-[30px] items-center rounded-md border border-zinc-200 bg-white px-2 text-[11px] font-medium text-zinc-600 hover:bg-zinc-50 hover:text-zinc-900"
                >
                  Inspect
                </button>
                <button
                  type="button"
                  onClick={() => setVerifyTarget(inc)}
                  data-testid={`verify-btn-${inc.id}`}
                  className="inline-flex min-h-[30px] items-center rounded-md border border-zinc-300 bg-white px-2 text-[11px] font-medium text-zinc-800 hover:bg-zinc-50"
                >
                  Verify
                </button>
                {inc.status !== 'resolved' && (
                  <button
                    type="button"
                    onClick={() => setResolveTarget(inc)}
                    data-testid={`resolve-btn-${inc.id}`}
                    className="inline-flex min-h-[30px] items-center rounded-md border border-zinc-300 bg-white px-2 text-[11px] font-medium text-emerald-700 hover:bg-emerald-50 hover:border-emerald-300"
                  >
                    Resolve
                  </button>
                )}
              </div>
            </article>
          ))}

          {filtered.length === 0 && (
            <div className="p-8 text-center text-sm text-zinc-500">
              No reports match the current filters.
            </div>
          )}
        </div>
      </div>

      {/* Detail Slide-Over Drawer */}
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
                className="inline-flex min-h-[36px] items-center rounded-md border border-zinc-300 bg-white px-3.5 text-xs font-medium text-zinc-800 hover:bg-zinc-50"
              >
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
                  className="inline-flex min-h-[36px] items-center rounded-md bg-zinc-900 px-3.5 text-xs font-medium text-white hover:bg-zinc-800"
                >
                  Mark Resolved
                </button>
              )}
            </>
          ) : null
        }
      >
        {inspected && (
          <>
            <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-600">
              <StatusBadge
                label={`${formatCategory(inspected.category)} · ${inspected.severity} (${inspected.urgencyScore})`}
                tone={severityTone(inspected.severity)}
                capitalize
              />
              <span>{sourceLabel(inspected.classificationSource)}</span>
              {inspected.isPrivate && (
                <StatusBadge label="Private" tone="indigo" />
              )}
            </div>

            <div>
              <h4 className="text-[11px] font-medium text-zinc-500">Description</h4>
              <p className="mt-1 text-sm text-zinc-800 leading-relaxed">
                {inspected.description}
              </p>
            </div>

            {inspected.hasImage && inspected.imageUrl && (
              <div>
                <h4 className="mb-1.5 text-[11px] font-medium text-zinc-500">
                  Attachment
                </h4>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={inspected.imageUrl}
                  alt={`Attachment for ${inspected.referenceCode}`}
                  className="max-h-64 w-full rounded-md border border-zinc-200 object-cover"
                />
              </div>
            )}

            <dl className="grid grid-cols-2 gap-3 border-t border-zinc-200 pt-3.5 text-xs">
              <div className="col-span-2">
                <dt className="text-zinc-500">Location</dt>
                <dd className="mt-0.5 font-medium text-zinc-900">{inspected.addressLabel}</dd>
              </div>
              <div>
                <dt className="text-zinc-500">Coordinates</dt>
                <dd className="mt-0.5 font-mono text-zinc-800 tabular-nums">
                  {inspected.lat.toFixed(4)}, {inspected.lng.toFixed(4)}
                </dd>
              </div>
              <div>
                <dt className="text-zinc-500">Filed</dt>
                <dd className="mt-0.5 text-zinc-800">
                  {new Date(inspected.createdAt).toLocaleString()}
                </dd>
              </div>
              {(inspected.reporterName || inspected.reporterPhone) && (
                <div className="col-span-2 border-t border-zinc-100 pt-2.5">
                  <dt className="text-zinc-500">Reporter (operator only)</dt>
                  <dd className="mt-0.5 font-medium text-zinc-900">
                    {inspected.reporterName || '—'}
                    {inspected.reporterPhone ? ` · ${inspected.reporterPhone}` : ''}
                  </dd>
                </div>
              )}
            </dl>

            {inspected.aiReasoning && (
              <div className="border-t border-zinc-200 pt-3.5 text-xs text-zinc-700">
                <p className="font-medium text-zinc-900">Triage note</p>
                <p className="mt-1 leading-relaxed">{inspected.aiReasoning}</p>
              </div>
            )}

            {inspected.resolutionNote && (
              <div className="border-t border-zinc-200 pt-3.5 text-xs text-emerald-900">
                <p className="font-medium">Resolution note</p>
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
