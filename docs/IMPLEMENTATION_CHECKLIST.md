# Implementation Checklist (`IMPLEMENTATION_CHECKLIST.md`) — NagarPulse UP

This checklist maps every milestone (**M0–M5**) and requirement (**R1–R5**) from `ORIGINAL_REQUEST.md` and `SPEC.md` to its actual implemented files and branches in the repository.

---

## Milestone Progress Summary

- [x] **M0: Bootstrap & Git Setup** (`feature/bootstrap-nextjs` → merged into `develop`)
- [x] **M1: React-Independent Domain Engines** (`feature/domain-engines`, `test/domain-engines` → merged into `develop`)
- [x] **M2: PostgreSQL Persistence, UP Datasets, Security & APIs** (`feature/persistence-datasets`, `feature/api-security`, `test/api-db` → merged into `develop`)
- [x] **M3: Citizen Hindi-First PWA & Municipal Command UI** (`feature/citizen-pwa`, `feature/operator-dashboard`, `fix/pwa-map-worker` → merged into `develop`)
- [x] **M4: Browser & E2E Verification** (`test/playwright-e2e` → merged into `develop`)
- [x] **M5: Hackathon Deliverables & Project Documentation** (`docs/hackathon-deliverables` → merged into `develop`)

---

## R1. Workspace Inspection, Git Workflow & Project Tracking

- [x] Single workspace root at `/home/shubham/Projects/Hack UP` (no nested app directories)
- [x] `main` kept untouched at baseline commit (`e3f5a8c`)
- [x] `develop` integration branch with `feature/*`, `test/*`, `fix/*`, and `docs/*` branches merged via `--no-ff`
- [x] Mandatory tracking & submission files: `README.md` + 8 files in `docs/` (`PROJECT_STATUS.md`, `IMPLEMENTATION_CHECKLIST.md`, `DEVELOPMENT_ENVIRONMENT.md`, `DECISIONS.md`, `CONTRIBUTING.md`, `QA_CHECKLIST.md`, `architecture.md`, `demo-script.md`)

---

## R2. Persistence, Geographic Datasets, APIs & Security

- [x] Neon vs. Supabase evaluation documented in `docs/DECISIONS.md` (`ADR-001`)
- [x] Dual PostgreSQL driver (`pg.Pool` + embedded `@electric-sql/pglite`) with `globalThis.__nagarpulseDb` HMR singleton (`src/db/client.ts`) and driver parity normalizers (`src/db/normalize.ts`)
- [x] SQL schema (`db/migrations/001_init.sql`) creating 7 tables (`schema_migrations`, `locations`, `incident_clusters`, `incidents`, `vehicles`, `dispatch_runs`, `audit_logs`) and 6 indexes
- [x] Idempotent migration runner (`src/db/migrate.ts`) & CLI (`scripts/db-cli.ts` for `db:migrate` / `db:seed`)
- [x] Attributable UP datasets (`src/data/up-locations.ts`, `src/data/demo-seed.ts`): Lucknow (`LKO`: 8 urban wards + 2 rural blocks/GPs/villages), Varanasi (`VNS`: 4 urban + 1 rural), Kanpur (`KNU`: 4 urban + 1 rural), 18 bilingual incidents, 6 municipal vehicles, initial Lucknow dispatch run, all tagged `isDemoData: true`
- [x] Transactional repository (`src/db/repository.ts`) with CSPRNG Crockford Base32 `NP-<CITY>-<SUFFIX>` reference codes and concurrent `ON CONFLICT (idempotency_key) DO NOTHING` handling
- [x] Server-side HMAC-SHA256 cookie auth (`nagarpulse_session`), timing-safe password check, fail-closed production secret policy, and `dispatcher` vs. `admin` RBAC (`src/lib/auth.ts`)
- [x] Sliding-window rate limiter (`src/lib/rate-limit.ts`), bounded raw body (`<= 3.2 MB` -> `413`), JPEG/PNG/WebP magic-byte image guard (`<= 2 MB` -> `400`, `src/lib/upload.ts`), Zod schemas (`src/lib/validation.ts`), and global SSE bus (`src/lib/sse-bus.ts`)
- [x] All 14 Next.js App Router API routes under `src/app/api/**`:
  - `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/session`
  - `GET /api/state` (`401` unauthenticated; sanitized `?view=public`)
  - `GET /api/incidents/lookup` (PII-stripped + `isPrivate` masking)
  - `POST /api/incidents`, `GET /api/incidents/[id]/image` (`X-Content-Type-Options: nosniff`), `POST /api/incidents/[id]/verify`, `POST /api/incidents/[id]/resolve`
  - `POST /api/triage`
  - `POST /api/dispatch/optimize`, `POST /api/dispatch/reset` (`admin`-only `403`)
  - `GET /api/audit/export` (`admin`-only `403`)
  - `GET /api/stream` (SSE with `request.signal` abort cleanup)

---

## R3. Spatial Intelligence, VRP Routing, Simulation & Gemini AI Triage

- [x] Zero React/Next/DOM imports under `src/engine/` (`src/engine/types.ts`, `src/engine/index.ts`)
- [x] Spatial H3 Res-8 indexing, `gridDisk(cell, 1)`, `cellsToMultiPolygon` boundary polygons (`src/engine/spatial/h3.ts`)
- [x] Multi-signal clustering (`<= 850m` & ring-1 + exact category match + `<= 72h` window) (`src/engine/spatial/clustering.ts`)
- [x] Explainable `0–100` priority score (`severity 0-35`, `corroboration 0-25`, `sensitiveZone 0-20`, `ageEscalation 0-20`) (`src/engine/spatial/scoring.ts`)
- [x] OSRM client with `lng,lat` formatting, `< 2` short-circuit, `200`-entry / `15m` true-LRU cache, `2500ms` timeout, retries, per-leg fallback (`1.32` UP circuity at `28 km/h`), and `approximate-fallback` labeling (`src/engine/routing/osrm.ts`)
- [x] Fleet capability matcher (`src/engine/vrp/matcher.ts`) & shared-set FIFO vs. Clarke-Wright + Urgency-Aware 2-Opt + Relocate/Swap solver with mathematical dominance floor (`src/engine/vrp/solver.ts`)
- [x] Pure deterministic fleet simulation (`computeSimulationSnapshot`) with 180s stop service pause and zero-distance/NaN guards (`src/engine/simulation/fleet.ts`)
- [x] Official `@google/genai` Interactions API triage (`src/engine/triage/gemini.ts`), Zod + JSON Schema stripping (`src/engine/triage/schema.ts`), deterministic Devanagari/Hinglish/English fallback (`src/engine/triage/fallback.ts`), and immutable human override audit diff (`src/engine/triage/override.ts`)

---

## R4. Citizen Interface (`/report`) & Municipal Command Dashboard (`/`)

- [x] Hydration-safe root layout, accessible styles, and Web App Manifest (`src/app/layout.tsx`, `src/app/globals.css`, `src/app/manifest.ts`)
- [x] Bilingual everyday Hindi/English dictionary (`src/lib/i18n.ts`), IndexedDB + `localStorage` offline draft queue (`src/lib/offline-queue.ts`), and offline Service Worker (`public/sw.js`, `public/icons/*.svg`)
- [x] `/report` 3-step citizen PWA (`समस्या चुनें`, `जगह बताएं` urban + rural cascade + GPS + `WardPinPicker` + privacy toggle, `जानकारी दें` with Web Speech API voice + photo preview) (`src/app/report/page.tsx`, `src/components/citizen/*`)
- [x] Status lookup drawer (`StatusLookupDrawer.tsx`) and offline retry bar (`OfflineDraftsBar.tsx`, halting auto-retry on `400`/`413`/`422`)
- [x] `/` Operator LoginGate with clearly marked demo quick-fill (`LoginGate.tsx`)
- [x] 5-tab Municipal Command Dashboard (`DashboardClient.tsx`, `OverviewTab.tsx`, `ReportsTab.tsx`, `IncidentModals.tsx`, `VehiclesTab.tsx`, `OptimizationTab.tsx`) with `DEMO DATA` and `SIMULATED FLEET` badges, SSE live updates, and 1s fleet simulation
- [x] MapLibre GL v6 + `@deck.gl/core` `Deck` overlay (`MapPanel.tsx`), inline UP GeoJSON style (`up-map-style.ts`), local worker (`public/maplibre-gl-worker.mjs`), and `Fallback2DSvgMap` WebGL boundary

---

## R5. Hackathon Deliverables & Documentation

- [x] `README.md` (overview, setup, `.env.example`, OSM/Census/LGD attribution, `DEMO DATA` notice, demo credentials, contributors)
- [x] `docs/architecture.md`, `docs/DECISIONS.md`, `docs/DEVELOPMENT_ENVIRONMENT.md`, `docs/CONTRIBUTING.md`
- [x] `docs/IMPLEMENTATION_CHECKLIST.md`, `docs/QA_CHECKLIST.md`, `docs/demo-script.md`, `docs/PROJECT_STATUS.md`
