import type { AreaType, CityCode } from '@/engine/types';

export type DraftStatus = 'pending' | 'retrying' | 'needs_edit';

export interface CitizenIncidentPayload {
  idempotencyKey: string;
  isPrivate: boolean;
  cityCode: CityCode;
  title: string;
  description: string;
  lat: number;
  lng: number;
  areaType: AreaType;
  addressLabel: string;
  locationHierarchy: {
    district: string;
    wardName?: string | null;
    block?: string | null;
    gramPanchayat?: string | null;
    village?: string | null;
    landmark?: string | null;
  };
  reporterName?: string | null;
  reporterPhone?: string | null;
  language: 'hi' | 'en';
  imageDataUrl?: string;
  imageMime?: string;
}

export interface OfflineDraft {
  id: string;
  idempotencyKey: string;
  payload: CitizenIncidentPayload;
  createdAt: string;
  status: DraftStatus;
  lastError?: string;
}

export interface IncidentSubmitResponse {
  id: string;
  referenceCode: string;
  status: string;
  clusterId: string | null;
  category: string;
  severity: string;
  urgencyScore: number;
  classificationSource: 'gemini' | 'local-fallback' | 'human-override';
  isDuplicate: boolean;
}

export type DraftSendOutcome =
  | { kind: 'sent'; response: IncidentSubmitResponse }
  | { kind: 'queued_retry'; draft: OfflineDraft }
  | { kind: 'needs_edit'; draft: OfflineDraft };

const DB_NAME = 'nagarpulse_offline_db';
const DB_VERSION = 1;
const STORE_NAME = 'incident_drafts';
const LS_KEY = 'nagarpulse_offline_drafts_v1';

function isBrowser(): boolean {
  return typeof window !== 'undefined';
}

export function generateClientToken(prefix: string): string {
  if (isBrowser() && typeof window.crypto?.randomUUID === 'function') {
    return `${prefix}_${window.crypto.randomUUID()}`;
  }
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

function readLocalStorageDrafts(): OfflineDraft[] {
  if (!isBrowser()) return [];
  try {
    const raw = window.localStorage.getItem(LS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as OfflineDraft[]) : [];
  } catch {
    return [];
  }
}

function writeLocalStorageDrafts(drafts: OfflineDraft[]): void {
  if (!isBrowser()) return;
  try {
    window.localStorage.setItem(LS_KEY, JSON.stringify(drafts));
  } catch {
    // Ignore storage quota errors cleanly
  }
}

function openIndexedDb(): Promise<IDBDatabase | null> {
  if (!isBrowser() || !('indexedDB' in window)) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function listQueuedDrafts(): Promise<OfflineDraft[]> {
  const db = await openIndexedDb();
  if (!db) {
    return readLocalStorageDrafts().sort((a, b) =>
      b.createdAt.localeCompare(a.createdAt)
    );
  }

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => {
        db.close();
        const items = Array.isArray(req.result) ? (req.result as OfflineDraft[]) : [];
        resolve(items.sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
      };
      req.onerror = () => {
        db.close();
        resolve(readLocalStorageDrafts());
      };
    } catch {
      db.close();
      resolve(readLocalStorageDrafts());
    }
  });
}

export async function saveQueuedDraft(draft: OfflineDraft): Promise<void> {
  const db = await openIndexedDb();
  if (!db) {
    const existing = readLocalStorageDrafts().filter((d) => d.id !== draft.id);
    writeLocalStorageDrafts([draft, ...existing]);
    return;
  }

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.put(draft);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        const existing = readLocalStorageDrafts().filter((d) => d.id !== draft.id);
        writeLocalStorageDrafts([draft, ...existing]);
        resolve();
      };
    } catch {
      db.close();
      const existing = readLocalStorageDrafts().filter((d) => d.id !== draft.id);
      writeLocalStorageDrafts([draft, ...existing]);
      resolve();
    }
  });
}

export async function removeQueuedDraft(id: string): Promise<void> {
  const db = await openIndexedDb();
  if (!db) {
    writeLocalStorageDrafts(readLocalStorageDrafts().filter((d) => d.id !== id));
    return;
  }

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        writeLocalStorageDrafts(readLocalStorageDrafts().filter((d) => d.id !== id));
        resolve();
      };
    } catch {
      db.close();
      writeLocalStorageDrafts(readLocalStorageDrafts().filter((d) => d.id !== id));
      resolve();
    }
  });
}

function isValidationStopStatus(status: number): boolean {
  return status === 400 || status === 413 || status === 422;
}

function isRetryableStatus(status: number): boolean {
  return status === 429 || status >= 500;
}

async function extractErrorMessage(res: Response): Promise<string> {
  try {
    const json = (await res.json()) as { error?: unknown };
    if (typeof json.error === 'string' && json.error.trim().length > 0) {
      return json.error.trim();
    }
  } catch {
    // ignore non-JSON body
  }
  return `Request failed (${res.status})`;
}

export async function sendIncidentPayload(
  payload: CitizenIncidentPayload
): Promise<
  | { ok: true; data: IncidentSubmitResponse }
  | { ok: false; retryable: boolean; status: number; error: string }
> {
  try {
    const response = await fetch('/api/incidents', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    if (response.ok) {
      const data = (await response.json()) as IncidentSubmitResponse;
      return { ok: true, data };
    }

    const error = await extractErrorMessage(response);
    if (isValidationStopStatus(response.status)) {
      return { ok: false, retryable: false, status: response.status, error };
    }
    if (isRetryableStatus(response.status)) {
      return { ok: false, retryable: true, status: response.status, error };
    }
    return { ok: false, retryable: false, status: response.status, error };
  } catch (err) {
    const message =
      err instanceof Error && err.message ? err.message : 'Network connection unavailable';
    return { ok: false, retryable: true, status: 0, error: message };
  }
}

const inFlightDraftRetries = new Map<string, Promise<DraftSendOutcome>>();

export async function retryQueuedDraft(draft: OfflineDraft): Promise<DraftSendOutcome> {
  const existingPromise = inFlightDraftRetries.get(draft.id);
  if (existingPromise) {
    return existingPromise;
  }

  const run = (async (): Promise<DraftSendOutcome> => {
    const latest = (await listQueuedDrafts()).find((d) => d.id === draft.id);
    if (draft.status !== 'needs_edit' && latest?.status === 'needs_edit') {
      return { kind: 'needs_edit', draft: latest };
    }

    const retryingDraft: OfflineDraft = { ...draft, status: 'retrying' };
    await saveQueuedDraft(retryingDraft);

    const result = await sendIncidentPayload(draft.payload);
    if (result.ok) {
      await removeQueuedDraft(draft.id);
      return { kind: 'sent', response: result.data };
    }

    if (result.retryable) {
      const pendingDraft: OfflineDraft = {
        ...draft,
        status: 'pending',
        lastError: result.error,
      };
      await saveQueuedDraft(pendingDraft);
      return { kind: 'queued_retry', draft: pendingDraft };
    }

    // 400 / 413 / 422 validation errors stop auto-retrying and require user edit
    const needsEditDraft: OfflineDraft = {
      ...draft,
      status: 'needs_edit',
      lastError: result.error,
    };
    await saveQueuedDraft(needsEditDraft);
    return { kind: 'needs_edit', draft: needsEditDraft };
  })();

  inFlightDraftRetries.set(draft.id, run);
  try {
    return await run;
  } finally {
    inFlightDraftRetries.delete(draft.id);
  }
}

export async function flushPendingDrafts(): Promise<{
  sent: Array<{ draftId: string; response: IncidentSubmitResponse }>;
  drafts: OfflineDraft[];
}> {
  const current = await listQueuedDrafts();
  const sent: Array<{ draftId: string; response: IncidentSubmitResponse }> = [];

  for (const draft of current) {
    // Only auto-retry pending or previously retrying drafts; never auto-retry needs_edit
    if (draft.status === 'needs_edit') continue;
    const outcome = await retryQueuedDraft(draft);
    if (outcome.kind === 'sent') {
      sent.push({ draftId: draft.id, response: outcome.response });
    }
  }

  const remaining = await listQueuedDrafts();
  return { sent, drafts: remaining };
}
