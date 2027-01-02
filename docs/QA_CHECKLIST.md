# QA Verification Checklist (`QA_CHECKLIST.md`) — NagarPulse UP

All automated, database, API security, and browser end-to-end checks below were executed directly against the repository codebase on branch `develop` / `docs/final-qa-sync` (post-Gate 2 repairs & regression suite) using zero external credentials (embedded PGlite, local bilingual triage fallback, UP circuity routing fallback, and SwiftShader software WebGL).

---

## 1. Static Analysis, Build & CLI Verification

| Check | Command | Outcome | Verified Details |
| :--- | :--- | :--- | :--- |
| **v1.1.0 Quality Gate (`develop`)** | `tsc --noEmit`, `eslint .`, `vitest run`, `next build`, `playwright test` | **PASS (0 errors)** | `7/7` Vitest files (**71/71 tests**), `10/10` Playwright E2E (isolated PGlite, offline map & OSRM flags) |
| ESLint Check | `npm run lint` | **PASS (0 errors)** | `eslint .` (`public/maplibre-gl-worker.mjs` excluded as vendor runtime worker) |
| Next.js Production Build | `npm run build` | **PASS** | Next.js `16.5.3` (Turbopack) compiled all 17 routes (`/`, `/report`, `/manifest.webmanifest`, 14 API routes) |
| DB Migration CLI | `npm run db:migrate` | **PASS** | `tsx scripts/db-cli.ts migrate` on `postgres-pglite` (`.data/pglite`) — idempotent tracking (`schema_migrations`) |
| DB Seed CLI | `npm run db:seed` | **PASS** | `tsx scripts/db-cli.ts seed` — idempotent UP seed (`20` locations, `18` incidents, `6` vehicles, H3 clusters, initial LKO dispatch) |

---

## 2. Vitest Unit & Integration Suite (`npm test`)

**Command:** `npm test` (`vitest run`)  
**Result:** **7 test files passed (7/7), 68 tests passed (68/68)**

| Test File | Tests | Verified Scope |
| :--- | :---: | :--- |
| `tests/engine/pin-layout.test.ts` | 2 | Deterministic pairwise pin repulsion for Lucknow's 8 urban wards (`>= 10.5%` separation on `390px` mobile, zero `NaN` on coincident coords) |
| `tests/engine/spatial.test.ts` | 14 | Zero React/Next/DOM imports in `src/engine/`, H3 Res-8 indexing & `k=1` disk, `cellsToMultiPolygon` closed `[lng, lat]` rings, multi-signal clustering (prevents cross-category & >72h false merges), explainable `0–100` priority score breakdown |
| `tests/engine/vrp.test.ts` | 15 | Vehicle capability matching, capacity/feasibility rejections, shared assignable-cluster pre-filter with 100% coverage parity & `optimizedCompositeCost <= baselineCompositeCost` dominance invariant (including capability packing, capacity fragmentation & 50-trial property regressions), OSRM `lng,lat` order, `< 2` waypoints short-circuit, LRU eviction on cache hit, 15s negative TTL on transient OSRM failures, 5xx retries vs. 4xx non-retry, per-leg `NoRoute` fallback & `approximate-fallback` labeling |
| `tests/engine/simulation.test.ts` | 5 | Deterministic snapshots, `nowMs < simulationStartedAtMs` clamp, 0-stop depot state, zero-distance segment `NaN` guards, 180s stop servicing pause & return-to-depot lifecycle |
| `tests/engine/triage.test.ts` | 13 | JSON Schema `$schema`/`$id`/`definitions` stripping, base64 `data:<mime>;base64,` prefix stripping, mocked `@google/genai` `interactions.create` + Zod parse, automatic fallback on missing key / HTTP 429 / invalid JSON, Devanagari/Hinglish/English rules, immutable human override diff |
| `tests/db/migrations-and-repo.test.ts` | 7 | `001_init.sql` 7 tables & 6 indexes in PGlite `memory://`, `globalThis.__nagarpulseDb` singleton reuse, driver normalization (`toCount`, `toIsoTimestamp`), transaction rollback, idempotent UP seed (`isDemoData: true`), concurrent `createIncidentIdempotent` without `23505`, cluster lifecycle on dispatch optimize & incident resolution |
| `tests/api/api-security.test.ts` | 12 | `401` on all unauthenticated municipal endpoints, `403` for `dispatcher` vs. `200` for `admin` on `/api/dispatch/reset` & `/api/audit/export`, fail-closed production `SESSION_SECRET` policy, PII stripping & `isPrivate` masking on `/api/state?view=public` & `/api/incidents/lookup`, server-side triage stripping spoofed severity/urgency, authenticated `/api/incidents/[id]/image` with `X-Content-Type-Options: nosniff`, raw body `413` bound before `JSON.parse`, `RIFF`+`WEBP` / JPEG / PNG magic-byte verification (rejecting SVG/HTML/spoofed MIME and whitespace-only `imageDataUrl` masking `imageBase64`), `429` rate limiting with `Retry-After` across login, incidents, triage, lookup, and `/api/state?view=public&ref=...`, SSE `AbortController` subscriber cleanup |

---

## 3. Playwright End-to-End Browser Verification (`npm run test:e2e`)

**Command:** `npm run test:e2e` (`playwright test` against production build `npm run start -- -p 3100` using fresh `.data/pglite-e2e` and SwiftShader WebGL)  
**Viewports:** `desktop-chromium` (`1280x800`) and `mobile-chromium` (`390x844`, Pixel 5)  
**Result:** **10 tests passed (10/10) in 32.1s**, zero `pageerror` / `console.error` failures.

| Spec & Test Case | Viewports | Verified End-to-End Behaviors |
| :--- | :--- | :--- |
| `tests/e2e/citizen-report.spec.ts` — *navigates cleanly from /report header link to / Operator Login Gate without stalling* | Desktop + Mobile | Clicks `header a[href="/"]` from `/report` and verifies `Operator Sign In` gate loads cleanly without hanging on session check |
| `tests/e2e/citizen-report.spec.ts` — *defaults to everyday Hindi, toggles Hindi/English, and submits urban & private rural reports with PNG upload and PII-free lookup* | Desktop + Mobile | Default `lang="hi"`, zero technical jargon (`H3`, `CVRP`, `PostgreSQL`, `PGlite`, `GeoJSON`, `OSRM`, `2-Opt`), `हिंदी/English` toggle, 3-step urban flow + 1x1 PNG upload + preview, high-entropy `NP-LKO-*` lookup without `reporterName`/`reporterPhone`, rural `District → Block → GP → Village` cascade + `isPrivate` masking (`NP-VNS-*` omits `title`, `description`, `addressLabel`) |
| `tests/e2e/citizen-report.spec.ts` — *caches /report via Service Worker, reloads cleanly offline, queues draft, and auto-syncs idempotently online* | Desktop + Mobile | `navigator.serviceWorker.controller` active, offline `page.reload()` renders `/report` with offline banner, offline draft queued in IndexedDB, `online` event triggers idempotent sync & clears draft bar with new `NP-LKO-*` reference |
| `tests/e2e/citizen-report.spec.ts` — *marks 4xx validation failure on draft retry as needs_edit without endless retries* | Desktop + Mobile | Mocked HTTP `400` on `/api/incidents` marks draft `सुधार ज़रूरी है` (`needs_edit`), stops after exactly `1` POST attempt, allows draft deletion |
| `tests/e2e/operator-dashboard.spec.ts` — *enforces auth gate, runs dispatcher GIS/fleet/optimization/triage workflows, and verifies admin RBAC* | Desktop + Mobile | Unauthenticated `/api/state` returns `401` and `/` renders `LoginGate`; `dispatcher` quick-fill login shows `DEMO DATA`, `SIMULATED FLEET`, and `dispatcher (dispatcher)` badges; city filter (`LKO → VNS → KNU → ALL → LKO`); MapLibre + deck.gl canvas (`> 200x200px`) & layer toggles; `Vehicles` simulated fleet cards; `Optimize Dispatch` updates FIFO vs. Clarke-Wright 2-Opt savings & expandable telemetry; dispatcher receives `403` on `/api/dispatch/reset` & `/api/audit/export`; `Verify / Override` (`Human Override`) & `Resolve` lifecycle; `admin` login enables audit JSON download (`200`) & dispatch reset (`200`) |

---

## 4. Security & Privacy Verification Sign-Off

- [x] Unauthenticated access blocked (`401`) on `/api/state`, `/api/incidents/[id]/image`, `/api/incidents/[id]/verify`, `/api/incidents/[id]/resolve`, `/api/dispatch/optimize`, `/api/dispatch/reset`, `/api/audit/export`, and `/api/stream`.
- [x] Role boundary verified (`403 Forbidden`) for `dispatcher` calling `admin` endpoints.
- [x] Zero PII (`reporterName`, `reporterPhone`) or raw base64 image blobs leaked on public routes, `/api/state` JSON, or SSE broadcasts.
- [x] `DEMO DATA` and `SIMULATED FLEET` indicators visibly rendered across seeded/simulated screens.

---

## 5. Live Cloud Verification (Neon PostgreSQL + Vercel Production `develop`)

- **Neon PostgreSQL (`small-credit-34872671`):** Migrated (`applied=1, skipped=0`) and seeded (`seeded=true, locations=20, incidents=18, vehicles=6, clusters=16`) via `postgres-pg`.
- **Vercel Deployment (`https://nagarpulse-theta.vercel.app`):** Fixed Framework Preset from `Other` to `Next.js` (deployment `3M8aLJPLR7Qg4eXMZmMC7nqnyTYs` **Ready**, 3 Pages + 14 API Functions).
- **Live Browser Audit Findings & Fixes (2026-12-29):**
  - Switched default Gemini model from `gemini-helium` (timed out at `8000ms` / `503`) to `gemini-3.5-flash-lite` (verified `1541ms` structured JSON response).
  - Hardened `/api/stream` (`maxDuration = 30`, graceful `20s` close + `retry: 5000`), `/api/state` (`force-dynamic` + `no-store`), `DashboardClient` (`cityCodeRef`, `requestSeqRef` + `AbortController`, instant optimistic logout).
  - Redesigned `WardPinPicker` (numbered non-overlapping canvas pins + responsive touch grid) and enhanced `MapPanel` (bright orange `FIFO Baseline` polyline + legend + **Inspect Hotspots** quick-select bar).
## 6. v1.1.0 Upgrade Verification Summary (2027-01-02)

- **Real GIS Map & Routing:** `MapPanel` defaults online to **OpenFreeMap Liberty** (`https://tiles.openfreemap.org/styles/liberty`) with automatic offline fallback (`UP_OFFLINE_MAP_STYLE`), `fitBounds`, offset orange `FIFO Baseline` vs. cyan `Optimized Routes`, staggered fleet labels, and `Fit View`. `osrm.ts` supports opt-in public `router.project-osrm.org` with strict `2500ms` timeout and UP circuity fallback.
- **Database Performance & Multi-Stop LKO Seed:** Removed `image_data_url` from summary reads (`INCIDENT_SUMMARY_SELECT`), parallelized reads via `Promise.all`, batched `recomputeCityClustersInTx` using Postgres `UNNEST` + `ANY(...)`, and upgraded LKO seed (**24 incidents**, **15.74% real distance savings**, **63.26% urgency delay reduction**, 4 distinct sensitive-zone tiers: `0/20`, `5/20`, `12/20`, `20/20`). Added `npm run db:reseed-demo` (`reseedDemoDataPreservingReal`) preserving `is_demo_data = FALSE` citizen reports.
- **GovTech UI Overhaul & What-If Simulator:** Added `recharts`, `MetricCard`, `ChartContainer`, `StatusBadge`, portal `SlideOverDrawer`, portal modals, collapsible dark-navy sidebar shell, Overview & Route Optimization Recharts analytics, sortable `Reports` table, fleet Replay/Loop/Speed bar, and read-only `POST /api/dispatch/simulate`.
- **Citizen PWA (`/report`):** Distinct `Waves` (drainage) vs. `Droplets` (water_supply) icons, custom localized Hindi photo dropzone wrapping `#incident-photo-input`, `WardPinPicker` top-label clearance (`MIN_Y_PCT=24`), and `inFlightDraftRetries` + stale `needs_edit` guard in `offline-queue.ts`.
- **Automated Tests:** `tsc --noEmit` (0 errors), `eslint .` (0 errors), **71/71 Vitest**, **10/10 Playwright E2E** across Desktop (`1280x800`) and Mobile (`390x844`).
