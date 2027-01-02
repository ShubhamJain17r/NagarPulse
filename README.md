# NagarPulse UP (नगरपल्स यूपी)

![Next.js 16](https://img.shields.io/badge/Next.js-16-0b1628?logo=next.js)
![TypeScript](https://img.shields.io/badge/TypeScript-6.0-0d9488?logo=typescript&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-Neon-0284c7?logo=postgresql&logoColor=white)
![Gemini AI](https://img.shields.io/badge/Gemini-3.5--flash--lite-d97706)
![Tests](https://img.shields.io/badge/Tests-71%20Unit%20%2B%2010%20E2E-10b981)
![License](https://img.shields.io/badge/License-MIT-slate)

**GIS Civic Problem Reporting & Municipal Response Platform for Uttar Pradesh**

**Live Deployment (Vercel):** [https://nagarpulse-theta.vercel.app](https://nagarpulse-theta.vercel.app)  
- Citizen PWA (Hindi-first): [https://nagarpulse-theta.vercel.app/report](https://nagarpulse-theta.vercel.app/report)  
- Municipal Command Dashboard: [https://nagarpulse-theta.vercel.app/](https://nagarpulse-theta.vercel.app/)

NagarPulse UP connects an **everyday Hindi-first, offline-capable Citizen PWA (`/report`)** with a **role-gated Municipal Command Dashboard (`/`)** powered by H3 spatial clustering, explainable `0–100` priority scoring, multimodal Gemini AI triage (with bilingual local fallback), capacity-constrained CVRP dispatch optimization (Clarke-Wright + Urgency-Aware 2-Opt vs. FIFO baseline), and PostgreSQL persistence (`pg` / Neon / embedded PGlite).

---

## Highlights

### Citizen Reporting PWA (`/report`)
- **Everyday Hindi Default (`hi`) + Instant `हिंदी / English` Toggle:** Zero technical jargon (`H3`, `CVRP`, `PostgreSQL`, etc. never shown to citizens).
- **3-Step Guided Flow:**
  1. `समस्या चुनें` — 6 clear civic categories (`pothole`, `garbage`, `drainage`, `streetlight`, `water_supply`, `hazard`).
  2. `जगह बताएं` — Supports both **Urban Wards** and **Uttar Pradesh Rural Hierarchies** (`District → Block → Gram Panchayat → Village → Landmark`), optional GPS, clickable `WardPinPicker`, and a privacy toggle (`isPrivate`).
  3. `जानकारी दें` — Text description, optional Web Speech API voice dictation, optional photo upload (`<= 2 MB` JPEG/PNG/WebP verified by magic bytes), and optional contact details.
- **Offline Resilience:** Service Worker (`public/sw.js`) caches `/report` + static assets; IndexedDB (`src/lib/offline-queue.ts`) saves drafts with a persistent `idempotencyKey`, auto-syncs on reconnect, and halts auto-retries on `400`/`413`/`422` validation errors (`needs_edit`).
- **PII-Free Tracking Lookup:** Citizens track status via unguessable Crockford Base32 codes (`NP-LKO-7F3K9M`). Reporter PII (`reporterName`, `reporterPhone`) is never returned on public routes, and private reports (`isPrivate: true`) return minimal status-only fields.

### Municipal Command Dashboard (`/`)
- **Dark-Navy GovTech Control Room:** Collapsible sidebar with 5 workspaces (`Overview`, `Reports`, `Map`, `Vehicles`, and `Route Optimization`), live **Recharts** analytics, sortable `Reports` data table with portal `SlideOverDrawer`, and replayable simulated fleet controls.
- **GIS Hotspots & Fleet Map (`MapPanel`):** MapLibre GL v6 + `@deck.gl/core` `Deck` overlay on **OpenFreeMap Liberty** street tiles (with automatic offline `UP_OFFLINE_MAP_STYLE` and 2D SVG WebGL fallback), auto-fitted bounds, road-snapped OSRM polylines, offset orange `FIFO Baseline` vs. cyan `Optimized Routes`, and anti-collision fleet labels.
- **Explainable `0–100` Priority Scoring:** Transparent breakdown across Severity (`0–35`), Citizen Corroboration (`0–25`), Sensitive Zone Proximity (`0–20` near hospitals/schools/transit/panchayat bhawans), and Open Age Escalation (`0–20`).
- **FIFO vs. Clarke-Wright + 2-Opt CVRP + What-If Simulator:** Evaluates both solvers on the identical feasibility-filtered cluster set (`>15%` real distance savings + `>60%` urgency-delay reduction on Lucknow demo fixtures) with a mathematical dominance floor, expandable solver telemetry, and a read-only **What-If Crew Capacity & Monsoon Surge Simulator** (`POST /api/dispatch/simulate`).
- **Role-Based Security & Real-Time Sync:** HMAC-SHA256 `HttpOnly` cookie sessions (`dispatcher` vs. `admin` RBAC), server-side triage authority, immutable `audit_logs`, batched `UNNEST` PostgreSQL writes, and gracefully rotating `/api/stream` SSE with silent polling fallback.

---

## Architecture Summary

| Layer | Directory / Key Files | Responsibility |
| :--- | :--- | :--- |
| **Domain Engines** *(Zero React/Next/DOM)* | `src/engine/spatial/`, `vrp/`, `routing/`, `simulation/`, `triage/` | H3 multi-signal clustering, `0–100` scoring, OSRM LRU/fallback client, Clarke-Wright + 2-Opt solver, deterministic fleet sim, `@google/genai` + bilingual fallback |
| **Persistence & Seed** | `db/migrations/001_init.sql`, `src/db/`, `src/data/` | 7 PostgreSQL tables, 6 indexes, dual `pg.Pool` / `@electric-sql/pglite` client, UP urban/rural datasets |
| **API & Security** | `src/app/api/**`, `src/lib/` | 14 Route Handlers, HMAC auth & RBAC, sliding-window rate limits, bounded `413` & magic-byte upload guards, Zod schemas, global SSE bus |
| **Frontend UI & PWA** | `src/app/report/`, `src/app/page.tsx`, `src/components/`, `public/sw.js` | Hindi-first PWA, Service Worker, IndexedDB queue, 5-tab Municipal Console, MapLibre + deck.gl |

---

## Quickstart & Setup

### Prerequisites
- **Node.js** `24.x` (`v24.19.0` verified), **npm** `11.x`, **Git** `2.53+`
- External PostgreSQL, Docker, and `GEMINI_API_KEY` are **optional**—the app runs deterministically offline via embedded `@electric-sql/pglite` and local fallbacks.

### Run Locally
```bash
# 1. Install dependencies
npm install

# 2. Optional: copy environment template
cp .env.example .env.local

# 3. Apply PostgreSQL migrations and seed UP demo data (.data/pglite)
npm run db:migrate     # Apply PostgreSQL schema migrations
npm run db:seed        # Seed UP demo data if empty (.data/pglite)
npm run db:reseed-demo # Refresh demo fixtures while keeping real citizen reports

# 4. Start development server
npm run dev
```

- Citizen PWA: [http://localhost:3000/report](http://localhost:3000/report)
- Municipal Command Dashboard: [http://localhost:3000/](http://localhost:3000/)

### Verification Commands
```bash
npm run typecheck    # tsc --noEmit
npm run lint         # eslint .
npm test             # vitest run (7 test files, 71 tests)
npm run build        # next build (production bundle)
npm run test:e2e     # playwright test (10 tests across Desktop 1280x800 & Mobile 390x844)
```
*(Run `npx playwright install chromium` once before `npm run test:e2e` if Chromium is not yet installed.)*

---

## Environment Variables (`.env.example`)

| Variable | Default / Behavior when Unset | Description |
| :--- | :--- | :--- |
| `DATABASE_URL` | Embedded PGlite (`.data/pglite`, or `memory://` in tests) | PostgreSQL / Neon connection string |
| `GEMINI_API_KEY` | Deterministic bilingual `local-fallback` | Google GenAI API key for `@google/genai` Interactions API |
| `GEMINI_MODEL` | `gemini-3.5-flash-lite` | Gemini model identifier |
| `OSRM_BASE_URL` | Haversine $\times 1.32$ UP road circuity at `28 km/h` | Optional OSRM routing server base URL |
| `SESSION_SECRET` | Dev fallback secret (required `>= 16` chars in prod) | HMAC-SHA256 signing secret for `nagarpulse_session` |
| `ALLOW_DEMO_SESSION_SECRET` | `false` | Set `true` only for demo production builds without `SESSION_SECRET` |
| `OPERATOR_CREDENTIALS_JSON` | Built-in demo `dispatcher` and `admin` accounts | JSON array overriding operator credentials |
| `NEXT_PUBLIC_MAP_STYLE_URL` | Embedded `UP_OFFLINE_MAP_STYLE` | Optional external MapLibre style JSON URL |

---

## Demo Operator Credentials

> **DEMO DISCLOSURE (`DEMO DATA` & `SIMULATED FLEET`):**  
> All pre-seeded incidents, municipal depots, vehicle specifications, route telemetry, and operator accounts below are **demonstration fixtures** (`isDemoData: true`) visibly labeled `DEMO DATA` and `SIMULATED FLEET` in the dashboard.

| Role | Username | Password | Permissions |
| :--- | :--- | :--- | :--- |
| **Dispatcher** (`dispatcher`) | `dispatcher` | `NagarPulse@2026` | View all tabs & photos, verify/override triage, optimize dispatch, resolve incidents |
| **Admin** (`admin`) | `admin` | `AdminPulse@2026` | All dispatcher permissions + `Reset Demo Dispatch` (`/api/dispatch/reset`) & `Export Audit Log` (`/api/audit/export`) |

*(Quick-fill buttons for both demo roles are available on the `/` Login Gate.)*

---

## Data & Attribution

- **Geographic Coordinates & Place Centers:** Municipal ward, city, and highway coordinates for Lucknow (`LKO`), Varanasi (`VNS`), and Kanpur (`KNU`) are derived from **OpenStreetMap Nominatim** place centers (ODbL).
- **Administrative Hierarchies:** Urban ward names and rural Uttar Pradesh administrative hierarchies (`District → Block → Gram Panchayat → Village`) follow **Census of India** and **Local Government Directory (LGD), Ministry of Panchayati Raj** Uttar Pradesh administrative nomenclature (`src/data/up-locations.ts`).
- **Demo Notice:** The 18 civic complaints, 6 municipal vehicles, and initial Lucknow dispatch snapshot in `src/data/demo-seed.ts` are synthetic hackathon demonstration records tagged `isDemoData: true`.

---

## Documentation Index

### Hackathon Submission & Release Docs (`main` & `develop`)
- [`docs/architecture.md`](./docs/architecture.md) — System architecture, data-flow & schema diagrams, H3/CVRP/Gemini math, wireframes, and deployment guide
- [`docs/demo-script.md`](./docs/demo-script.md) — 2:40 live/recorded hackathon demonstration script
- [`docs/GEO_DATA_PROVENANCE.md`](./docs/GEO_DATA_PROVENANCE.md) — UP urban/rural location inventory, OSM/Census/LGD attribution, and `DEMO DATA` disclaimers
- [`docs/USABILITY_RESULTS.md`](./docs/USABILITY_RESULTS.md) — Mobile/desktop UX audit results and real-user Hindi walkthrough log
- [`docs/DECISIONS.md`](./docs/DECISIONS.md) — ADRs 001–006 (Neon vs. Supabase, Gemini Interactions API, MapLibre/deck.gl integration)
- [`docs/QA_CHECKLIST.md`](./docs/QA_CHECKLIST.md) — Verified build, Vitest, Playwright E2E, live Vercel/Neon QA, and security/RBAC audit

### Development-Phase Docs (`develop` branch only)
- `docs/PROJECT_STATUS.md` — Detailed milestone status, live QA log, and next steps
- `docs/IMPLEMENTATION_CHECKLIST.md` — M0–M5 & R1–R5 implementation map
- `docs/DEVELOPMENT_ENVIRONMENT.md` — Tooling, PGlite/Docker setup, proxy notes, and env configuration
- `docs/CONTRIBUTING.md` — Git workflow, engine boundary rules, security/PII checklist, and PR gates
- `docs/USABILITY_TESTING_GUIDE.md` — 6-step Hindi phone walkthrough script for testers

---

## Contributors & Development Disclosure

- **Team Kasukabe Defence Group (Hack Uttar Pradesh 2026):**
  - **Shubham Jain** (`ShubhamJain17r`) — Project Lead, Product Architecture, Neon/Vercel Deployment & Live QA ([GitHub](https://github.com/ShubhamJain17r/NagarPulse))
  - **Snow Jain** — Service-Flow UI/Analytics Patterns, What-If Simulation Concept & System Design Review
  - **Arsh Jain** — Team Contributor & Evaluation Support
  - **Samriddhi Dwivedi** — Team Contributor & Evaluation Support
- **License:** [MIT](./LICENSE)
- **AI-Assisted Engineering Disclosure:** Core implementation, test suites, documentation scaffolding, and automated browser QA were developed collaboratively with AI coding assistance (Google Antigravity multi-agent workflow), reviewed and validated against live Neon PostgreSQL, live Gemini API (`gemini-3.5-flash-lite`), and Vercel Production deployment.
