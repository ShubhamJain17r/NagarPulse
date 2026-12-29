# System Architecture (`architecture.md`) — NagarPulse UP

## 1. Problem Abstract

Civic issue reporting across Uttar Pradesh faces two structural disconnects:
1. **Citizen Friction & Language Barrier:** Existing municipal portals require English forms, exact ward numbers, stable internet connectivity, and expose no spatial deduplication—leaving rural (`District → Block → Gram Panchayat → Village`) and low-connectivity citizens underserved.
2. **Reactive FIFO Dispatching:** Municipal control rooms process complaints chronologically (First-In-First-Out), sending incompatible crews on overlapping routes while high-urgency hazards near hospitals, schools, and transit hubs wait behind older low-severity tickets.

**NagarPulse UP** bridges both gaps with:
- A **Hindi-first, offline-capable Citizen PWA (`/report`)** supporting urban wards and UP rural hierarchies, voice/photo input, privacy masking, and unguessable tracking codes.
- A **React-independent geospatial & optimization engine (`src/engine/`)** performing H3 Resolution 8 multi-signal clustering, explainable `0–100` priority scoring, multimodal Gemini AI triage with bilingual fallback, and Clarke-Wright + Urgency-Aware 2-Opt vehicle routing compared live against a FIFO baseline.
- A **role-gated Municipal Command Dashboard (`/`)** backed by PostgreSQL (`pg` / embedded PGlite), real-time Server-Sent Events (`/api/stream`), and MapLibre + deck.gl GIS visualization.

---

## 2. System Architecture Diagram

```mermaid
flowchart TB
  subgraph Citizen["Citizen Client (/report PWA)"]
    UI_C["3-Step Hindi/English Wizard\n(WardPinPicker, Voice, Photo)"]
    SW["Service Worker (public/sw.js)\nPrecache /report + _next/static"]
    IDB["IndexedDB / localStorage Queue\n(idempotencyKey + 4xx Stop)"]
    UI_C <--> SW
    UI_C <--> IDB
  end

  subgraph Operator["Municipal Command Dashboard (/)"]
    LOGIN["LoginGate (dispatcher / admin)"]
    TABS["5 Tabs: Overview, Reports,\nMap, Vehicles, Optimization"]
    MAP["MapPanel (MapLibre GL v6 +\n@deck.gl/core + 2D Fallback)"]
    SSE_C["EventSource (/api/stream)\n+ 1s Deterministic Fleet Sim"]
    LOGIN --> TABS
    TABS --> MAP
    TABS <--> SSE_C
  end

  subgraph NextAPI["Next.js App Router API Layer (src/app/api/)"]
    AUTH["HMAC Cookie Auth & RBAC\n(src/lib/auth.ts)"]
    SEC["Sliding-Window Rate Limiter\n& Magic-Byte Upload Guard"]
    ROUTES["/api/incidents, /api/triage,\n/api/state, /api/dispatch/*,\n/api/audit/export, /api/stream"]
    BUS["Global SSE Bus\n(src/lib/sse-bus.ts)"]
    AUTH --> ROUTES
    SEC --> ROUTES
    ROUTES --> BUS
  end

  subgraph Engine["React-Independent Domain Engines (src/engine/)"]
    TRIAGE["Triage Engine\n(@google/genai + Bilingual Fallback)"]
    SPATIAL["Spatial Engine\n(H3 Res-8 Clustering + 0-100 Score)"]
    ROUTING["OSRM Client\n(200-entry LRU + Circuity Fallback)"]
    VRP["CVRP Solver\n(FIFO vs Clarke-Wright + 2-Opt)"]
    SIM["Fleet Simulation\n(computeSimulationSnapshot)"]
  end

  subgraph Data["PostgreSQL Persistence (src/db/)"]
    REPO["Transactional Repository\n(src/db/repository.ts)"]
    CLIENT["Dual Driver (src/db/client.ts)\npg.Pool (Neon) | PGlite (.data/pglite)"]
    DB[(7 Tables + 6 Indexes\n001_init.sql)]
    REPO --> CLIENT --> DB
  end

  UI_C -->|"HTTPS JSON (idempotent)"| ROUTES
  TABS -->|"Authenticated Cookie"| ROUTES
  BUS -->|"SSE text/event-stream"| SSE_C
  ROUTES --> TRIAGE
  ROUTES --> VRP
  VRP --> ROUTING
  ROUTES --> REPO
  REPO --> SPATIAL
  TABS --> SIM
```

### ASCII Overview

```
+-----------------------------+        +----------------------------------+
| Citizen PWA (/report)       |        | Municipal Dashboard (/)          |
| - Hindi default + EN switch |        | - Cookie Auth (dispatcher/admin) |
| - Urban / Rural UP cascade  |        | - Overview, Reports, Map,        |
| - Offline SW + IDB Queue    |        |   Vehicles, Route Optimization   |
+--------------+--------------+        +----------------+-----------------+
               | POST /api/incidents                    | /api/state, /api/dispatch/*
               | GET  /api/incidents/lookup             | /api/stream (SSE)
               v                                        v
+-------------------------------------------------------------------------+
| Next.js 16 Route Handlers (Zod, Rate Limiter, 413/Magic-Byte Guards)    |
+-------+-------------------------+-------------------------+-------------+
        |                         |                         |
        v                         v                         v
+---------------+       +-------------------+     +-----------------------+
| Triage Engine |       | Spatial & VRP     |     | Repository Layer      |
| Gemini SDK -> |       | H3 Res-8 + 0-100  |     | pg.Pool (DATABASE_URL)|
| Local Fallback|       | CW + 2-Opt + OSRM |     | or Embedded PGlite    |
+---------------+       +-------------------+     +-----------------------+
```

---

## 3. End-to-End Citizen-to-Dispatch Data Flow

```mermaid
sequenceDiagram
  autonumber
  actor Citizen as Citizen (/report)
  participant Queue as Offline Queue (IDB)
  participant API as POST /api/incidents
  participant Triage as Triage Engine
  participant DB as Postgres Transaction
  participant SSE as SSE Bus (/api/stream)
  actor Op as Municipal Operator (/)

  Citizen->>Citizen: Select category, UP urban/rural location, photo, privacy flag
  alt Offline or Network/5xx Error
    Citizen->>Queue: Save draft with persistent idempotencyKey
    Queue-->>Citizen: Auto-flush on 'online' event (halts on 400/413/422)
  else Online
    Citizen->>API: POST /api/incidents (bounded <= 3.2 MB, magic-byte checked)
    API->>Triage: Classify (Gemini Interactions API -> local-fallback if unavailable)
    Triage-->>API: category, severity, urgencyScore, classificationSource
    API->>DB: BEGIN -> INSERT ON CONFLICT (idempotency_key) DO NOTHING
    DB->>DB: recomputeCityClustersInTx (H3 Res-8 + 0-100 score) + audit_logs
    DB-->>API: COMMIT (returns high-entropy NP-CITY-XXXXXX)
    API-->>SSE: Emit incident_created (hasImage=true, NO base64/PII)
    API-->>Citizen: 201 Created { referenceCode, status, clusterId }
  end
  SSE-->>Op: Live refresh triggers GET /api/state
  Op->>API: POST /api/dispatch/optimize (Clarke-Wright + 2-Opt vs FIFO)
  API->>DB: Persist dispatch_runs + mark assigned clusters/incidents 'dispatched'
  Op->>Op: Track 1s deterministic fleet movement on Map & Vehicles tabs
  Op->>API: POST /api/incidents/[id]/resolve
  API->>DB: Mark resolved + recompute cluster priority (0 if all resolved)
```

---

## 4. PostgreSQL Database Schema (`db/migrations/001_init.sql`)

```mermaid
erDiagram
  schema_migrations {
    TEXT version PK
    TIMESTAMPTZ applied_at
  }

  locations {
    TEXT id PK
    TEXT city_code "LKO | VNS | KNU"
    TEXT city_name
    TEXT area_type "urban | rural"
    TEXT ward_name
    TEXT district
    TEXT block
    TEXT gram_panchayat
    TEXT village
    TEXT landmark
    DOUBLE lat
    DOUBLE lng
    TEXT sensitive_zone_type "hospital | school | transit | panchayat_bhavan"
    BOOLEAN is_demo_data
  }

  incident_clusters {
    TEXT id PK
    TEXT city_code "LKO | VNS | KNU"
    TEXT h3_index
    TEXT category
    DOUBLE center_lat
    DOUBLE center_lng
    JSONB boundary_polygon_json
    INTEGER corroboration_count
    DOUBLE priority_score "0..100"
    JSONB priority_breakdown_json
    TEXT status "open | dispatched | resolved"
    BOOLEAN is_demo_data
    TIMESTAMPTZ created_at
    TIMESTAMPTZ updated_at
  }

  incidents {
    TEXT id PK
    TEXT reference_code UK "NP-CITY-XXXXXX"
    TEXT idempotency_key UK
    BOOLEAN is_private
    TEXT city_code
    TEXT cluster_id FK
    TEXT title
    TEXT description
    TEXT category
    TEXT severity "low | medium | high | critical"
    INTEGER urgency_score "1..100"
    TEXT status "reported | triaged | dispatched | in_progress | resolved"
    DOUBLE lat
    DOUBLE lng
    TEXT h3_index
    TEXT area_type "urban | rural"
    TEXT address_label
    JSONB location_hierarchy_json
    TEXT reporter_name "PII - operator only"
    TEXT reporter_phone "PII - operator only"
    TEXT language "hi | en"
    TEXT classification_source "gemini | local-fallback | human-override"
    DOUBLE ai_confidence
    TEXT ai_reasoning
    BOOLEAN human_verified
    TEXT human_override_category
    TEXT human_override_note
    TEXT image_mime
    INTEGER image_size_bytes
    TEXT image_data_url "Served via /api/incidents/[id]/image"
    BOOLEAN is_demo_data
    TIMESTAMPTZ created_at
    TIMESTAMPTZ updated_at
    TIMESTAMPTZ resolved_at
    TEXT resolved_by
    TEXT resolution_note
  }

  vehicles {
    TEXT id PK
    TEXT code UK
    TEXT name
    TEXT city_code
    TEXT vehicle_type
    JSONB capabilities_json
    INTEGER capacity_units
    DOUBLE depot_lat
    DOUBLE depot_lng
    TEXT status "available | en_route | servicing | maintenance"
    BOOLEAN is_demo_data
  }

  dispatch_runs {
    TEXT id PK
    TEXT city_code
    TEXT algorithm
    DOUBLE baseline_distance_km
    DOUBLE optimized_distance_km
    DOUBLE baseline_duration_min
    DOUBLE optimized_duration_min
    DOUBLE baseline_urgency_delay
    DOUBLE optimized_urgency_delay
    TEXT routing_source "osrm | approximate-fallback"
    JSONB solver_telemetry_json
    JSONB routes_json
    TIMESTAMPTZ simulation_started_at
    BOOLEAN is_demo_data
    TIMESTAMPTZ created_at
  }

  audit_logs {
    TEXT id PK
    TEXT actor_id
    TEXT actor_role
    TEXT action
    TEXT entity_type
    TEXT entity_id
    JSONB payload_json
    TIMESTAMPTZ created_at
  }

  incident_clusters ||--o{ incidents : "cluster_id (ON DELETE SET NULL)"
```

**Indexes (`001_init.sql`):**
- `idx_incidents_city_status` on `incidents(city_code, status)`
- `idx_incidents_h3_cat` on `incidents(h3_index, category)`
- `idx_incidents_created_at` on `incidents(created_at DESC)`
- `idx_clusters_city_priority` on `incident_clusters(city_code, priority_score DESC)`
- `idx_audit_entity` on `audit_logs(entity_type, entity_id, created_at DESC)`
- `idx_locations_city_type` on `locations(city_code, area_type)`

---

## 5. Mathematical Foundations of Core Engines (`src/engine/`)

### 5.1 H3 Multi-Signal Clustering (`src/engine/spatial/clustering.ts`)
Each unresolved incident $i$ at $(\phi_i, \lambda_i)$ is mapped to an Uber H3 Resolution 8 index $h_i = \text{latLngToCell}(\phi_i, \lambda_i, 8)$.  
Two incidents $A$ and $B$ form an edge in the Union-Find clustering graph **if and only if**:
1. **Spatial Proximity:** $h_B \in \text{gridDisk}(h_A, 1)$ **and** $d_{\text{haversine}}(A, B) \le 850\text{ m}$.
2. **Semantic Compatibility:** $\text{category}_A = \text{category}_B$ (prevents unrelated issues—e.g. garbage, sewage, streetlight at Aminabad—from falsely merging).
3. **Temporal Window:** $|t_A - t_B| \le 72\text{ hours}$.

Connected components yield cluster polygon boundaries via `cellsToMultiPolygon(uniqueCells, true)`.

### 5.2 Explainable 0–100 Priority Scoring (`src/engine/spatial/scoring.ts`)
Every cluster receives a deterministic score $P \in [0, 100]$ decomposed into four transparent factors:

$$P = \min\Big(100,\; S_{\text{sev}} + S_{\text{corr}} + S_{\text{zone}} + S_{\text{age}}\Big)$$

1. **Severity Impact ($S_{\text{sev}} \in [0, 35]$):** Maximum severity in cluster (`low = 8`, `medium = 16`, `high = 26`, `critical = 35`).
2. **Citizen Corroboration ($S_{\text{corr}} \in [0, 25]$):** $\min(25,\; 5 + 5 \cdot (n - 1))$ where $n$ is the number of independent corroborating reports.
3. **Sensitive Zone Proximity ($S_{\text{zone}} \in [0, 20]$):** Distance $d$ from cluster centroid to nearest hospital, school, transit hub, or panchayat bhavan (`d <= 250m → 20`, `<= 600m → 12`, `<= 1200m → 5`, else `0`).
4. **Open Age Escalation ($S_{\text{age}} \in [0, 20]$):** $\min(20,\; 2 \cdot \lfloor \Delta t_{\text{hours}} / 6 \rfloor)$ where $\Delta t_{\text{hours}}$ is elapsed time since the oldest unresolved report in the cluster.

### 5.3 CVRP Routing: Clarke-Wright Savings + Urgency-Aware 2-Opt vs. FIFO (`src/engine/vrp/solver.ts`)
1. **Shared Feasibility Pre-Filter:** Both FIFO and Optimized solvers operate on the identical pre-filtered assignable cluster set (`filterAssignableClusters`), where each cluster's demand is $q_c = \min(4, \max(1, \lceil n_c / 2 \rceil))$. Clusters lacking a capable non-maintenance vehicle or exceeding capacity are flagged in `unassignedClusters`.
2. **Composite Objective:**
   $$J(\pi) = \sum_{r \in \pi} D(r) + 0.04 \sum_{c \in \pi} \left(P_c \cdot \text{arrivalMin}_c\right)$$
   This balances total route kilometers $D(r)$ with urgency-weighted response delay (with `STOP_SERVICE_DURATION_MIN = 3` minutes per stop).
3. **Optimization Pipeline:**
   - **Priority-Seeded Insertion + Per-Vehicle Clarke-Wright Savings:** Computes pairwise savings $S(i, j) = d(\text{depot}, i) + d(\text{depot}, j) - d(i, j)$ and tests forward vs. reversed tour orientation because urgency-weighted delay is asymmetric.
   - **Local Search (`improveWithLocalSearch`):** Iteratively applies intra-route urgency-aware 2-Opt reversals, cross-route single-stop Relocate moves, and cross-route 1-1 Swaps respecting vehicle capabilities and `capacityUnits`.
   - **Dominance Floor:** Evaluates the FIFO assignment under $J(\pi_{\text{FIFO}})$; if $J(\pi_{\text{opt}}) > J(\pi_{\text{FIFO}})$ on any edge-case graph, adopts the lower-cost solution and records `telemetry.fifoFloorApplied = true`.
4. **OSRM & UP Circuity Fallback (`src/engine/routing/osrm.ts`):** Queries `${OSRM_BASE_URL}/table/v1/driving/` with strict `lng,lat` coordinates, `200`-entry / `15 min` LRU+TTL cache, `2500 ms` timeout, and up to `2` retries on 5xx/network errors. When OSRM is unconfigured or returns `NoRoute`, falls back per-leg using $d_{\text{approx}} = 1.32 \cdot d_{\text{haversine}}$ at $28\text{ km/h}$ (`routingSource: 'approximate-fallback'`).

### 5.4 Gemini AI Triage, Local Fallback & Human Override (`src/engine/triage/`)
- **Primary (`gemini.ts`):** Calls `@google/genai` `client.interactions.create` (`model: gemini-3.5-flash-lite`, `store: false`) with sanitized JSON Schema (`$schema`/`$id`/`definitions` stripped) and raw base64 image payload (`data:<mime>;base64,` prefix stripped), validated through `TriageOutputSchema` (Zod).
- **Fallback (`fallback.ts`):** On missing `GEMINI_API_KEY`, timeout (`8000 ms`), HTTP `429`/`5xx`, or malformed output, `classifyIncidentFallback` runs deterministic bilingual keyword rules (Devanagari Hindi, Hinglish, English) plus sensitive-zone detection (`near_hospital`, `near_school`, `near_transit_hub`, `near_panchayat_bhavan`), returning `classificationSource: 'local-fallback'`.
- **Authority & Override (`validation.ts`, `override.ts`):** Citizen submissions cannot specify severity or urgency (`CreateIncidentSchema` strips them). Authenticated operators override category/severity/urgency via `POST /api/incidents/[id]/verify`, recording an immutable `triage_overridden` entry in `audit_logs` with `classificationSource: 'human-override'`.

---

## 6. UI Wireframes

### 6.1 Citizen PWA (`/report` — Mobile-First Hindi Default)

```
+---------------------------------------------------+
| [NP] नगरपल्स यूपी (NagarPulse UP)  [हिंदी/English] |
| [ऑनलाइन / ऑफ़लाइन स्थिति]     [स्थिति देखें (Lookup)] |
+---------------------------------------------------+
| चरण: [1. समस्या चुनें] -> [2. जगह] -> [3. जानकारी] |
+---------------------------------------------------+
| Step 1: समस्या चुनें (Choose Problem Type)          |
|  +--------------------+  +--------------------+   |
|  | [गड्ढा / टूटी सड़क] |  | [कूड़ा / गंदगी]     |   |
|  +--------------------+  +--------------------+   |
|  | [नाला / जलभराव]    |  | [स्ट्रीट लाइट बंद]  |   |
|  +--------------------+  +--------------------+   |
|  | [पेयजल समस्या]      |  | [आपात खतरा]         |   |
|  +--------------------+  +--------------------+   |
|                                   [आगे बढ़ें ->]  |
+---------------------------------------------------+
| Step 2: जगह बताएं (Urban Ward OR Rural Cascade)   |
|  शहर: [Lucknow v]   क्षेत्र: (शहरी) / (ग्रामीण)    |
|  Rural: District -> Block -> Gram Panchayat ->     |
|         Village -> Landmark + [GPS] + Pin Picker   |
|  [x] मेरी शिकायत गोपनीय रखें (isPrivate)          |
+---------------------------------------------------+
| Step 3: जानकारी दें                                |
|  [समस्या का विवरण...]     [आवाज़ से लिखें (Mic)]  |
|  [फ़ोटो अपलोड (<= 2MB JPEG/PNG/WebP)]             |
|  [नाम (वैकल्पिक)]  [फ़ोन (वैकल्पिक)]               |
|                        [शिकायत दर्ज करें (Submit)] |
+---------------------------------------------------+
| [Offline Drafts Bar: Pending / Needs Edit / Retry] |
+---------------------------------------------------+
```

### 6.2 Municipal Command Dashboard (`/` — Desktop 5-Tab Console)

```
+-----------------------------------------------------------------------------+
| [NP] NagarPulse UP — Municipal Command    [DEMO DATA] [SIMULATED FLEET]     |
| [SSE Live]  City: [Lucknow (LKO) v]  dispatcher (dispatcher)  [/report] Out |
| [Overview]  [Reports]  [Map]  [Vehicles]  [Route Optimization]              |
+-----------------------------------------------------------------------------+
| Overview: KPIs (Total, Open, Dispatched, Resolved, Clusters, Fleet Ready)   |
|           Explainable H3 Res-8 Priority Breakdown Bars + Recent Audit Logs  |
+-----------------------------------------------------------------------------+
| Reports:  Search + Status/Category Filters + Thumbnail (/api/incidents/id/  |
|           image) + Source Badge (Gemini / Local Fallback / Human Override)  |
|           + [Verify/Override] Modal + [Resolve] Modal                       |
+-----------------------------------------------------------------------------+
| Map:      [H3 Hotspots] [Optimized Routes] [FIFO Baseline] [Live Fleet]     |
|           MapLibre GL v6 + @deck.gl/core Canvas (or 2D Vector SVG Fallback) |
|           Click-to-Inspect Cluster Priority Factors or Incident Details     |
+-----------------------------------------------------------------------------+
| Vehicles: Live 1s Simulation Cards (Progress %, Stop i/N, Lat/Lng, ETA)     |
+-----------------------------------------------------------------------------+
| Route Optimization: [Optimize Dispatch]  [Admin: Reset | Export Audit Log]  |
|   FIFO Baseline (km, min, urgency delay) vs Clarke-Wright + 2-Opt (% saved) |
|   Expandable Solver Telemetry (Iterations, 2-Opt Swaps, Relocates, Floor)   |
+-----------------------------------------------------------------------------+
```

---

## 7. Production Deployment Instructions (Vercel / Cloud Run + Neon + Gemini + OSRM)

### Step 1: Provision Neon PostgreSQL
1. Create a Neon project and obtain your pooled `DATABASE_URL` (`postgresql://user:pass@ep-xxx-pooler.region.aws.neon.tech/nagarpulse?sslmode=require`).
2. Apply schema and optional demo dataset from your CI or local workstation:
   ```bash
   DATABASE_URL="postgresql://..." npm run db:migrate
   DATABASE_URL="postgresql://..." npm run db:seed   # optional demo dataset
   ```

### Step 2: Configure Environment Secrets
Set the following environment variables on Vercel or Google Cloud Run:
- `DATABASE_URL`: Neon pooled PostgreSQL connection string.
- `SESSION_SECRET`: Cryptographically random secret (`>= 16` characters; production fails closed if unset unless `ALLOW_DEMO_SESSION_SECRET=true`).
- `OPERATOR_CREDENTIALS_JSON`: Production JSON array of `{ username, password, role, name }` replacing demo defaults.
- `GEMINI_API_KEY` (optional): Google AI Studio / Gemini API key for live multimodal triage.
- `GEMINI_MODEL` (optional): Defaults to `gemini-3.5-flash-lite`.
- `OSRM_BASE_URL` (optional): Self-hosted Uttar Pradesh OSRM instance URL (e.g., `https://osrm-up.example.com`).
- `AUTO_SEED_DEMO` (optional): Set to `false` in non-demo production if you run migrations/seeds explicitly.

### Step 3A: Deploy to Vercel
```bash
npm ci
npm run build
# Connect repository to Vercel (Node.js 24 runtime, Next.js framework preset)
```

### Step 3B: Deploy to Google Cloud Run (Source / Container)
```bash
npm ci && npm run build
gcloud run deploy nagarpulse-up \
  --source . \
  --region asia-south1 \
  --set-env-vars "NODE_ENV=production,GEMINI_MODEL=gemini-3.5-flash-lite"
```
> **Note:** On Cloud Run, set `--max-instances=1` (or back rate-limiter/SSE bus with Redis) if strict single-instance in-memory SSE fan-out is desired, or swap `src/lib/sse-bus.ts` / `rate-limit.ts` to Redis for multi-instance horizontal scaling.
