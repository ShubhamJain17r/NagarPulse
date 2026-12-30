# Development Environment Guide (`DEVELOPMENT_ENVIRONMENT.md`) — NagarPulse UP

## 1. Verified Tooling Baseline

| Tool | Verified Version | Purpose |
| :--- | :--- | :--- |
| **Node.js** | `v24.19.0` | JavaScript runtime (LTS/Current) |
| **npm** | `11.17.0` | Package management & script runner |
| **Git** | `2.53.0` | Branching (`develop`, feature branches, `main` baseline) |
| **Next.js** | `16.5.3` (Turbopack) | App Router full-stack React framework |
| **TypeScript** | `6.0.3` (`strict: true`) | Static type checking |
| **Vitest** | `5.1.2` | Engine, DB, and API unit/integration tests |
| **Playwright** | `1.66.1` (`@playwright/test`) | Desktop & Mobile Chromium E2E tests |
| **Embedded PostgreSQL** | `@electric-sql/pglite@0.6.4` | Zero-config SQL engine when `DATABASE_URL` is unset |

---

## 2. Quick Local Setup (Zero External Credentials Required)

```bash
# 1. Clone or open repository root (/home/shubham/Projects/Hack UP)
npm install

# 2. Optional: Copy environment template if overriding defaults
cp .env.example .env.local

# 3. Run PostgreSQL schema migration + idempotent demo seed against .data/pglite
npm run db:migrate
npm run db:seed

# 4. Start development server (http://localhost:3000)
npm run dev
```

- Citizen PWA: `http://localhost:3000/report`
- Municipal Command Dashboard: `http://localhost:3000/`

---

## 3. Database Modes (PGlite vs. External PostgreSQL / Docker)

1. **Zero-Config Embedded PGlite (Default):**
   - Leave `DATABASE_URL` empty in `.env.local`.
   - Runtime persists PostgreSQL state to `.data/pglite` (overridable via `PGLITE_DATA_DIR`).
   - Vitest automatically uses `'memory://'` (`VITEST` / `NODE_ENV=test`) so tests never mutate `.data/pglite`.
2. **External PostgreSQL / Neon / Local Docker (Optional):**
   - If you prefer Docker or Neon locally, set `DATABASE_URL=postgresql://...` in `.env.local`.
   - Example optional Docker command:
     ```bash
     docker run --name nagarpulse-pg -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=nagarpulse -p 5432:5432 -d postgres:16
     DATABASE_URL="postgresql://postgres:postgres@localhost:5432/nagarpulse" npm run db:migrate
     DATABASE_URL="postgresql://postgres:postgres@localhost:5432/nagarpulse" npm run db:seed
     ```
   - Both modes execute the exact same DDL (`db/migrations/001_init.sql`) and parameterized SQL queries (`src/db/repository.ts`).

---

## 4. Playwright Browser Setup & Sandbox Proxy Note

Playwright E2E tests launch headless Chromium with SwiftShader software WebGL (`--use-gl=angle`, `--use-angle=swiftshader`) so MapLibre GL v6 + deck.gl render deterministically without hardware GPUs.

```bash
# Install Chromium browser binary (requires outbound network access once)
npx playwright install chromium
```

### Sandbox / Corporate Proxy `NO_PROXY` Note
In sandboxed or proxied Linux environments where `HTTP_PROXY` / `HTTPS_PROXY` are set, Playwright's `webServer` health check and Chromium requests to `http://localhost:3100` can fail with `502` or connection timeouts if routed through the proxy. `playwright.config.ts` explicitly clears `HTTP_PROXY`/`HTTPS_PROXY` and sets `NO_PROXY=localhost,127.0.0.1` for the E2E harness. If running manual `curl` checks locally against port `3000`, pass `--noproxy localhost,127.0.0.1` or export:
```bash
export NO_PROXY=localhost,127.0.0.1
```

---

## 5. Environment Variables (`.env.example`)

| Variable | Required? | Default / Fallback | Description |
| :--- | :--- | :--- | :--- |
| `DATABASE_URL` | Optional | `.data/pglite` (or `memory://` in tests) | PostgreSQL / Neon connection string |
| `PGLITE_DATA_DIR` | Optional | `.data/pglite` | Custom local directory for embedded PGlite |
| `GEMINI_API_KEY` | Optional | Bilingual rule-based `local-fallback` | Google AI API key for `@google/genai` Interactions API |
| `GEMINI_MODEL` | Optional | `gemini-3.5-flash-lite` | Gemini model ID passed to `interactions.create` |
| `OSRM_BASE_URL` | Optional | Haversine $\times 1.32$ circuity at `28 km/h` | OSRM driving router base URL |
| `SESSION_SECRET` | Prod only | Dev deterministic demo secret | HMAC-SHA256 cookie secret (`>= 16` chars in prod) |
| `ALLOW_DEMO_SESSION_SECRET` | Optional | `false` | Set `true` only for demo prod builds without `SESSION_SECRET` |
| `OPERATOR_CREDENTIALS_JSON` | Optional | Demo `dispatcher` & `admin` | JSON array overriding default demo credentials |
| `NEXT_PUBLIC_MAP_STYLE_URL` | Optional | `UP_OFFLINE_MAP_STYLE` | External MapLibre style URL override |
| `AUTO_SEED_DEMO` | Optional | `true` | Auto-seeds demo dataset on first boot when DB is empty |

---

## 6. Canonical npm Scripts (`package.json`)

```bash
npm run dev          # Start Next.js Turbopack dev server
npm run build        # Production build (next build)
npm run start        # Serve production build
npm run typecheck    # Strict TypeScript check (tsc --noEmit)
npm run lint         # ESLint across repository (eslint .)
npm test             # Run all 7 Vitest suites (68 tests)
npm run test:e2e     # Run Playwright E2E across Desktop (1280x800) & Mobile (390x844) — 10 tests
npm run db:migrate   # Apply db/migrations/*.sql idempotently
npm run db:seed      # Seed Lucknow, Varanasi, Kanpur + rural UP demo dataset
```
