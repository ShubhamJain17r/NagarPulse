'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import {
  FileText,
  LayoutDashboard,
  LogOut,
  Map as MapIcon,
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
      className="flex h-[440px] w-full items-center justify-center rounded-2xl border border-slate-300 bg-slate-900 text-sm text-slate-300"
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
      return <LayoutDashboard className="h-4 w-4" aria-hidden="true" />;
    case 'reports':
      return <FileText className="h-4 w-4" aria-hidden="true" />;
    case 'map':
      return <MapIcon className="h-4 w-4" aria-hidden="true" />;
    case 'vehicles':
      return <Truck className="h-4 w-4" aria-hidden="true" />;
    case 'optimization':
      return <Route className="h-4 w-4" aria-hidden="true" />;
  }
}

export function DashboardClient() {
  const [authChecked, setAuthChecked] = useState(false);
  const [operator, setOperator] = useState<OperatorUser | null>(null);
  const [cityCode, setCityCode] = useState<CityCode | 'ALL'>('LKO');
  const [activeTab, setActiveTab] = useState<DashboardTabId>('overview');

  const [state, setState] = useState<MunicipalStateDto | null>(null);
  const [loadingState, setLoadingState] = useState(false);
  const [sseConnected, setSseConnected] = useState(false);
  const [simTickMs, setSimTickMs] = useState<number>(0);

  const cityCodeRef = useRef<CityCode | 'ALL'>(cityCode);
  const requestSeqRef = useRef<number>(0);
  const activeFetchAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    cityCodeRef.current = cityCode;
  }, [cityCode]);

  // Check operator session on mount with a 6s abort timeout so navigation from /report never stalls
  useEffect(() => {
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
    async (targetCity?: CityCode | 'ALL', showSpinner = true) => {
      const requestedCity = targetCity ?? cityCodeRef.current;
      const seq = ++requestSeqRef.current;

      activeFetchAbortRef.current?.abort();
      const controller = new AbortController();
      activeFetchAbortRef.current = controller;

      if (showSpinner) {
        setLoadingState(true);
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
          setState(data);
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
      } finally {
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
          setState(data);
        }
      })
      .catch(() => undefined)
      .finally(() => {
        if (seq === requestSeqRef.current) {
          setLoadingState(false);
        }
      });

    return () => {
      controller.abort();
    };
  }, [operator, cityCode]);

  // Live SSE subscription when authenticated (independent of cityCode to avoid reconnect churn)
  useEffect(() => {
    if (!operator) return;
    const eventSource = new EventSource('/api/stream');

    const handleRefreshEvent = () => {
      void fetchState(cityCodeRef.current);
    };

    eventSource.addEventListener('connected', () => {
      setSseConnected(true);
    });
    eventSource.addEventListener('heartbeat', () => {
      setSseConnected(true);
    });
    eventSource.addEventListener('incident_created', handleRefreshEvent);
    eventSource.addEventListener('incident_verified', handleRefreshEvent);
    eventSource.addEventListener('incident_resolved', handleRefreshEvent);
    eventSource.addEventListener('dispatch_optimized', handleRefreshEvent);
    eventSource.addEventListener('dispatch_reset', handleRefreshEvent);
    eventSource.onerror = () => {
      setSseConnected(false);
    };

    return () => {
      eventSource.close();
      setSseConnected(false);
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
    const startMs = new Date(dispatch.simulationStartedAt).getTime();
    const effectiveNowMs = simTickMs > 0 ? simTickMs : startMs;
    return computeSimulationSnapshot(dispatch.routes, startMs, effectiveNowMs);
  }, [state?.latestDispatch, simTickMs]);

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

  return (
    <div className="min-h-screen bg-slate-100 text-slate-900">
      {/* Top Municipal Command Header */}
      <header className="border-b border-slate-800 bg-slate-950 text-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="flex flex-wrap items-center gap-3">
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500 text-sm font-black text-slate-950">
              NP
            </span>
            <div>
              <h1 className="text-base font-extrabold tracking-tight sm:text-lg">
                NagarPulse UP — Municipal Command
              </h1>
              <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px]">
                <span
                  data-testid="demo-data-badge"
                  className="rounded-full border border-amber-400/50 bg-amber-500/15 px-2 py-0.5 font-bold text-amber-300"
                >
                  DEMO DATA
                </span>
                <span
                  data-testid="simulated-fleet-badge"
                  className="rounded-full border border-cyan-400/50 bg-cyan-500/15 px-2 py-0.5 font-bold text-cyan-200"
                >
                  SIMULATED FLEET
                </span>
                <span
                  data-testid="sse-status-indicator"
                  className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-semibold ${
                    sseConnected
                      ? 'bg-emerald-900/70 text-emerald-200'
                      : 'bg-slate-800 text-slate-300'
                  }`}
                >
                  <Radio className="h-3 w-3" aria-hidden="true" />
                  {sseConnected ? 'SSE Live' : 'SSE Connecting'}
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div>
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
                className="min-h-[44px] rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-semibold text-white"
              >
                <option value="LKO">Lucknow (LKO)</option>
                <option value="VNS">Varanasi (VNS)</option>
                <option value="KNU">Kanpur (KNU)</option>
                <option value="ALL">All UP Cities</option>
              </select>
            </div>

            <span
              data-testid="operator-role-badge"
              className="rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-200"
            >
              {operator.username} ({operator.role})
            </span>

            <Link
              href="/report"
              className="inline-flex min-h-[44px] items-center rounded-xl border border-amber-400/50 bg-amber-500/10 px-3 py-2 text-xs font-semibold text-amber-200 hover:bg-amber-500/20"
            >
              Citizen PWA (/report)
            </Link>

            <button
              type="button"
              onClick={handleLogout}
              data-testid="logout-btn"
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-800"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              Sign Out
            </button>
          </div>
        </div>

        {/* Accessible 5-Tab Bar */}
        <nav aria-label="Dashboard sections" className="mx-auto max-w-7xl px-4">
          <div
            role="tablist"
            className="flex gap-1 overflow-x-auto pb-2"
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
                  className={`inline-flex min-h-[44px] shrink-0 items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition ${
                    selected
                      ? 'bg-amber-500 text-slate-950'
                      : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                  }`}
                >
                  <TabIcon id={tab.id} />
                  {tab.label}
                </button>
              );
            })}
          </div>
        </nav>
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-7xl px-4 py-6">
        {!state ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-600">
            {loadingState ? 'Loading municipal state...' : 'Initializing dashboard...'}
          </div>
        ) : (
          <div className={loadingState ? 'opacity-70 transition-opacity' : ''}>
            {loadingState && (
              <div
                role="status"
                aria-live="polite"
                className="mb-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-900"
              >
                Updating data for {cityCode === 'ALL' ? 'All UP Cities' : cityCode}...
              </div>
            )}
            {activeTab === 'overview' && (
              <div
                id="panel-overview"
                role="tabpanel"
                aria-labelledby="tab-overview"
              >
                <OverviewTab
                  stats={state.stats}
                  clusters={state.clusters}
                  auditLogs={state.auditLogs}
                />
              </div>
            )}

            {activeTab === 'reports' && (
              <div
                id="panel-reports"
                role="tabpanel"
                aria-labelledby="tab-reports"
              >
                <ReportsTab
                  incidents={state.incidents}
                  onRefreshState={() => fetchState(cityCode)}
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
              <div
                id="panel-vehicles"
                role="tabpanel"
                aria-labelledby="tab-vehicles"
              >
                <VehiclesTab
                  vehicles={state.vehicles}
                  simulationFrame={simulationFrame}
                />
              </div>
            )}

            {activeTab === 'optimization' && (
              <div
                id="panel-optimization"
                role="tabpanel"
                aria-labelledby="tab-optimization"
              >
                <OptimizationTab
                  cityCode={cityCode}
                  operatorRole={operator.role}
                  dispatch={state.latestDispatch}
                  onRefreshState={() => fetchState(cityCode)}
                />
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
