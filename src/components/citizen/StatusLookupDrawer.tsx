'use client';

import { useState } from 'react';
import { Search, ShieldCheck, CheckCircle2, AlertCircle } from 'lucide-react';
import type { PublicLookupResult } from '@/db/repository';
import type { CitizenDictionary } from '@/lib/i18n';

interface StatusLookupDrawerProps {
  dict: CitizenDictionary;
  initialRef?: string;
}

const REF_PATTERN = /^NP-(LKO|VNS|KNU)-[0-9A-HJKMNP-TV-Z]{6,}$/;

export function StatusLookupDrawer({ dict, initialRef = '' }: StatusLookupDrawerProps) {
  const [refInput, setRefInput] = useState(initialRef);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<PublicLookupResult | null>(null);

  const handleLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;
    const cleaned = refInput.trim().toUpperCase();
    setRefInput(cleaned);
    setError(null);
    setResult(null);

    if (!REF_PATTERN.test(cleaned)) {
      setError(dict.lookupInvalidFormat);
      return;
    }

    setLoading(true);
    try {
      const res = await fetch(
        `/api/incidents/lookup?ref=${encodeURIComponent(cleaned)}`,
        { cache: 'no-store' }
      );
      if (res.status === 404) {
        setError(dict.lookupNotFound);
        return;
      }
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        setError(body.error || dict.lookupNotFound);
        return;
      }
      const data = (await res.json()) as PublicLookupResult;
      setResult(data);
    } catch {
      setError(dict.offlineBannerText);
    } finally {
      setLoading(false);
    }
  };

  return (
    <section
      aria-labelledby="status-lookup-heading"
      className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
      data-testid="citizen-status-lookup"
    >
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2
            id="status-lookup-heading"
            className="text-lg font-bold text-slate-900"
          >
            {dict.lookupHeading}
          </h2>
          <p className="text-sm text-slate-600">{dict.lookupSubheading}</p>
        </div>
        <span className="inline-flex items-center rounded-full border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-900">
          {dict.lookupDemoBadge}
        </span>
      </div>

      <form onSubmit={handleLookup} className="flex flex-col gap-3 sm:flex-row">
        <div className="flex-1">
          <label htmlFor="lookup-ref-input" className="sr-only">
            {dict.referenceCodeLabel}
          </label>
          <input
            id="lookup-ref-input"
            type="text"
            value={refInput}
            onChange={(e) => setRefInput(e.target.value)}
            placeholder={dict.lookupPlaceholder}
            autoComplete="off"
            spellCheck={false}
            className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2.5 text-sm font-mono uppercase text-slate-900 placeholder:normal-case placeholder:font-sans placeholder:text-slate-400 focus:border-amber-500 focus:bg-white"
          />
        </div>
        <button
          type="submit"
          disabled={loading}
          className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
        >
          <Search className="h-4 w-4" aria-hidden="true" />
          {loading ? dict.lookupSearching : dict.lookupButton}
        </button>
      </form>

      {error && (
        <div
          role="alert"
          className="mt-3 flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-800"
        >
          <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {result && (
        <div
          className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-4"
          data-testid="lookup-result-card"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="font-mono text-sm font-bold text-slate-900">
                {result.referenceCode}
              </span>
              {result.isDemoData && (
                <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-900">
                  DEMO DATA
                </span>
              )}
            </div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-3 py-1 text-xs font-bold text-emerald-900">
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
              {dict.statuses[result.status]}
            </span>
          </div>

          {result.isPrivate ? (
            <div className="mt-3 flex items-start gap-2 rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-xs text-sky-900">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <p>{dict.lookupPrivateNotice}</p>
            </div>
          ) : (
            <div className="mt-3 space-y-1.5 text-sm text-slate-700">
              <p className="font-semibold text-slate-900">{result.title}</p>
              <p className="text-xs text-slate-600">
                {result.addressLabel} · {dict.cities[result.cityCode]} ·{' '}
                {dict.severities[result.severity]}
              </p>
              {result.resolutionNote && (
                <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs text-emerald-900">
                  <strong>{dict.lookupResolutionLabel}:</strong> {result.resolutionNote}
                </p>
              )}
            </div>
          )}

          <p className="mt-2 text-xs text-slate-500">
            {dict.lookupUpdatedLabel}: {new Date(result.updatedAt).toLocaleString()}
          </p>
        </div>
      )}
    </section>
  );
}
