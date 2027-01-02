'use client';

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  ClipboardCopy,
  Compass,
  Droplets,
  Languages,
  Lightbulb,
  Lock,
  Mic,
  MicOff,
  RotateCcw,
  ShieldAlert,
  Trash,
  Waves,
  Wrench,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { UP_CITIES, UP_LOCATIONS, type UpLocationRecord } from '@/data/up-locations';
import type { AreaType, CityCode, CivicCategory } from '@/engine/types';
import { getCitizenDictionary, type CitizenLang } from '@/lib/i18n';
import {
  flushPendingDrafts,
  generateClientToken,
  listQueuedDrafts,
  removeQueuedDraft,
  retryQueuedDraft,
  saveQueuedDraft,
  sendIncidentPayload,
  type CitizenIncidentPayload,
  type IncidentSubmitResponse,
  type OfflineDraft,
} from '@/lib/offline-queue';
import { OfflineDraftsBar } from './OfflineDraftsBar';
import { StatusLookupDrawer } from './StatusLookupDrawer';
import { WardPinPicker } from './WardPinPicker';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionInstanceLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionInstanceLike;

const MAX_PHOTO_BYTES = 2 * 1024 * 1024;
const ALLOWED_PHOTO_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

function subscribeNoop(): () => void {
  return () => {};
}

function getSpeechSnapshot(): boolean {
  if (typeof window === 'undefined') return false;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return Boolean(w.SpeechRecognition || w.webkitSpeechRecognition);
}

function getSpeechServerSnapshot(): boolean {
  return false;
}

function CategoryIcon({ category }: { category: CivicCategory }) {
  switch (category) {
    case 'pothole':
      return <Wrench className="h-5 w-5" aria-hidden="true" />;
    case 'garbage':
      return <Trash className="h-5 w-5" aria-hidden="true" />;
    case 'drainage':
      return <Waves className="h-5 w-5" aria-hidden="true" />;
    case 'streetlight':
      return <Lightbulb className="h-5 w-5" aria-hidden="true" />;
    case 'water_supply':
      return <Droplets className="h-5 w-5" aria-hidden="true" />;
    case 'hazard':
      return <ShieldAlert className="h-5 w-5" aria-hidden="true" />;
  }
}

export function CitizenReportClient() {
  const [lang, setLang] = useState<CitizenLang>('hi');
  const dict = useMemo(() => getCitizenDictionary(lang), [lang]);

  // Hydration-safe connectivity state: deterministic `true` on SSR/first paint,
  // then verified by actual reachability probe (/api/state?view=public) + browser events
  const [isOnline, setIsOnline] = useState<boolean>(true);
  const speechSupported = useSyncExternalStore(
    subscribeNoop,
    getSpeechSnapshot,
    getSpeechServerSnapshot
  );
  const [isListening, setIsListening] = useState<boolean>(false);
  const recognitionRef = useRef<SpeechRecognitionInstanceLike | null>(null);
  const idempotencyKeyRef = useRef<string>('');

  const [locations, setLocations] = useState<UpLocationRecord[]>(UP_LOCATIONS);
  const [drafts, setDrafts] = useState<OfflineDraft[]>([]);
  const [autoSyncedRefs, setAutoSyncedRefs] = useState<string[]>([]);

  // 3-Step wizard state
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [selectedCategory, setSelectedCategory] = useState<CivicCategory>('pothole');
  const [cityCode, setCityCode] = useState<CityCode>('LKO');
  const [areaType, setAreaType] = useState<AreaType>('urban');
  const [selectedLocationId, setSelectedLocationId] = useState<string>('loc_lko_hazratganj');

  // Urban / Rural location details
  const [wardName, setWardName] = useState<string>('Hazratganj');
  const [district, setDistrict] = useState<string>('Lucknow');
  const [block, setBlock] = useState<string>('Bakshi Ka Talab');
  const [gramPanchayat, setGramPanchayat] = useState<string>('Itaunja');
  const [village, setVillage] = useState<string>('Itaunja Khas');
  const [landmark, setLandmark] = useState<string>('Hazratganj Metro Crossing & Mahatma Gandhi Marg');
  const [lat, setLat] = useState<number>(26.8467);
  const [lng, setLng] = useState<number>(80.9462);
  const [gpsStatus, setGpsStatus] = useState<string | null>(null);
  const [gpsLocating, setGpsLocating] = useState<boolean>(false);
  const [isPrivate, setIsPrivate] = useState<boolean>(false);

  // Step 3 details
  const [title, setTitle] = useState<string>('');
  const [titleEdited, setTitleEdited] = useState<boolean>(false);
  const [description, setDescription] = useState<string>('');
  const [photoDataUrl, setPhotoDataUrl] = useState<string | undefined>(undefined);
  const [photoMime, setPhotoMime] = useState<string | undefined>(undefined);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [reporterName, setReporterName] = useState<string>('');
  const [reporterPhone, setReporterPhone] = useState<string>('');

  // Submission & Idempotency
  const [editingDraftId, setEditingDraftId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [submittedResult, setSubmittedResult] = useState<IncidentSubmitResponse | null>(null);
  const [savedOfflineNotice, setSavedOfflineNotice] = useState<boolean>(false);
  const [copiedRef, setCopiedRef] = useState<boolean>(false);

  // Keep document lang synced after mount
  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  // Apply location selection helper
  const applyLocationRecord = useCallback((loc: UpLocationRecord) => {
    setSelectedLocationId(loc.id);
    setCityCode(loc.cityCode);
    setAreaType(loc.areaType);
    setDistrict(loc.district);
    setWardName(loc.wardName ?? '');
    setBlock(loc.block ?? '');
    setGramPanchayat(loc.gramPanchayat ?? '');
    setVillage(loc.village ?? '');
    setLandmark(loc.landmark);
    setLat(loc.lat);
    setLng(loc.lng);
  }, []);

  // Mount effect: SW registration, reachability probe, online auto-flush, public locations, IDB queue
  useEffect(() => {
    let cancelled = false;
    if (!idempotencyKeyRef.current) {
      idempotencyKeyRef.current = generateClientToken('idem');
    }

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch(() => undefined);
    }

    const syncDrafts = (shouldFlush: boolean) => {
      listQueuedDrafts()
        .then(async (existing) => {
          if (cancelled) return;
          setDrafts(existing);
          if (shouldFlush && existing.some((d) => d.status !== 'needs_edit')) {
            const { sent, drafts: remaining } = await flushPendingDrafts();
            if (cancelled) return;
            setDrafts(remaining);
            if (sent.length > 0) {
              setIsOnline(true);
              setAutoSyncedRefs((prev) => [
                ...sent.map((s) => s.response.referenceCode),
                ...prev,
              ]);
            }
          }
        })
        .catch(() => undefined);
    };

    // Always probe server reachability instead of trusting navigator.onLine blindly
    fetch('/api/state?view=public', { cache: 'no-store' })
      .then(async (res) => {
        if (cancelled) return;
        if (res.ok) {
          setIsOnline(true);
          const data = (await res.json().catch(() => null)) as
            | { locations?: UpLocationRecord[] }
            | null;
          if (!cancelled && data && Array.isArray(data.locations) && data.locations.length > 0) {
            setLocations(data.locations);
          }
          syncDrafts(true);
        } else {
          syncDrafts(false);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setIsOnline(false);
          syncDrafts(false);
        }
      });

    const handleOnline = () => {
      setIsOnline(true);
      syncDrafts(true);
    };
    const handleOffline = () => {
      setIsOnline(false);
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      cancelled = true;
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      recognitionRef.current?.stop();
    };
  }, []);

  // Derived location lists for cascading dropdowns
  const cityLocations = useMemo(
    () => locations.filter((l) => l.cityCode === cityCode),
    [locations, cityCode]
  );

  const urbanWards = useMemo(
    () => cityLocations.filter((l) => l.areaType === 'urban'),
    [cityLocations]
  );

  const ruralLocations = useMemo(
    () => cityLocations.filter((l) => l.areaType === 'rural'),
    [cityLocations]
  );

  const ruralDistricts = useMemo(
    () => Array.from(new Set(ruralLocations.map((l) => l.district))),
    [ruralLocations]
  );

  const ruralBlocks = useMemo(
    () =>
      Array.from(
        new Set(
          ruralLocations
            .filter((l) => !district || l.district === district)
            .map((l) => l.block)
            .filter((v): v is string => Boolean(v))
        )
      ),
    [ruralLocations, district]
  );

  const ruralGps = useMemo(
    () =>
      Array.from(
        new Set(
          ruralLocations
            .filter((l) => (!block || l.block === block))
            .map((l) => l.gramPanchayat)
            .filter((v): v is string => Boolean(v))
        )
      ),
    [ruralLocations, block]
  );

  const ruralVillages = useMemo(
    () =>
      ruralLocations.filter(
        (l) => (!gramPanchayat || l.gramPanchayat === gramPanchayat)
      ),
    [ruralLocations, gramPanchayat]
  );

  const handleCityChange = (nextCity: CityCode) => {
    setCityCode(nextCity);
    const match =
      locations.find((l) => l.cityCode === nextCity && l.areaType === areaType) ||
      locations.find((l) => l.cityCode === nextCity);
    if (match) {
      applyLocationRecord(match);
    }
  };

  const handleAreaTypeChange = (nextType: AreaType) => {
    setAreaType(nextType);
    const match = locations.find(
      (l) => l.cityCode === cityCode && l.areaType === nextType
    );
    if (match) {
      applyLocationRecord(match);
    }
  };

  const handleSelectCategory = (catId: CivicCategory) => {
    setSelectedCategory(catId);
    if (!titleEdited) {
      const catCopy = dict.categories.find((c) => c.id === catId);
      if (catCopy) {
        setTitle(catCopy.defaultTitle);
      }
    }
  };

  // Sync default title when switching language if user hasn't customized title
  const handleToggleLanguage = () => {
    const nextLang: CitizenLang = lang === 'hi' ? 'en' : 'hi';
    setLang(nextLang);
    if (!titleEdited) {
      const nextDict = getCitizenDictionary(nextLang);
      const catCopy = nextDict.categories.find((c) => c.id === selectedCategory);
      if (catCopy && title.trim().length > 0) {
        setTitle(catCopy.defaultTitle);
      }
    }
  };

  const handleUseGps = () => {
    if (!navigator.geolocation) {
      setGpsStatus(dict.gpsUnsupported);
      return;
    }
    setGpsLocating(true);
    setGpsStatus(dict.gpsLocating);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const nextLat = Number(pos.coords.latitude.toFixed(5));
        const nextLng = Number(pos.coords.longitude.toFixed(5));
        // Clamp to UP bounds if device returns outside UP in simulator
        if (nextLat >= 23.5 && nextLat <= 31.5 && nextLng >= 76.5 && nextLng <= 85.0) {
          setLat(nextLat);
          setLng(nextLng);
        }
        setGpsLocating(false);
        setGpsStatus(dict.gpsSuccess);
      },
      () => {
        setGpsLocating(false);
        setGpsStatus(dict.gpsError);
      },
      { enableHighAccuracy: true, timeout: 6000 }
    );
  };

  const startVoiceRecognition = () => {
    const w = window as unknown as {
      SpeechRecognition?: SpeechRecognitionCtor;
      webkitSpeechRecognition?: SpeechRecognitionCtor;
    };
    const Ctor = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!Ctor) {
      return;
    }

    try {
      const rec = new Ctor();
      rec.lang = lang === 'hi' ? 'hi-IN' : 'en-IN';
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      rec.onresult = (event) => {
        const transcript = event.results?.[0]?.[0]?.transcript?.trim();
        if (transcript) {
          setDescription((prev) => (prev ? `${prev} ${transcript}` : transcript));
        }
      };
      rec.onerror = () => {
        setIsListening(false);
      };
      rec.onend = () => {
        setIsListening(false);
      };
      recognitionRef.current = rec;
      setIsListening(true);
      rec.start();
    } catch {
      setIsListening(false);
    }
  };

  const handleToggleVoice = () => {
    if (isListening && recognitionRef.current) {
      recognitionRef.current.stop();
      setIsListening(false);
      return;
    }
    startVoiceRecognition();
  };

  const handleClearDescription = () => {
    if (isListening && recognitionRef.current) {
      recognitionRef.current.stop();
      setIsListening(false);
    }
    setDescription('');
  };

  const handleRerecordVoice = () => {
    if (isListening && recognitionRef.current) {
      recognitionRef.current.stop();
      setIsListening(false);
    }
    setDescription('');
    startVoiceRecognition();
  };

  const handlePhotoChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    setPhotoError(null);
    const file = event.target.files?.[0];
    if (!file) return;

    if (!ALLOWED_PHOTO_TYPES.has(file.type)) {
      setPhotoError(dict.photoInvalidType);
      event.target.value = '';
      return;
    }

    if (file.size > MAX_PHOTO_BYTES) {
      setPhotoError(dict.photoTooLarge);
      event.target.value = '';
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setPhotoDataUrl(reader.result);
        setPhotoMime(file.type);
      }
    };
    reader.readAsDataURL(file);
  };

  const buildPayload = (): CitizenIncidentPayload => {
    const activeCatCopy = dict.categories.find((c) => c.id === selectedCategory);
    const effectiveTitle = title.trim() || activeCatCopy?.defaultTitle || 'Civic issue report';
    const addressParts =
      areaType === 'urban'
        ? [wardName, landmark, UP_CITIES[cityCode].name].filter(Boolean)
        : [village, gramPanchayat, block, district, landmark].filter(Boolean);
    const effectiveAddress =
      addressParts.join(', ') || landmark.trim() || UP_CITIES[cityCode].name;

    if (!idempotencyKeyRef.current) {
      idempotencyKeyRef.current = generateClientToken('idem');
    }

    return {
      idempotencyKey: idempotencyKeyRef.current,
      isPrivate,
      cityCode,
      title: effectiveTitle,
      description: description.trim(),
      lat,
      lng,
      areaType,
      addressLabel: effectiveAddress,
      locationHierarchy: {
        district: district || UP_CITIES[cityCode].name,
        wardName: areaType === 'urban' ? wardName || null : null,
        block: areaType === 'rural' ? block || null : null,
        gramPanchayat: areaType === 'rural' ? gramPanchayat || null : null,
        village: areaType === 'rural' ? village || null : null,
        landmark: landmark.trim() || null,
      },
      reporterName: reporterName.trim() || null,
      reporterPhone: reporterPhone.trim() || null,
      language: lang,
      ...(photoDataUrl ? { imageDataUrl: photoDataUrl, imageMime: photoMime } : {}),
    };
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const activeCatCopy = dict.categories.find((c) => c.id === selectedCategory);
    const effectiveTitle = title.trim() || activeCatCopy?.defaultTitle || '';
    if (effectiveTitle.length < 3) {
      setFormError(dict.validationTitleRequired);
      return;
    }
    if (description.trim().length < 5) {
      setFormError(dict.validationDescRequired);
      return;
    }
    if (!landmark.trim() && !wardName.trim() && !village.trim()) {
      setFormError(dict.validationAddressRequired);
      return;
    }

    const payload = buildPayload();
    setSubmitting(true);

    try {
      // Always attempt network submission first; fall back to offline queue on network/retryable error
      const outcome = await sendIncidentPayload(payload);
      if (outcome.ok) {
        setIsOnline(true);
        if (editingDraftId) {
          await removeQueuedDraft(editingDraftId);
          setDrafts(await listQueuedDrafts());
          setEditingDraftId(null);
        }
        setSubmittedResult(outcome.data);
        setSavedOfflineNotice(false);
        return;
      }

      if (outcome.retryable) {
        if (outcome.status === 0) {
          setIsOnline(false);
        }
        const draft: OfflineDraft = {
          id: editingDraftId || generateClientToken('draft'),
          idempotencyKey: payload.idempotencyKey,
          payload,
          createdAt: new Date().toISOString(),
          status: 'pending',
          lastError: outcome.error,
        };
        await saveQueuedDraft(draft);
        setDrafts(await listQueuedDrafts());
        setEditingDraftId(null);
        setSavedOfflineNotice(true);
        setSubmittedResult(null);
        return;
      }

      // Validation error (400 / 413 / 422): server is reachable, display message & mark draft if editing
      setIsOnline(true);
      setFormError(outcome.error);
      if (editingDraftId) {
        await saveQueuedDraft({
          id: editingDraftId,
          idempotencyKey: payload.idempotencyKey,
          payload,
          createdAt: new Date().toISOString(),
          status: 'needs_edit',
          lastError: outcome.error,
        });
        setDrafts(await listQueuedDrafts());
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleRetryDraft = async (draft: OfflineDraft) => {
    const outcome = await retryQueuedDraft(draft);
    setDrafts(await listQueuedDrafts());
    if (outcome.kind === 'sent') {
      setIsOnline(true);
      setSubmittedResult(outcome.response);
      setSavedOfflineNotice(false);
    } else if (outcome.kind === 'needs_edit') {
      setIsOnline(true);
    }
  };

  const handleEditDraft = (draft: OfflineDraft) => {
    const p = draft.payload;
    setEditingDraftId(draft.id);
    idempotencyKeyRef.current = draft.idempotencyKey;
    setCityCode(p.cityCode);
    setAreaType(p.areaType);
    setIsPrivate(p.isPrivate);
    setDistrict(p.locationHierarchy.district);
    setWardName(p.locationHierarchy.wardName ?? '');
    setBlock(p.locationHierarchy.block ?? '');
    setGramPanchayat(p.locationHierarchy.gramPanchayat ?? '');
    setVillage(p.locationHierarchy.village ?? '');
    setLandmark(p.locationHierarchy.landmark ?? p.addressLabel);
    setLat(p.lat);
    setLng(p.lng);
    setTitle(p.title);
    setTitleEdited(true);
    setDescription(p.description);
    setReporterName(p.reporterName ?? '');
    setReporterPhone(p.reporterPhone ?? '');
    setPhotoDataUrl(p.imageDataUrl);
    setPhotoMime(p.imageMime);
    setFormError(draft.lastError ?? null);
    setSubmittedResult(null);
    setSavedOfflineNotice(false);
    setStep(3);
  };

  const handleRemoveDraft = async (id: string) => {
    await removeQueuedDraft(id);
    setDrafts(await listQueuedDrafts());
    if (editingDraftId === id) {
      setEditingDraftId(null);
    }
  };

  const handleResetWizard = () => {
    setSubmittedResult(null);
    setSavedOfflineNotice(false);
    setFormError(null);
    setTitle('');
    setTitleEdited(false);
    setDescription('');
    setPhotoDataUrl(undefined);
    setPhotoMime(undefined);
    setPhotoError(null);
    setEditingDraftId(null);
    idempotencyKeyRef.current = generateClientToken('idem');
    setStep(1);
  };

  const handleCopyRef = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedRef(true);
      setTimeout(() => setCopiedRef(false), 2000);
    } catch {
      // Clipboard fallback silent
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Header */}
      <header className="border-b border-slate-200 bg-slate-900 text-white">
        <div className="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-3 px-4 py-3.5">
          <div>
            <div className="flex items-center gap-2">
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-amber-500 text-sm font-black text-slate-950">
                NP
              </span>
              <h1 className="text-lg font-bold tracking-tight sm:text-xl">
                {dict.appTitle}
              </h1>
            </div>
            <p className="mt-0.5 text-xs text-slate-300">{dict.appTagline}</p>
          </div>

          <div className="flex items-center gap-2">
            <span
              aria-live="polite"
              data-testid="network-status-badge"
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold ${
                isOnline
                  ? 'bg-emerald-900/70 text-emerald-200 border border-emerald-700'
                  : 'bg-amber-900/80 text-amber-200 border border-amber-600'
              }`}
            >
              {isOnline ? (
                <Wifi className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <WifiOff className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              {isOnline ? dict.onlineStatus : dict.offlineStatus}
            </span>

            <button
              type="button"
              onClick={handleToggleLanguage}
              data-testid="lang-toggle-btn"
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-600 bg-slate-800 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-700"
            >
              <Languages className="h-4 w-4 text-amber-400" aria-hidden="true" />
              {dict.toggleLabel}
            </button>

            <Link
              href="/"
              className="inline-flex min-h-[44px] items-center rounded-xl border border-amber-400/50 bg-amber-500/10 px-3 py-2 text-xs font-semibold text-amber-200 hover:bg-amber-500/20"
            >
              {dict.operatorPortal}
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-4xl space-y-6 px-4 py-6">
        {/* Demo Notice */}
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs font-medium text-amber-950">
          {dict.demoNotice}
        </div>

        {/* Live Offline Banner */}
        <div aria-live="polite">
          {!isOnline && (
            <div
              role="status"
              data-testid="offline-banner"
              className="flex items-start gap-2.5 rounded-xl border border-amber-400 bg-amber-100 px-4 py-3 text-sm font-medium text-amber-950"
            >
              <WifiOff className="mt-0.5 h-4 w-4 shrink-0 text-amber-800" aria-hidden="true" />
              <p>{dict.offlineBannerText}</p>
            </div>
          )}
          {autoSyncedRefs.length > 0 && (
            <div
              role="status"
              className="mt-2 flex items-center gap-2 rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-900"
            >
              <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>
                {dict.successHeading} ({autoSyncedRefs.join(', ')})
              </span>
            </div>
          )}
        </div>

        {/* Saved Drafts Queue */}
        <OfflineDraftsBar
          drafts={drafts}
          dict={dict}
          onRetryDraft={handleRetryDraft}
          onEditDraft={handleEditDraft}
          onRemoveDraft={handleRemoveDraft}
        />

        {/* Confirmation Screen or 3-Step Form */}
        {submittedResult ? (
          <section
            aria-labelledby="submission-success-heading"
            data-testid="submission-success-card"
            className="rounded-2xl border border-emerald-200 bg-white p-6 shadow-sm"
          >
            <div className="flex items-start gap-3">
              <CheckCircle2 className="mt-0.5 h-7 w-7 shrink-0 text-emerald-600" aria-hidden="true" />
              <div>
                <h2
                  id="submission-success-heading"
                  className="text-xl font-bold text-slate-900"
                >
                  {dict.successHeading}
                </h2>
                <p className="mt-1 text-sm text-slate-600">{dict.successSubheading}</p>
              </div>
            </div>

            <div className="mt-5 rounded-xl border border-slate-200 bg-slate-50 p-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                {dict.referenceCodeLabel}
              </p>
              <div className="mt-1.5 flex flex-wrap items-center justify-between gap-3">
                <span
                  data-testid="submitted-reference-code"
                  className="font-mono text-2xl font-extrabold tracking-wider text-slate-950"
                >
                  {submittedResult.referenceCode}
                </span>
                <button
                  type="button"
                  onClick={() => handleCopyRef(submittedResult.referenceCode)}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100"
                >
                  <ClipboardCopy className="h-4 w-4" aria-hidden="true" />
                  {copiedRef ? dict.copiedRefCode : dict.copyRefCode}
                </button>
              </div>
            </div>

            <div className="mt-4 space-y-2 text-xs text-slate-700">
              <p className="rounded-lg bg-sky-50 px-3 py-2 text-sky-900 border border-sky-200">
                {submittedResult.classificationSource === 'gemini'
                  ? dict.triageAutoNotice
                  : dict.triageFallbackNotice}
              </p>
              {submittedResult.isDuplicate && (
                <p className="rounded-lg bg-amber-50 px-3 py-2 text-amber-900 border border-amber-200">
                  {dict.duplicateNotice}
                </p>
              )}
            </div>

            <div className="mt-6">
              <button
                type="button"
                onClick={handleResetWizard}
                className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-slate-800"
              >
                {dict.reportAnother}
              </button>
            </div>
          </section>
        ) : savedOfflineNotice ? (
          <section
            aria-labelledby="saved-offline-heading"
            data-testid="saved-offline-card"
            className="rounded-2xl border border-amber-300 bg-white p-6 shadow-sm"
          >
            <div className="flex items-start gap-3">
              <WifiOff className="mt-0.5 h-7 w-7 shrink-0 text-amber-600" aria-hidden="true" />
              <div>
                <h2
                  id="saved-offline-heading"
                  className="text-xl font-bold text-slate-900"
                >
                  {dict.savedOfflineHeading}
                </h2>
                <p className="mt-1 text-sm text-slate-600">
                  {dict.savedOfflineSubheading}
                </p>
              </div>
            </div>
            <div className="mt-6">
              <button
                type="button"
                onClick={handleResetWizard}
                className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-slate-800"
              >
                {dict.reportAnother}
              </button>
            </div>
          </section>
        ) : (
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
            {/* Step Progress Navigation */}
            <nav aria-label={dict.stepsNavLabel} className="mb-6">
              <ol className="grid grid-cols-3 gap-2">
                {([1, 2, 3] as const).map((stepNum) => {
                  const label =
                    stepNum === 1
                      ? dict.step1Short
                      : stepNum === 2
                        ? dict.step2Short
                        : dict.step3Short;
                  const active = step === stepNum;
                  const completed = step > stepNum;
                  return (
                    <li key={stepNum}>
                      <button
                        type="button"
                        onClick={() => setStep(stepNum)}
                        aria-current={active ? 'step' : undefined}
                        className={`w-full min-h-[44px] rounded-xl px-2 py-2 text-xs font-bold transition sm:text-sm ${
                          active
                            ? 'bg-slate-900 text-amber-300 shadow-xs'
                            : completed
                              ? 'bg-emerald-50 text-emerald-900 border border-emerald-200'
                              : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                        }`}
                      >
                        {label}
                      </button>
                    </li>
                  );
                })}
              </ol>
            </nav>

            <form onSubmit={handleSubmit} noValidate>
              {/* STEP 1: Problem Type */}
              {step === 1 && (
                <div className="space-y-4" data-testid="citizen-step-1">
                  <div>
                    <h2 className="text-lg font-bold text-slate-900">
                      {dict.step1Heading}
                    </h2>
                    <p className="text-sm text-slate-600">{dict.step1Subheading}</p>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {dict.categories.map((cat) => {
                      const selected = selectedCategory === cat.id;
                      return (
                        <button
                          key={cat.id}
                          type="button"
                          onClick={() => handleSelectCategory(cat.id)}
                          aria-pressed={selected}
                          data-testid={`category-card-${cat.id}`}
                          className={`flex min-h-[76px] items-start gap-3 rounded-xl border p-4 text-left transition ${
                            selected
                              ? 'border-slate-900 bg-amber-50 ring-2 ring-amber-400'
                              : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50'
                          }`}
                        >
                          <span
                            className={`mt-0.5 inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                              selected
                                ? 'bg-slate-900 text-amber-300'
                                : 'bg-slate-100 text-slate-700'
                            }`}
                          >
                            <CategoryIcon category={cat.id} />
                          </span>
                          <span>
                            <span className="block text-sm font-bold text-slate-900">
                              {cat.title}
                            </span>
                            <span className="mt-0.5 block text-xs text-slate-600">
                              {cat.hint}
                            </span>
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex justify-end pt-2">
                    <button
                      type="button"
                      onClick={() => setStep(2)}
                      data-testid="step1-next-btn"
                      className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-slate-900 px-6 py-2.5 text-sm font-semibold text-white hover:bg-slate-800"
                    >
                      {dict.nextStep}
                    </button>
                  </div>
                </div>
              )}

              {/* STEP 2: Location */}
              {step === 2 && (
                <div className="space-y-5" data-testid="citizen-step-2">
                  <div>
                    <h2 className="text-lg font-bold text-slate-900">
                      {dict.step2Heading}
                    </h2>
                    <p className="text-sm text-slate-600">{dict.step2Subheading}</p>
                  </div>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <label
                        htmlFor="citizen-city-select"
                        className="mb-1.5 block text-sm font-semibold text-slate-800"
                      >
                        {dict.cityLabel}
                      </label>
                      <select
                        id="citizen-city-select"
                        value={cityCode}
                        onChange={(e) => handleCityChange(e.target.value as CityCode)}
                        className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                      >
                        {(['LKO', 'VNS', 'KNU'] as CityCode[]).map((code) => (
                          <option key={code} value={code}>
                            {dict.cities[code]}
                          </option>
                        ))}
                      </select>
                    </div>

                    <fieldset>
                      <legend className="mb-1.5 block text-sm font-semibold text-slate-800">
                        {dict.areaTypeLabel}
                      </legend>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => handleAreaTypeChange('urban')}
                          aria-pressed={areaType === 'urban'}
                          data-testid="area-urban-btn"
                          className={`min-h-[44px] rounded-xl border px-3 py-2 text-xs font-semibold ${
                            areaType === 'urban'
                              ? 'border-slate-900 bg-slate-900 text-amber-300'
                              : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-50'
                          }`}
                        >
                          {dict.urbanLabel}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleAreaTypeChange('rural')}
                          aria-pressed={areaType === 'rural'}
                          data-testid="area-rural-btn"
                          className={`min-h-[44px] rounded-xl border px-3 py-2 text-xs font-semibold ${
                            areaType === 'rural'
                              ? 'border-slate-900 bg-slate-900 text-amber-300'
                              : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-50'
                          }`}
                        >
                          {dict.ruralLabel}
                        </button>
                      </div>
                    </fieldset>
                  </div>

                  {areaType === 'urban' ? (
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <div>
                        <label
                          htmlFor="urban-ward-select"
                          className="mb-1.5 block text-sm font-semibold text-slate-800"
                        >
                          {dict.wardLabel}
                        </label>
                        <select
                          id="urban-ward-select"
                          value={selectedLocationId}
                          onChange={(e) => {
                            const found = urbanWards.find((w) => w.id === e.target.value);
                            if (found) applyLocationRecord(found);
                          }}
                          className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                        >
                          {urbanWards.map((loc) => (
                            <option key={loc.id} value={loc.id}>
                              {loc.wardName} — {loc.landmark}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label
                          htmlFor="location-landmark-input"
                          className="mb-1.5 block text-sm font-semibold text-slate-800"
                        >
                          {dict.landmarkLabel}
                        </label>
                        <input
                          id="location-landmark-input"
                          type="text"
                          value={landmark}
                          onChange={(e) => setLandmark(e.target.value)}
                          className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                        />
                      </div>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div>
                        <label
                          htmlFor="rural-district-select"
                          className="mb-1 block text-xs font-semibold text-slate-800"
                        >
                          {dict.districtLabel}
                        </label>
                        <select
                          id="rural-district-select"
                          value={district}
                          onChange={(e) => setDistrict(e.target.value)}
                          className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                        >
                          {ruralDistricts.map((d) => (
                            <option key={d} value={d}>
                              {d}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label
                          htmlFor="rural-block-select"
                          className="mb-1 block text-xs font-semibold text-slate-800"
                        >
                          {dict.blockLabel}
                        </label>
                        <select
                          id="rural-block-select"
                          value={block}
                          onChange={(e) => {
                            const nextBlock = e.target.value;
                            setBlock(nextBlock);
                            const match = ruralLocations.find((l) => l.block === nextBlock);
                            if (match) applyLocationRecord(match);
                          }}
                          className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                        >
                          {ruralBlocks.map((b) => (
                            <option key={b} value={b}>
                              {b}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label
                          htmlFor="rural-gp-select"
                          className="mb-1 block text-xs font-semibold text-slate-800"
                        >
                          {dict.gramPanchayatLabel}
                        </label>
                        <select
                          id="rural-gp-select"
                          value={gramPanchayat}
                          onChange={(e) => {
                            const nextGp = e.target.value;
                            setGramPanchayat(nextGp);
                            const match = ruralLocations.find(
                              (l) => l.gramPanchayat === nextGp
                            );
                            if (match) applyLocationRecord(match);
                          }}
                          className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                        >
                          {ruralGps.map((gp) => (
                            <option key={gp} value={gp}>
                              {gp}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label
                          htmlFor="rural-village-select"
                          className="mb-1 block text-xs font-semibold text-slate-800"
                        >
                          {dict.villageLabel}
                        </label>
                        <select
                          id="rural-village-select"
                          value={selectedLocationId}
                          onChange={(e) => {
                            const found = ruralVillages.find(
                              (v) => v.id === e.target.value
                            );
                            if (found) applyLocationRecord(found);
                          }}
                          className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                        >
                          {ruralVillages.map((v) => (
                            <option key={v.id} value={v.id}>
                              {v.village} — {v.landmark}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="sm:col-span-2">
                        <label
                          htmlFor="rural-landmark-input"
                          className="mb-1 block text-xs font-semibold text-slate-800"
                        >
                          {dict.landmarkLabel}
                        </label>
                        <input
                          id="rural-landmark-input"
                          type="text"
                          value={landmark}
                          onChange={(e) => setLandmark(e.target.value)}
                          className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                        />
                      </div>
                    </div>
                  )}

                  {/* Optional GPS */}
                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={handleUseGps}
                      disabled={gpsLocating}
                      className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-60"
                    >
                      <Compass className="h-4 w-4 text-amber-600" aria-hidden="true" />
                      {gpsLocating ? dict.gpsLocating : dict.gpsButton}
                    </button>
                    {gpsStatus && (
                      <span className="text-xs text-slate-600" aria-live="polite">
                        {gpsStatus}
                      </span>
                    )}
                  </div>

                  {/* Interactive Pin Picker */}
                  <WardPinPicker
                    cityCode={cityCode}
                    areaType={areaType}
                    locations={locations}
                    selectedLocationId={selectedLocationId}
                    lat={lat}
                    lng={lng}
                    lang={lang}
                    heading={dict.pinPickerHeading}
                    helpText={dict.pinPickerHelp}
                    selectedLabel={dict.selectedPinLabel}
                    onSelectLocation={applyLocationRecord}
                    onCustomCoordinate={(nextLat, nextLng) => {
                      setLat(nextLat);
                      setLng(nextLng);
                    }}
                  />

                  {/* Privacy Toggle */}
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                    <label
                      htmlFor="citizen-privacy-toggle"
                      className="flex cursor-pointer items-start gap-3"
                    >
                      <input
                        id="citizen-privacy-toggle"
                        type="checkbox"
                        checked={isPrivate}
                        onChange={(e) => setIsPrivate(e.target.checked)}
                        className="mt-0.5 h-5 w-5 rounded border-slate-400 text-slate-900"
                      />
                      <span>
                        <span className="flex items-center gap-1.5 text-sm font-semibold text-slate-900">
                          <Lock className="h-4 w-4 text-slate-700" aria-hidden="true" />
                          {dict.privacyToggleTitle}
                        </span>
                        <span className="mt-0.5 block text-xs text-slate-600">
                          {dict.privacyToggleHelp}
                        </span>
                      </span>
                    </label>
                  </div>

                  <div className="flex items-center justify-between gap-3 pt-2">
                    <button
                      type="button"
                      onClick={() => setStep(1)}
                      className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-800 hover:bg-slate-50"
                    >
                      {dict.prevStep}
                    </button>
                    <button
                      type="button"
                      onClick={() => setStep(3)}
                      data-testid="step2-next-btn"
                      className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-slate-900 px-6 py-2.5 text-sm font-semibold text-white hover:bg-slate-800"
                    >
                      {dict.nextStep}
                    </button>
                  </div>
                </div>
              )}

              {/* STEP 3: Details & Submit */}
              {step === 3 && (
                <div className="space-y-4" data-testid="citizen-step-3">
                  <div>
                    <h2 className="text-lg font-bold text-slate-900">
                      {dict.step3Heading}
                    </h2>
                    <p className="text-sm text-slate-600">{dict.step3Subheading}</p>
                  </div>

                  <div>
                    <label
                      htmlFor="incident-title-input"
                      className="mb-1.5 block text-sm font-semibold text-slate-800"
                    >
                      {dict.titleFieldLabel}
                    </label>
                    <input
                      id="incident-title-input"
                      type="text"
                      required
                      value={
                        title ||
                        dict.categories.find((c) => c.id === selectedCategory)?.defaultTitle ||
                        ''
                      }
                      onChange={(e) => {
                        setTitleEdited(true);
                        setTitle(e.target.value);
                      }}
                      placeholder={dict.titleFieldPlaceholder}
                      className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900"
                    />
                  </div>

                  <div>
                    <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                      <label
                        htmlFor="incident-description-input"
                        className="text-sm font-semibold text-slate-800"
                      >
                        {dict.descriptionFieldLabel}
                      </label>

                      <div className="flex flex-wrap items-center gap-2">
                        {speechSupported ? (
                          <button
                            type="button"
                            onClick={handleToggleVoice}
                            data-testid="voice-toggle-btn"
                            className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold ${
                              isListening
                                ? 'border-red-400 bg-red-50 text-red-800'
                                : 'border-slate-300 bg-slate-50 text-slate-800 hover:bg-slate-100'
                            }`}
                          >
                            {isListening ? (
                              <MicOff className="h-3.5 w-3.5" aria-hidden="true" />
                            ) : (
                              <Mic className="h-3.5 w-3.5 text-amber-600" aria-hidden="true" />
                            )}
                            {isListening ? dict.voiceStop : dict.voiceStart}
                          </button>
                        ) : (
                          <span className="text-xs text-slate-500">
                            {dict.voiceUnsupported}
                          </span>
                        )}

                        {speechSupported && description.trim().length > 0 && !isListening && (
                          <button
                            type="button"
                            onClick={handleRerecordVoice}
                            data-testid="rerecord-voice-btn"
                            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                          >
                            <RotateCcw className="h-3.5 w-3.5 text-slate-600" aria-hidden="true" />
                            {dict.voiceRerecord}
                          </button>
                        )}

                        {description.length > 0 && (
                          <button
                            type="button"
                            onClick={handleClearDescription}
                            data-testid="clear-description-btn"
                            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-red-200 bg-white px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50"
                          >
                            <X className="h-3.5 w-3.5" aria-hidden="true" />
                            {dict.clearDescription}
                          </button>
                        )}
                      </div>
                    </div>

                    {isListening && (
                      <p className="mb-1.5 text-xs font-medium text-red-700" aria-live="polite">
                        {dict.voiceListening}
                      </p>
                    )}

                    <textarea
                      id="incident-description-input"
                      rows={4}
                      required
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      placeholder={dict.descriptionFieldPlaceholder}
                      className="w-full rounded-xl border border-slate-300 bg-white p-3.5 text-sm text-slate-900"
                    />
                  </div>

                  {/* Localized Photo Upload <= 2 MB (hides native English "Choose File / No file chosen") */}
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                    <p className="mb-1 flex items-center gap-2 text-sm font-semibold text-slate-800">
                      <Camera className="h-4 w-4 text-teal-700" aria-hidden="true" />
                      {dict.photoLabel}
                    </p>
                    <p className="mb-2.5 text-xs text-slate-600">{dict.photoHint}</p>
                    <label
                      htmlFor="incident-photo-input"
                      className="flex min-h-[48px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl border-2 border-dashed border-slate-300 bg-white px-4 py-3 text-xs font-bold text-slate-800 transition hover:border-teal-600 hover:bg-teal-50/50"
                    >
                      <Camera className="h-4 w-4 text-teal-700" aria-hidden="true" />
                      <span>{dict.photoChooseButton}</span>
                      <input
                        id="incident-photo-input"
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        onChange={handlePhotoChange}
                        className="sr-only"
                      />
                    </label>
                    {photoError && (
                      <p role="alert" className="mt-2 text-xs font-medium text-red-700">
                        {photoError}
                      </p>
                    )}
                    {photoDataUrl && (
                      <div className="mt-3 flex items-center gap-3">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={photoDataUrl}
                          alt="Selected problem preview"
                          className="h-20 w-24 rounded-lg border border-slate-300 object-cover"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            setPhotoDataUrl(undefined);
                            setPhotoMime(undefined);
                          }}
                          className="inline-flex min-h-[44px] items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100"
                        >
                          <X className="h-3.5 w-3.5" aria-hidden="true" />
                          {dict.photoRemove}
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Optional Contact */}
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <label
                        htmlFor="reporter-name-input"
                        className="mb-1.5 block text-sm font-semibold text-slate-800"
                      >
                        {dict.reporterNameLabel}
                      </label>
                      <input
                        id="reporter-name-input"
                        type="text"
                        autoComplete="name"
                        value={reporterName}
                        onChange={(e) => setReporterName(e.target.value)}
                        placeholder={dict.reporterNamePlaceholder}
                        className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="reporter-phone-input"
                        className="mb-1.5 block text-sm font-semibold text-slate-800"
                      >
                        {dict.reporterPhoneLabel}
                      </label>
                      <input
                        id="reporter-phone-input"
                        type="tel"
                        autoComplete="tel"
                        value={reporterPhone}
                        onChange={(e) => setReporterPhone(e.target.value)}
                        placeholder={dict.reporterPhonePlaceholder}
                        className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900"
                      />
                    </div>
                  </div>

                  {formError && (
                    <div
                      role="alert"
                      data-testid="citizen-form-error"
                      className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
                    >
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>{formError}</span>
                    </div>
                  )}

                  <div className="flex items-center justify-between gap-3 pt-2">
                    <button
                      type="button"
                      onClick={() => setStep(2)}
                      className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-800 hover:bg-slate-50"
                    >
                      {dict.prevStep}
                    </button>
                    <button
                      type="submit"
                      disabled={submitting}
                      data-testid="submit-report-btn"
                      className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-amber-500 px-6 py-2.5 text-sm font-bold text-slate-950 shadow-xs hover:bg-amber-400 disabled:opacity-60"
                    >
                      {submitting ? dict.submittingReport : dict.submitReport}
                    </button>
                  </div>
                </div>
              )}
            </form>
          </section>
        )}

        {/* Public Reference Lookup */}
        <StatusLookupDrawer
          dict={dict}
          initialRef={submittedResult?.referenceCode ?? ''}
        />
      </main>

      <footer className="mx-auto max-w-4xl px-4 py-6 text-center text-xs text-slate-500">
        NagarPulse UP · Uttar Pradesh Civic Reporting Demo
      </footer>
    </div>
  );
}
