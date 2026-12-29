# Contributing Guide (`CONTRIBUTING.md`) — NagarPulse UP

## 1. Git Branching & Commit Workflow

- **`main`**: Release baseline branch. **Never commit directly to `main`**; it stays untouched at the clean initial baseline (`e3f5a8c`) until a final approved release.
- **`develop`**: Active integration branch. All completed milestones merge into `develop` using `--no-ff`.
- **Working branches** (branched from `develop`):
  - `feature/*` — New capabilities (e.g., `feature/domain-engines`, `feature/citizen-pwa`)
  - `fix/*` — Targeted bug fixes (e.g., `fix/pwa-map-worker`)
  - `test/*` — Dedicated unit, integration, or browser E2E suites (e.g., `test/api-db`, `test/playwright-e2e`)
  - `docs/*` — Documentation and hackathon deliverables (e.g., `docs/hackathon-deliverables`)

### Conventional Commits
All commits MUST follow `<type>(<scope>): <imperative summary>`:
- `feat(spatial): ...`
- `fix(pwa): ...`
- `test(vrp): ...`
- `docs(adr): ...`
- `chore(config): ...`
- `refactor(spatial): ...`
- `merge: integrate <branch> into develop`

> **Concurrency Rule:** Git shares a single `.git/index` and `HEAD`. Never run parallel `git checkout` or `git commit` operations in the same working tree.

---

## 2. Architecture & Code Quality Boundaries

1. **React-Independent `src/engine/` Rule:**
   - Modules under `src/engine/` (`spatial/`, `vrp/`, `routing/`, `simulation/`, `triage/`) MUST NEVER import `react`, `react-dom`, `next`, or reference `window`, `document`, or `localStorage`.
   - This architectural boundary is actively enforced by `tests/engine/spatial.test.ts`.
2. **Driver Parity (`src/db/`):**
   - Write standard PostgreSQL SQL compatible with both `pg` and `@electric-sql/pglite`.
   - Always use `toCount()`, `toIsoTimestamp()`, and `parseJsonColumn()` (`src/db/normalize.ts`) when reading aggregates, timestamps, or JSONB columns.
3. **No Copied Core Logic:**
   - Per integrity rules, all spatial clustering, CVRP optimization, fleet simulation, and fallback triage logic must remain original engineering authored inside this repository.

---

## 3. Security, PII & Accessibility Checklist for PRs

- [ ] **Auth & RBAC:** Municipal endpoints call `requireOperator(request)` (`401` unauthenticated) and `requireAdmin(request)` (`403` for non-admin).
- [ ] **Zero PII Leakage:** Public endpoints (`/api/state?view=public`, `/api/incidents/lookup`) and SSE events NEVER expose `reporterName`, `reporterPhone`, `image_data_url`, `auditLogs`, or `aiReasoning`. Private reports (`is_private = true`) return minimal status-only fields on lookup.
- [ ] **Server Authority:** Client-submitted `severity`, `urgencyScore`, `classificationSource`, and `humanVerified` are stripped by Zod (`CreateIncidentSchema`).
- [ ] **Bounded Uploads:** Image uploads check raw body size (`<= 3.2 MB` -> `413`), decoded size (`<= 2 MB`), and JPEG/PNG/WebP magic bytes (`src/lib/upload.ts`), and serve via authenticated `GET /api/incidents/[id]/image` with `X-Content-Type-Options: nosniff`.
- [ ] **Hydration & Accessibility:** No `typeof window` / `navigator.onLine` branching during initial SSR render; preserve `lang="hi"`/`lang="en"`, semantic landmarks, `<label for>`, and `>= 44x44px` touch targets.

---

## 4. Required Verification Gates Before Merging to `develop`

```bash
npm run typecheck
npm run lint
npm test
npm run build
npm run test:e2e   # Required whenever UI, PWA, Map, or API routes change
```
