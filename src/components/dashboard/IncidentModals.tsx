'use client';

import { useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import type { MunicipalIncidentDto } from '@/db/repository';
import type { CivicCategory, SeverityLevel } from '@/engine/types';

interface VerifyModalProps {
  incident: MunicipalIncidentDto;
  onClose: () => void;
  onCompleted: () => Promise<void>;
}

const CATEGORIES: CivicCategory[] = [
  'pothole',
  'garbage',
  'drainage',
  'streetlight',
  'water_supply',
  'hazard',
];

const SEVERITIES: SeverityLevel[] = ['low', 'medium', 'high', 'critical'];

export function VerifyOverrideModal({
  incident,
  onClose,
  onCompleted,
}: VerifyModalProps) {
  const [category, setCategory] = useState<CivicCategory>(incident.category);
  const [severity, setSeverity] = useState<SeverityLevel>(incident.severity);
  const [urgencyScore, setUrgencyScore] = useState<number>(incident.urgencyScore);
  const [note, setNote] = useState<string>(incident.humanOverrideNote ?? '');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await fetch(`/api/incidents/${incident.id}/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          category,
          severity,
          urgencyScore,
          note: note.trim(),
        }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        setError(body.error || `Failed (${res.status})`);
        return;
      }
      await onCompleted();
      onClose();
    } catch {
      setError('Network error updating triage.');
    } finally {
      setSubmitting(false);
    }
  };

  const modalContent = (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="verify-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/40 p-4"
      data-testid="verify-override-modal"
    >
      <div className="w-full max-w-md rounded-lg border border-zinc-200 bg-white p-6 shadow-lg">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h3
              id="verify-modal-title"
              className="text-base font-semibold text-zinc-900"
            >
              Verify / Override Triage
            </h3>
            <p className="mt-0.5 font-mono text-xs text-zinc-500">
              {incident.referenceCode}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-md text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
          <div>
            <label
              htmlFor="override-category"
              className="mb-1 block text-xs font-medium text-zinc-700"
            >
              Category
            </label>
            <select
              id="override-category"
              value={category}
              onChange={(e) => setCategory(e.target.value as CivicCategory)}
              className="w-full min-h-[40px] rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900"
            >
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c.replace('_', ' ')}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="override-severity"
                className="mb-1 block text-xs font-medium text-zinc-700"
              >
                Severity
              </label>
              <select
                id="override-severity"
                value={severity}
                onChange={(e) => setSeverity(e.target.value as SeverityLevel)}
                className="w-full min-h-[40px] rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900"
              >
                {SEVERITIES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label
                htmlFor="override-urgency"
                className="mb-1 block text-xs font-medium text-zinc-700"
              >
                Urgency (1–100)
              </label>
              <input
                id="override-urgency"
                type="number"
                min={1}
                max={100}
                value={urgencyScore}
                onChange={(e) => setUrgencyScore(Number(e.target.value))}
                className="w-full min-h-[40px] rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 tabular-nums"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="override-note"
              className="mb-1 block text-xs font-medium text-zinc-700"
            >
              Operator Audit Note
            </label>
            <textarea
              id="override-note"
              rows={3}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Reason for triage verification or override..."
              className="w-full rounded-md border border-zinc-300 bg-white p-3 text-sm text-zinc-900"
            />
          </div>

          {error && (
            <p role="alert" className="text-xs font-medium text-red-700">
              {error}
            </p>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[38px] rounded-md border border-zinc-300 bg-white px-4 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              data-testid="confirm-verify-btn"
              className="min-h-[38px] rounded-md bg-zinc-900 px-4 py-1.5 text-xs font-medium text-white hover:bg-zinc-800 disabled:opacity-60"
            >
              {submitting ? 'Saving...' : 'Save Triage Override'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );

  return typeof document !== 'undefined'
    ? createPortal(modalContent, document.body)
    : modalContent;
}

interface ResolveModalProps {
  incident: MunicipalIncidentDto;
  onClose: () => void;
  onCompleted: () => Promise<void>;
}

export function ResolveIncidentModal({
  incident,
  onClose,
  onCompleted,
}: ResolveModalProps) {
  const [resolutionNote, setResolutionNote] = useState(
    'Field crew completed repair and site inspection verified.'
  );
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await fetch(`/api/incidents/${incident.id}/resolve`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ resolutionNote: resolutionNote.trim() }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        setError(body.error || `Failed (${res.status})`);
        return;
      }
      await onCompleted();
      onClose();
    } catch {
      setError('Network error resolving incident.');
    } finally {
      setSubmitting(false);
    }
  };

  const modalContent = (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="resolve-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/40 p-4"
      data-testid="resolve-incident-modal"
    >
      <div className="w-full max-w-md rounded-lg border border-zinc-200 bg-white p-6 shadow-lg">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h3
              id="resolve-modal-title"
              className="text-base font-semibold text-zinc-900"
            >
              Mark Incident Resolved
            </h3>
            <p className="mt-0.5 font-mono text-xs text-zinc-500">
              {incident.referenceCode}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-md text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
          <p className="text-xs text-zinc-600">
            Updates the cluster count and recomputes remaining priority score.
          </p>

          <div>
            <label
              htmlFor="resolve-note-input"
              className="mb-1 block text-xs font-medium text-zinc-700"
            >
              Resolution Note
            </label>
            <textarea
              id="resolve-note-input"
              rows={3}
              value={resolutionNote}
              onChange={(e) => setResolutionNote(e.target.value)}
              className="w-full rounded-md border border-zinc-300 bg-white p-3 text-sm text-zinc-900"
            />
          </div>

          {error && (
            <p role="alert" className="text-xs font-medium text-red-700">
              {error}
            </p>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[38px] rounded-md border border-zinc-300 bg-white px-4 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              data-testid="confirm-resolve-btn"
              className="min-h-[38px] rounded-md bg-zinc-900 px-4 py-1.5 text-xs font-medium text-white hover:bg-zinc-800 disabled:opacity-60"
            >
              {submitting ? 'Resolving...' : 'Confirm Resolution'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );

  return typeof document !== 'undefined'
    ? createPortal(modalContent, document.body)
    : modalContent;
}
