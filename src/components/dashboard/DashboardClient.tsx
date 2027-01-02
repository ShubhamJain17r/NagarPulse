'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import {
  FileText,
  LayoutDashboard,
  LogOut,
  Map as MapIcon,
  PanelLeftClose,
  PanelLeftOpen,
  Radio,
  Route,
  Truck,
} from 'lucide-react';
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
      className="flex h-[480px] w-full items-center justify-center rounded-2xl border border-slate-300 bg-slate-900 text-sm text-slate-300"
    >
      Loading Uttar Pradesh GIS Map...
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

function TabIcon({ id }: { id: DashboardTabId }) {
  switch (id) {
    case 'overview':
      return <LayoutDashboard className="h-4 w-4 shrink-0" aria-hidden="true" />;
    case 'reports':
      return <FileText className="h-4 w-4 shrink-0" aria-hidden="true" />;
    case 'map':
      return <MapIcon className="h-4 w-4 shrink-0" aria-hidden="true" />;
    case 'vehicles':
      return <Truck className="h-4 w-4 shrink-0" aria-hidden="true" />;
    case 'optimization':
      return <Route className="h-4 w-4 shrink-0" aria-hidden="true" />;
  }
}

export function DashboardClient() {
  const [authChecked, setAuthChecked] = useState(false);
  const [operator, setOperator] = useState<OperatorUser | null>(null);
  const [cityCode, setCityCode] = useState<CityCode | 'ALL'>('LKO');
  const [activeTab, setActiveTab] = useState<DashboardTabId>('overview');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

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
        // Server gracefully rotated stream before HTTP/2 timeout — reconnect quietly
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
        // Stop endless browser auto-reconnect loops (prevents ERR_HTTP2_PING_FAILED noise on serverless)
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

    // Gentle background poll only while SSE is in polling fallback and tab is visible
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
      <div className="flex min-h-screen items-center justify-center bg-slate-950 text-sm font-semibold text-slate-200">
        Checking operator session...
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

  const activeTabLabel = TABS.find((t) => t.id === activeTab)?.label ?? 'Overview';

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-[#f3f6f9] text-slate-900">
      {/* Unified Responsive Navigation Shell: Left Dark-Navy Sidebar on lg+, Horizontal Bar on < lg */}
      <aside
        className={`bg-[#0b1628] text-slate-200 shrink-0 flex flex-col border-b border-slate-800 lg:border-b-0 lg:border-r lg:sticky lg:top-0 lg:h-screen transition-[width] duration-200 ${
          sidebarCollapsed ? 'lg:w-[72px]' : 'lg:w-[244px]'
        }`}
      >
        {/* Brand Row */}
        <div
          className={`flex h-16 items-center border-b border-white/10 px-4 ${
            sidebarCollapsed ? 'lg:justify-center lg:px-2' : 'justify-between'
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-500 text-sm font-black text-slate-950 shadow-sm">
              NP
            </span>
            <div className={`min-w-0 ${sidebarCollapsed ? 'lg:hidden' : ''}`}>
              <p className="truncate text-sm font-extrabold tracking-tight text-white">
                NagarPulse UP
              </p>
              <p className="truncate text-[10px] font-medium text-teal-300">
                Municipal Command
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setSidebarCollapsed((v) => !v)}
            aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="hidden lg:inline-flex rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white"
          >
            {sidebarCollapsed ? (
              <PanelLeftOpen className="h-4 w-4" aria-hidden="true" />
            ) : (
              <PanelLeftClose className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
        </div>

        {/* Single Accessible Tab List (vertical on lg+, horizontal scroll on < lg -> zero duplicate testids!) */}
        <nav aria-label="Dashboard sections" className="lg:flex-1 lg:overflow-y-auto px-3 py-2 lg:py-4">
          <div
            role="tablist"
            className="flex flex-row gap-1 overflow-x-auto lg:flex-col lg:overflow-x-visible"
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
                  title={sidebarCollapsed ? tab.label : undefined}
                  onClick={() => setActiveTab(tab.id)}
                  className={`relative inline-flex min-h-[42px] shrink-0 items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-semibold transition ${
                    sidebarCollapsed ? 'lg:justify-center lg:px-0' : ''
                  } ${
                    selected
                      ? 'bg-teal-500/20 text-white'
                      : 'text-slate-300 hover:bg-white/[0.06] hover:text-white'
                  }`}
                >
                  {selected && (
                    <span
                      aria-hidden="true"
                      className="hidden lg:block absolute left-0 top-1.5 bottom-1.5 w-[3px] rounded-r bg-teal-400"
                    />
                  )}
                  <TabIcon id={tab.id} />
                  <span className={`truncate ${sidebarCollapsed ? 'lg:hidden' : ''}`}>
                    {tab.label}
                  </span>
                </button>
              );
            })}
          </div>
        </nav>

        {/* Bottom Sidebar Portal Link (Desktop) */}
        <div
          className={`hidden lg:flex flex-col gap-2 border-t border-white/10 p-3 ${
            sidebarCollapsed ? 'items-center' : ''
          }`}
        >
          <Link
            href="/report"
            className={`inline-flex min-h-[40px] items-center justify-center gap-2 rounded-lg border border-amber-400/40 bg-amber-500/10 px-3 py-1.5 text-xs font-semibold text-amber-200 hover:bg-amber-500/20 ${
              sidebarCollapsed ? 'w-10 px-0' : 'w-full'
            }`}
            title="Citizen PWA (/report)"
          >
            <span className={sidebarCollapsed ? 'text-[10px]' : ''}>
              {sidebarCollapsed ? 'PWA' : 'Citizen PWA (/report)'}
            </span>
          </Link>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Compact Top Command Bar */}
        <header className="sticky top-0 z-30 border-b border-slate-200/90 bg-white/95 backdrop-blur-sm px-4 py-2.5 sm:px-6">
          <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5 min-w-0">
              <h1 className="text-sm font-extrabold tracking-tight text-slate-900 sm:text-base">
                {activeTabLabel}
              </h1>
              <span
                data-testid="demo-data-badge"
                className="rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-900"
              >
                DEMO DATA
              </span>
              <span
                data-testid="simulated-fleet-badge"
                className="rounded-full border border-cyan-300 bg-cyan-50 px-2 py-0.5 text-[10px] font-bold text-cyan-900"
              >
                SIMULATED FLEET
              </span>
              <span
                data-testid="sse-status-indicator"
                className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                  syncMode === 'live'
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                    : syncMode === 'polling'
                      ? 'border-sky-200 bg-sky-50 text-sky-800'
                      : 'border-slate-200 bg-slate-100 text-slate-600'
                }`}
              >
                <Radio className="h-3 w-3" aria-hidden="true" />
                {syncMode === 'live'
                  ? 'SSE Live'
                  : syncMode === 'polling'
                    ? 'Auto-Poll Sync'
                    : 'SSE Connecting'}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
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
                className="min-h-[38px] rounded-lg border border-slate-300 bg-slate-50 px-2.5 text-xs font-semibold text-slate-900"
              >
                <option value="LKO">Lucknow (LKO)</option>
                <option value="VNS">Varanasi (VNS)</option>
                <option value="KNU">Kanpur (KNU)</option>
                <option value="ALL">All UP Cities</option>
              </select>

              <span
                data-testid="operator-role-badge"
                className="rounded-lg border border-slate-200 bg-slate-100 px-2.5 py-2 text-xs font-semibold text-slate-800"
              >
                {operator.username} ({operator.role})
              </span>

              <Link
                href="/report"
                className="lg:hidden inline-flex min-h-[38px] items-center rounded-lg border border-amber-300 bg-amber-50 px-2.5 text-xs font-semibold text-amber-900"
              >
                /report
              </Link>

              <button
                type="button"
                onClick={handleLogout}
                data-testid="logout-btn"
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-semibold text-slate-800 hover:bg-slate-100"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                Sign Out
              </button>
            </div>
          </div>
        </header>

        {/* Main Workspace */}
        <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-5 sm:px-6">
          {!state ? (
            <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-600 shadow-xs">
              {loadingState ? 'Loading municipal state...' : 'Initializing dashboard...'}
            </div>
          ) : (
            <div className={loadingState ? 'opacity-75 transition-opacity' : ''}>
              {loadingState && (
                <div
                  role="status"
                  aria-live="polite"
                  className="mb-3 rounded-lg border border-teal-200 bg-teal-50 px-3 py-1.5 text-xs font-semibold text-teal-900"
                >
                  Updating data for {cityCode === 'ALL' ? 'All UP Cities' : cityCode}...
                </div>
              )}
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
      </div>
    </div>
  );
}
