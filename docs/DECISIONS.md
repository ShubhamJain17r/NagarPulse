# Architecture Decision Records (`DECISIONS.md`) — NagarPulse UP

This document records the core architectural decisions made during the engineering of **NagarPulse UP**, including trade-off evaluations, concrete codebase bindings, and real integration findings discovered during build and browser verification.

---

## ADR-001: Neon vs. Supabase Evaluation for Production PostgreSQL

### Context
Requirement **R2** asks the engineering team to evaluate **Neon** and **Supabase** as the PostgreSQL persistence platform for NagarPulse UP, with full migrations, indexes, transactions, and server-side access controls.

### Evaluation Matrix

| Criterion | Neon (Serverless Postgres) | Supabase (Postgres + BaaS Suite) | Winner / Notes |
| :--- | :--- | :--- | :--- |
| **Next.js App Router Serverless Pooling** | Native HTTP/WebSocket serverless pooling & fast scale-to-zero cold starts | Supavisor transaction pooler (`6543`) works well, slightly heavier BaaS overhead | **Neon** (lean serverless footprint) |
| **Git-Branch Database Branching** | Instant copy-on-write DB branches matching `develop` and `feature/*` previews | Branching requires Pro tier / CLI integration | **Neon** (aligns directly with our `develop` + `feature/*` Git workflow) |
| **SQL Migration Portability vs. Lock-In** | Pure standard PostgreSQL DDL (`001_init.sql`); zero proprietary Auth/RLS coupling | Encourages Supabase Auth + Row-Level Security (`auth.uid()`) & client SDK lock-in | **Neon** (zero lock-in; portable `pg` SQL) |
| **Hackathon Free Tier & Simplicity** | Free tier with branching, zero vendor SDK required, single `DATABASE_URL` | Free tier pauses after 7 days inactivity; extra API keys (`ANON_KEY`, `SERVICE_ROLE`) | **Neon** (single `DATABASE_URL` secret) |
| **Local Parity with Embedded PGlite** | 100% standard `pg` SQL + `tx.query()` / `BEGIN..COMMIT` parity with `@electric-sql/pglite` | Supabase client SDK (`@supabase/supabase-js`) diverges from raw `pg` / PGlite SQL | **Neon** (identical SQL dialect locally & in prod) |

### Decision
**Recommend Neon** as the primary production PostgreSQL host.  
To guarantee **zero vendor lock-in**, all database access in `src/db/client.ts` and `src/db/repository.ts` uses standard parameterized SQL over `pg.Pool` (`DATABASE_URL`), explicit `BEGIN` / `COMMIT` / `ROLLBACK` transactions, and server-side HMAC session + RBAC enforcement (`src/lib/auth.ts`). Consequently, **Supabase Postgres, Railway Postgres, AWS RDS, or self-hosted PostgreSQL** remain a zero-code-change drop-in swap via `DATABASE_URL`.

---

## ADR-002: Embedded PGlite (`@electric-sql/pglite`) + `pg` Dual Driver

### Context
The repository must execute real PostgreSQL migrations (`db/migrations/001_init.sql`), `CHECK` constraints, `JSONB` columns, `ON CONFLICT (idempotency_key) DO NOTHING` concurrency handling, and transactions **with zero external `DATABASE_URL` or running Docker daemon** during local demos, Vitest integration suites, and Playwright E2E runs.

### Decision
Implement a unified `DbClient` interface in `src/db/client.ts`:
- When `DATABASE_URL` is non-empty -> uses `pg.Pool` (`dialect: 'postgres-pg'`, SSL auto-enabled for non-localhost hosts).
- When `DATABASE_URL` is unset -> uses `@electric-sql/pglite` (`dialect: 'postgres-pglite'`), defaulting to `'memory://'` under Vitest (`VITEST` / `NODE_ENV === 'test'`) and `.data/pglite` (or `PGLITE_DATA_DIR`) at runtime.
- Cache `{ dbPromise, initPromise }` on `globalThis.__nagarpulseDb` so Next.js Dev/Turbopack HMR reloads reuse the same PGlite handle instead of colliding on filesystem locks.
- Normalize driver differences in `src/db/normalize.ts` (`toCount()` for `bigint`/`string`/`number`, `toIsoTimestamp()` for `Date`/ISO strings, and `parseJsonColumn()` for JSONB).
- Configure `next.config.ts` with `serverExternalPackages: ['@electric-sql/pglite', 'pg']` so Next.js Turbopack does not attempt to bundle PGlite WASM binaries into edge/server chunks.

### Consequences
- All 7 PostgreSQL tables and 6 B-tree/composite indexes run identically in Vitest, Playwright, `npm run db:migrate`, `npm run db:seed`, and production Neon/Postgres.

---

## ADR-003: H3 Resolution 8 Multi-Signal Clustering (Preventing False Merges)

### Context
Simple radius or H3-cell-only grouping falsely merges unrelated civic issues reported near the same intersection (for example, a garbage pile, an overflowing sewer, and a broken streetlight in Aminabad, Lucknow) or stale historical complaints from weeks apart.

### Decision
In `src/engine/spatial/clustering.ts` (`clusterIncidents`), two unresolved incidents `A` and `B` merge via Union-Find **if and only if ALL three signals hold**:
1. **Spatial signal:** `B.h3Index` is in `gridDisk(A.h3Index, 1)` (same or adjacent H3 Resolution 8 cell, ~0.74 km² area / ~461 m edge length) **AND** `haversineMeters(A, B) <= 850` meters.
2. **Semantic category compatibility:** `areCategoriesCompatible(A.category, B.category)` (`a === b`), guaranteeing cross-category incidents at identical coordinates never merge.
3. **Temporal window:** `Math.abs(A.createdAtMs - B.createdAtMs) <= 72 * 3600 * 1000` (72 hours).

Cluster boundaries are computed using `h3-js` `cellsToMultiPolygon(uniqueCells, true)` (with `cellToBoundary` fallback) in `src/engine/spatial/h3.ts`, and scored deterministically on a `0–100` explainable scale in `src/engine/spatial/scoring.ts`.

---

## ADR-004: Clarke-Wright Savings + Urgency-Aware 2-Opt vs. FIFO Baseline

### Context
Municipal dispatchers need a transparent comparison showing how capacity-aware, urgency-weighted route optimization improves over naive First-In-First-Out (FIFO) dispatching, without inflating comparisons by dropping clusters in one solver or allowing heuristic local minima to underperform FIFO.

### Decision
In `src/engine/vrp/solver.ts`:
1. **Shared Feasibility Pre-Filter (`filterAssignableClusters`):** Both FIFO and Optimized solvers receive the **exact same pre-filtered assignable cluster set**, after checking vehicle capability matching (`src/engine/vrp/matcher.ts`) and fleet `capacityUnits`. Infeasible clusters are recorded in `unassignedClusters` (`NO_CAPABLE_VEHICLE` or `CAPACITY_EXCEEDED`) and `telemetry.feasibilityViolations`.
2. **Composite Objective Function:**
   $$\text{CompositeCost} = \text{totalDistanceKm} + 0.04 \times \sum_{s \in \text{stops}} (\text{priorityScore}_s \times \text{arrivalMin}_s)$$
3. **Multi-Stage Optimization:** Builds routes via priority-seeded marginal insertion + per-vehicle Clarke-Wright Savings (`S(i, j) = d(depot, i) + d(depot, j) - d(i, j)`), followed by intra-route urgency-aware 2-Opt, cross-route Relocate, and cross-route 1-1 Swap.
4. **Mathematical Dominance Floor:** Evaluates the FIFO assignment under the exact same composite objective and guarantees `optimizedCompositeCost <= baselineCompositeCost` (recording `telemetry.fifoFloorApplied` if ever invoked on degenerate heterogeneous graphs).
5. **OSRM Routing & Bounded Fallback (`src/engine/routing/osrm.ts`):** Uses strict `lng,lat` OSRM coordinates, short-circuits `waypoints.length < 2`, maintains a `200`-entry / `15 min` TTL true-LRU `Map` cache, retries 5xx/network errors (never 4xx), and falls back per-leg or matrix-wide to Haversine $\times 1.32$ UP road circuity at `28 km/h`, explicitly tagging `routingSource: 'approximate-fallback'`.

---

## ADR-005: Official `@google/genai` Interactions API + Bilingual Local Fallback

### Context
Requirement **R3** requires multimodal Gemini classification via the official Google GenAI SDK with Zod validation, server-side API keys, human override auditability, and graceful deterministic fallback when `GEMINI_API_KEY` is absent, rate-limited (`429`), or returns invalid output.

### Decision
In `src/engine/triage/gemini.ts`, `src/engine/triage/schema.ts`, `src/engine/triage/fallback.ts`, and `src/engine/triage/override.ts`:
- Use `@google/genai` (`^3.12.0`) `client.interactions.create(...)` with `store: false`, `DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite'` (configurable via `GEMINI_MODEL`), and `8000ms` timeout.
- Strip `$schema`, `$id`, and `definitions` from `zodToJsonSchema(TriageOutputSchema, { target: 'jsonSchema7' })` before sending `response_format.schema`, and strip `data:<mime>;base64,` prefixes before sending image blocks.
- Parse outputs strictly via `TriageOutputSchema.parse(...)`.
- On missing key, timeout, HTTP 429/5xx, or validation error, delegate automatically to `classifyIncidentFallback` (Devanagari Hindi, Hinglish, and English keyword + sensitive-zone heuristics) and tag `classificationSource: 'local-fallback'`.
- Ignore/omit client-supplied `severity`, `urgencyScore`, `classificationSource`, `humanVerified`, and `aiConfidence` in `CreateIncidentSchema` (`src/lib/validation.ts`) so triage authority always stays server-side until an authenticated operator records a `human-override` via `POST /api/incidents/[id]/verify`.

---

## ADR-006: MapLibre GL v6 + `@deck.gl/core` `Deck` Synchronization & Offline UP Style

### Context
During M3/M4 implementation and browser verification on Next.js 16 (Turbopack) with `maplibre-gl@^6.23.1` and `@deck.gl/*@^10.0.0`, two real integration issues surfaced:
1. `@deck.gl/mapbox@10` (`MapboxOverlay`) threw a runtime assertion rejecting MapLibre v6's `maplibregl-canvas` class/version check.
2. MapLibre v6 attempted to resolve a bundled blob/chunk worker under Turbopack unless configured explicitly, and external vector tile CDNs fail in offline/sandboxed Playwright runs.

### Decision
In `src/components/dashboard/MapPanel.tsx`, `src/components/dashboard/up-map-style.ts`, and `public/maplibre-gl-worker.mjs`:
1. Synchronize MapLibre GL v6 directly with a dedicated `@deck.gl/core` `Deck` + `MapView` overlay (`controller: false`, `pointer-events-none`) driven by MapLibre `render`, `move`, and `resize` events, plus `deck.pickObject(...)` on MapLibre `click` for inspecting H3 clusters and incidents.
2. Serve `public/maplibre-gl-worker.mjs` locally (copied from `maplibre-gl` v6.23.1 dist, ignored in `eslint.config.mjs`) and register `maplibregl.setWorkerUrl('/maplibre-gl-worker.mjs')` before initializing `maplibregl.Map`.
3. Provide `UP_OFFLINE_MAP_STYLE` (inline GeoJSON UP regions, Lucknow/Varanasi/Kanpur metro outlines, Gomti/Ganga rivers, road grids, and ward anchors) with zero external network tile dependencies by default, while supporting `NEXT_PUBLIC_MAP_STYLE_URL` override and an automatic `Fallback2DSvgMap` + `MapErrorBoundary` if WebGL is unavailable.
