'use client';

import { AlertTriangle, RefreshCw, Trash2, Edit3, Clock } from 'lucide-react';
import type { CitizenDictionary } from '@/lib/i18n';
import type { OfflineDraft } from '@/lib/offline-queue';

interface OfflineDraftsBarProps {
  drafts: OfflineDraft[];
  dict: CitizenDictionary;
  isOnline: boolean;
  onRetryDraft: (draft: OfflineDraft) => void;
  onEditDraft: (draft: OfflineDraft) => void;
  onRemoveDraft: (id: string) => void;
}

export function OfflineDraftsBar({
  drafts,
  dict,
  isOnline,
  onRetryDraft,
  onEditDraft,
  onRemoveDraft,
}: OfflineDraftsBarProps) {
  if (drafts.length === 0) {
    return null;
  }

  return (
    <section
      aria-labelledby="offline-drafts-heading"
      className="rounded-2xl border border-amber-300 bg-amber-50/90 p-4 shadow-xs"
      data-testid="offline-drafts-section"
    >
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2
          id="offline-drafts-heading"
          className="flex items-center gap-2 text-base font-bold text-slate-900"
        >
          <Clock className="h-4 w-4 text-amber-700" aria-hidden="true" />
          <span>
            {dict.draftsHeading} ({drafts.length})
          </span>
        </h2>
      </div>

      <ul className="space-y-3">
        {drafts.map((draft) => {
          const isNeedsEdit = draft.status === 'needs_edit';
          const isRetrying = draft.status === 'retrying';

          const statusText = isNeedsEdit
            ? dict.draftStatusNeedsEdit
            : isRetrying
              ? dict.draftStatusRetrying
              : dict.draftStatusPending;

          return (
            <li
              key={draft.id}
              className="rounded-xl border border-amber-200 bg-white p-3 shadow-2xs"
              data-testid={`draft-item-${draft.id}`}
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-slate-900">
                    {draft.payload.title}
                  </p>
                  <p className="truncate text-xs text-slate-600">
                    {draft.payload.addressLabel}
                  </p>
                </div>
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                    isNeedsEdit
                      ? 'bg-red-100 text-red-800 border border-red-200'
                      : 'bg-amber-100 text-amber-900 border border-amber-200'
                  }`}
                >
                  {isNeedsEdit && (
                    <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                  )}
                  {statusText}
                </span>
              </div>

              {draft.lastError && (
                <p
                  role="alert"
                  className="mt-2 rounded-lg bg-red-50 px-2.5 py-1.5 text-xs text-red-800 border border-red-200"
                >
                  {draft.lastError}
                </p>
              )}

              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={!isOnline || isRetrying}
                  onClick={() => onRetryDraft(draft)}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  {dict.draftRetry}
                </button>
                <button
                  type="button"
                  onClick={() => onEditDraft(draft)}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100"
                >
                  <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                  {dict.draftEdit}
                </button>
                <button
                  type="button"
                  onClick={() => onRemoveDraft(draft.id)}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-800 hover:bg-red-100"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  {dict.draftRemove}
                </button>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
