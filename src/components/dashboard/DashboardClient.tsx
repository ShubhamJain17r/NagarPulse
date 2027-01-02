'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import type { MunicipalStateDto } from '@/db/repository';
import { computeSimulationSnapshot } from '@/engine/simulation/fleet';
import type { CityCode, SimulationFrame } from '@/engine/types';
import type { OperatorUser } from '@/lib/auth';
import { LoginGate } from './LoginGate';
import { OptimizationTab } from './OptimizationTab';
import { OverviewTab } from './OverviewTab';
import { ReportsTab } from './ReportsTab';
import { VehiclesTab } from './VehiclesTab';

const MapPanel = dynamic(() => import('./MapPanel'), {
  ssr: false,
  loading: () => (
    <div
      data-testid="map-canvas-container"
      className="flex h-[480px] w-full items-center justify-center rounded-lg border border-zinc-200 bg-zinc-100 text-sm text-zinc-500"
    >
      Loading map...
    </div>
  ),
});

type DashboardTabId = 'overview' | 'reports' | 'map' | 'vehicles' | 'optimization';

const TABS: Array<{ id: DashboardTabId; label: string }> = [
  { id: 'overview', label: 'Overview' },
  { id: 'reports', label: 'Reports' },
  { id: 'map', label: 'Map' },
  { id: 'vehicles', label: 'Vehicles' },
  { id: 'optimization', label: 'Route Optimization' },
];

export function DashboardClient() {
  const [authChecked, setAuthChecked] = useState(false);
  const [operator, setOperator] = useState<OperatorUser | null>(null);
  const [cityCode, setCityCode] = useState<CityCode | 'ALL'>('LKO');
  const [activeTab, setActiveTab] = useState<DashboardTabId>('overview');

  const [state, setState] = useState<MunicipalStateDto | null>(null);
  const [loadingState, setLoadingState] = useState(false);
  const [syncMode, setSyncMode] = useState<'live' | 'polling' | 'connecting'>('connecting');

  // Replayable live fleet simulation state
  const [simTickMs, setSimTickMs] = useState<number>(() => Date.now());
  const [simLoop, setSimLoop] = useState<boolean>(true);
  const [simSpeed, setSimSpeed] = useState<1 | 5 | 10>(5);
  const [simReplayEpochMs, setSimReplayEpochMs] = useState<number | null>(null);

  const cityCodeRef = useRef<CityCode | 'ALL'>(cityCode);
  const syncModeRef = useRef<'live' | 'polling' | 'connecting'>(syncMode);
  const requestSeqRef = useRef<number>(0);
  const activeFetchAbortRef = useRef<AbortController | null>(null);
  const lastStateFetchAtRef = useRef<number>(0);
  const inFlightCityRef = useRef<CityCode | 'ALL' | null>(null);
  const sessionCheckedRef = useRef<boolean>(false);

  useEffect(() => {
    cityCodeRef.current = cityCode;
  }, [cityCode]);

  useEffect(() => {
    syncModeRef.current = syncMode;
  }, [syncMode]);

  // Check operator session once on mount with 6s timeout
  useEffect(() => {
    if (sessionCheckedRef.current) return;
    sessionCheckedRef.current = true;
    let cancelled = false;
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 6000);

    fetch('/api/auth/session', { cache: 'no-store', signal: controller.signal })
      .then((res) => (res.ok ? res.json() : { authenticated: false }))
      .then((data: { authenticated?: boolean; operator?: OperatorUser | null }) => {
        if (cancelled) return;
        if (data.authenticated && data.operator) {
          setOperator(data.operator);
        } else {
          setOperator(null);
        }
        setAuthChecked(true);
      })
      .catch(() => {
        if (!cancelled) {
          setOperator(null);
          setAuthChecked(true);
        }
      })
      .finally(() => {
        window.clearTimeout(timer);
      });

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      controller.abort();
    };
  }, []);

  const fetchState = useCallback(
    async (
      targetCity?: CityCode | 'ALL',
      options: { showSpinner?: boolean; force?: boolean } = {}
    ) => {
      const requestedCity = targetCity ?? cityCodeRef.current;
      const { showSpinner = true, force = true } = options;

      // Deduplicate identical in-flight requests or immediate post-mutation SSE echoes
      if (!force && inFlightCityRef.current === requestedCity) return;
      if (!force && Date.now() - lastStateFetchAtRef.current < 1500) return;

      const seq = ++requestSeqRef.current;
      inFlightCityRef.current = requestedCity;

      activeFetchAbortRef.current?.abort();
      const controller = new AbortController();
      activeFetchAbortRef.current = controller;

      if (showSpinner) {
        queueMicrotask(() => {
          if (seq === requestSeqRef.current) setLoadingState(true);
        });
      }
      try {
        const res = await fetch(
          `/api/state?city=${encodeURIComponent(requestedCity)}`,
          { cache: 'no-store', signal: controller.signal }
        );
        if (seq !== requestSeqRef.current) return;
        if (res.status === 401) {
          setOperator(null);
          setState(null);
          return;
        }
        if (res.ok) {
          const data = (await res.json()) as MunicipalStateDto;
          if (seq !== requestSeqRef.current) return;
          lastStateFetchAtRef.current = Date.now();
          setState(data);
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
      } finally {
        if (inFlightCityRef.current === requestedCity) {
          inFlightCityRef.current = null;
        }
        if (seq === requestSeqRef.current) {
          setLoadingState(false);
        }
      }
    },
    []
  );

  // Fetch municipal state whenever operator or city filter changes
  useEffect(() => {
    if (!operator) return;
    const requestedCity = cityCode;
    const seq = ++requestSeqRef.current;
    inFlightCityRef.current = requestedCity;
    activeFetchAbortRef.current?.abort();
    const controller = new AbortController();
    activeFetchAbortRef.current = controller;

    fetch(`/api/state?city=${encodeURIComponent(requestedCity)}`, {
      cache: 'no-store',
      signal: controller.signal,
    })
      .then(async (res) => {
        if (seq !== requestSeqRef.current) return;
        if (res.status === 401) {
          setOperator(null);
          setState(null);
          return;
        }
        if (res.ok) {
          const data = (await res.json()) as MunicipalStateDto;
          if (seq !== requestSeqRef.current) return;
          lastStateFetchAtRef.current = Date.now();
          setState(data);
        }
      })
      .catch(() => undefined)
      .finally(() => {
        if (inFlightCityRef.current === requestedCity) {
          inFlightCityRef.current = null;
        }
        if (seq === requestSeqRef.current) {
          setLoadingState(false);
        }
      });

    return () => {
      controller.abort();
    };
  }, [operator, cityCode]);

  // Resilient SSE subscription with clean server rotation + silent polling fallback
  useEffect(() => {
    if (!operator) return;
    let disposed = false;
    let sseErrored = false;
    let eventSource: EventSource | null = null;
    let reconnectTimer: number | undefined;

    const handleRefreshEvent = () => {
      void fetchState(cityCodeRef.current, { showSpinner: false, force: false });
    };

    const connectSse = () => {
      if (disposed || sseErrored) return;
      eventSource?.close();
      eventSource = new EventSource('/api/stream');

      eventSource.addEventListener('connected', () => {
        if (!disposed) setSyncMode('live');
      });
      eventSource.addEventListener('heartbeat', () => {
        if (!disposed) setSyncMode('live');
      });
      eventSource.addEventListener('rotate', () => {
        eventSource?.close();
        if (!disposed && !sseErrored) {
          reconnectTimer = window.setTimeout(connectSse, 800);
        }
      });
      eventSource.addEventListener('incident_created', handleRefreshEvent);
      eventSource.addEventListener('incident_verified', handleRefreshEvent);
      eventSource.addEventListener('incident_resolved', handleRefreshEvent);
      eventSource.addEventListener('dispatch_optimized', handleRefreshEvent);
      eventSource.addEventListener('dispatch_reset', handleRefreshEvent);
      eventSource.onerror = () => {
        sseErrored = true;
        eventSource?.close();
        eventSource = null;
        if (reconnectTimer !== undefined) {
          window.clearTimeout(reconnectTimer);
          reconnectTimer = undefined;
        }
        if (!disposed) setSyncMode('polling');
      };
    };

    connectSse();

    const fallbackPollTimer = window.setInterval(() => {
      if (disposed || syncModeRef.current !== 'polling') return;
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') {
        return;
      }
      void fetchState(cityCodeRef.current, { showSpinner: false, force: false });
    }, 20_000);

    return () => {
      disposed = true;
      if (reconnectTimer !== undefined) window.clearTimeout(reconnectTimer);
      window.clearInterval(fallbackPollTimer);
      eventSource?.close();
      setSyncMode('connecting');
    };
  }, [operator, fetchState]);

  // 1s simulation tick for live fleet coordinates
  useEffect(() => {
    if (!operator || !state?.latestDispatch) return;
    const timer = window.setInterval(() => {
      setSimTickMs(Date.now());
    }, 1000);
    return () => window.clearInterval(timer);
  }, [operator, state?.latestDispatch]);

  const simulationFrame: SimulationFrame | null = useMemo(() => {
    const dispatch = state?.latestDispatch;
    if (!dispatch) return null;
    const startMs =
      simReplayEpochMs ?? new Date(dispatch.simulationStartedAt).getTime();
    return computeSimulationSnapshot(
      dispatch.routes,
      startMs,
      simTickMs,
      undefined,
      { loop: simLoop, speedMultiplier: simSpeed }
    );
  }, [state?.latestDispatch, simReplayEpochMs, simTickMs, simLoop, simSpeed]);

  const handleLogout = () => {
    activeFetchAbortRef.current?.abort();
    setOperator(null);
    setState(null);
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 3000);
    void fetch('/api/auth/logout', {
      method: 'POST',
      keepalive: true,
      signal: controller.signal,
    })
      .catch(() => undefined)
      .finally(() => window.clearTimeout(timer));
  };

  if (!authChecked) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#f7f7f5] text-sm text-zinc-500">
        Checking session...
      </div>
    );
  }

  if (!operator) {
    return (
      <LoginGate
        onSuccess={(signedInOperator) => {
          setOperator(signedInOperator);
        }}
      />
    );
  }

  return (
    <div className="flex min-h-screen flex-col bg-[#f7f7f5] text-zinc-900">
      {/* Slim Two-Row Neutral Header */}
      <header className="sticky top-0 z-30 border-b border-zinc-200 bg-white">
        <div className="mx-auto max-w-[1320px] px-4 sm:px-6">
          {/* Utility Row */}
          <div className="flex min-h-[52px] flex-wrap items-center justify-between gap-3 py-2">
            <div className="flex items-center gap-3 min-w-0">
              <div className="flex items-center gap-2">
                <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-zinc-300 bg-white text-[11px] font-bold tracking-tight text-zinc-900">
                  NP
                </span>
                <span className="truncate text-sm font-semibold tracking-tight text-zinc-900">
                  NagarPulse UP
                </span>
              </div>

              <span className="hidden h-4 w-px bg-zinc-200 sm:inline-block" aria-hidden="true" />

              <label htmlFor="dashboard-city-filter" className="sr-only">
                Filter by city
              </label>
              <select
                id="dashboard-city-filter"
                data-testid="city-filter-select"
                value={cityCode}
                onChange={(e) => {
                  setLoadingState(true);
                  setCityCode(e.target.value as CityCode | 'ALL');
                }}
                className="min-h-[34px] rounded-md border border-zinc-300 bg-white px-2.5 text-xs font-medium text-zinc-800 hover:border-zinc-400"
              >
                <option value="LKO">Lucknow (LKO)</option>
                <option value="VNS">Varanasi (VNS)</option>
                <option value="KNU">Kanpur (KNU)</option>
                <option value="ALL">All UP Cities</option>
              </select>

              {loadingState && (
                <span
                  role="status"
                  aria-live="polite"
                  className="text-xs text-zinc-500"
                >
                  Updating...
                </span>
              )}
            </div>

            <div className="flex items-center gap-3 text-xs">
              <span
                data-testid="operator-role-badge"
                className="text-zinc-500"
              >
                {operator.username} ({operator.role})
              </span>

              <Link
                href="/report"
                className="hidden text-zinc-500 hover:text-zinc-900 sm:inline"
              >
                Citizen Portal
              </Link>

              <button
                type="button"
                onClick={handleLogout}
                data-testid="logout-btn"
                className="inline-flex min-h-[34px] items-center rounded-md border border-zinc-300 bg-white px-2.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 hover:text-zinc-900"
              >
                Sign out
              </button>
            </div>
          </div>

          {/* Text-Only Underline Navigation Tabs (single DOM instance per tab) */}
          <nav aria-label="Dashboard sections" className="-mb-px">
            <div
              role="tablist"
              className="flex flex-row gap-5 overflow-x-auto"
            >
              {TABS.map((tab) => {
                const selected = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    id={`tab-${tab.id}`}
                    role="tab"
                    type="button"
                    aria-selected={selected}
                    aria-controls={`panel-${tab.id}`}
                    data-testid={`dashboard-tab-${tab.id}`}
                    onClick={() => setActiveTab(tab.id)}
                    className={`shrink-0 border-b-2 pb-2.5 pt-1 text-xs font-medium transition-colors whitespace-nowrap ${
                      selected
                        ? 'border-zinc-900 text-zinc-900'
                        : 'border-transparent text-zinc-500 hover:border-zinc-300 hover:text-zinc-800'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>
          </nav>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto w-full max-w-[1320px] flex-1 px-4 py-6 sm:px-6">
        {!state ? (
          <div className="rounded-lg border border-zinc-200 bg-white p-10 text-center text-sm text-zinc-500">
            {loadingState ? 'Loading municipal state...' : 'Initializing...'}
          </div>
        ) : (
          <div className={loadingState ? 'opacity-70 transition-opacity' : ''}>
            {activeTab === 'overview' && (
              <div id="panel-overview" role="tabpanel" aria-labelledby="tab-overview">
                <OverviewTab
                  stats={state.stats}
                  clusters={state.clusters}
                  incidents={state.incidents}
                  auditLogs={state.auditLogs}
                />
              </div>
            )}

            {activeTab === 'reports' && (
              <div id="panel-reports" role="tabpanel" aria-labelledby="tab-reports">
                <ReportsTab
                  incidents={state.incidents}
                  onRefreshState={() => fetchState(cityCode, { showSpinner: false, force: true })}
                />
              </div>
            )}

            {activeTab === 'map' && (
              <div id="panel-map" role="tabpanel" aria-labelledby="tab-map">
                <MapPanel
                  cityCode={cityCode}
                  clusters={state.clusters}
                  incidents={state.incidents}
                  dispatch={state.latestDispatch}
                  simulationFrame={simulationFrame}
                />
              </div>
            )}

            {activeTab === 'vehicles' && (
              <div id="panel-vehicles" role="tabpanel" aria-labelledby="tab-vehicles">
                <VehiclesTab
                  vehicles={state.vehicles}
                  simulationFrame={simulationFrame}
                  simLoop={simLoop}
                  simSpeed={simSpeed}
                  onToggleLoop={() => setSimLoop((prev) => !prev)}
                  onChangeSpeed={(spd) => setSimSpeed(spd)}
                  onReplay={() => {
                    const now = Date.now();
                    setSimReplayEpochMs(now);
                    setSimTickMs(now);
                  }}
                  onFocusMap={() => setActiveTab('map')}
                />
              </div>
            )}

            {activeTab === 'optimization' && (
              <div id="panel-optimization" role="tabpanel" aria-labelledby="tab-optimization">
                <OptimizationTab
                  cityCode={cityCode}
                  operatorRole={operator.role}
                  dispatch={state.latestDispatch}
                  vehicles={state.vehicles}
                  onRefreshState={() => fetchState(cityCode, { showSpinner: false, force: true })}
                />
              </div>
            )}
          </div>
        )}
      </main>

      {/* Quiet Environment Disclosure Footer */}
      <footer className="border-t border-zinc-200 bg-[#f7f7f5] px-4 py-2.5 text-[11px] text-zinc-500 sm:px-6">
        <div className="mx-auto flex max-w-[1320px] flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span data-testid="demo-data-badge">DEMO DATA</span>
            <span aria-hidden="true">·</span>
            <span data-testid="simulated-fleet-badge">SIMULATED FLEET</span>
            <span aria-hidden="true">·</span>
            <span
              data-testid="sse-status-indicator"
              className="inline-flex items-center gap-1.5"
            >
              <span
                aria-hidden="true"
                className={`h-1.5 w-1.5 rounded-full ${
                  syncMode === 'live'
                    ? 'bg-emerald-600'
                    : syncMode === 'polling'
                      ? 'bg-sky-600'
                      : 'bg-zinc-400'
                }`}
              />
              {syncMode === 'live'
                ? 'Live'
                : syncMode === 'polling'
                  ? 'Auto-sync'
                  : 'Connecting'}
            </span>
          </div>
          <Link href="/report" className="sm:hidden hover:text-zinc-900">
            Citizen Portal
          </Link>
        </div>
      </footer>
    </div>
  );
}
