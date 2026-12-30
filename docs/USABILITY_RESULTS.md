# Citizen Usability Audit & Testing Log (`USABILITY_RESULTS.md`) — NagarPulse UP

This document records **verified** mobile/desktop browser usability checks on `/report` (`https://nagarpulse-theta.vercel.app/report`) and provides a structured log for **live human first-time-user walkthroughs**.

> **Integrity Notice:** Automated/browser-agent checks below are clearly separated from human participant observations. No human usability test results are fabricated.

---

## 1. Verified Automated & Live Mobile Browser Audit (`390x844` & `1280x800`)

| Check | Viewport | Status | Evidence / Fixes Applied |
| :--- | :--- | :---: | :--- |
| Hindi default & zero technical jargon (`H3`, `CVRP`, `PostgreSQL`, `OSRM`) | `390x844`, `1280x800` | **PASS** | Verified via Playwright (`tests/e2e/citizen-report.spec.ts`) and live browser audit on `nagarpulse-theta.vercel.app/report` |
| Instant `हिंदी / English` toggle | `390x844`, `1280x800` | **PASS** | Updates `lang` attribute, step headers, form labels, and lookup drawer cleanly |
| Urban & Rural UP cascading selectors (`District → Block → GP → Village`) | `390x844`, `1280x800` | **PASS** | Tested Lucknow urban wards and Bakshi Ka Talab / Mohanlalganj rural hierarchy |
| `WardPinPicker` pin separation & touch targets (`>= 44px` grid buttons) | `390x844`, `1280x800` | **PASS (Fixed)** | Replaced overlapping pill labels with numbered circular pins + non-overlapping responsive selector grid; added deterministic repulsion solver (`src/lib/pin-layout.ts`) and regression unit test (`tests/engine/pin-layout.test.ts`) so circles do not touch even on `390px` mobile |
| Live Gemini triage & confirmation reference code | `390x844`, `1280x800` | **PASS** | Submitted Hindi garbage complaint (`NP-LKO-F38EXA`, HTTP `201`) returning live `classificationSource: "gemini"` (`gemini-3.5-flash-lite`) |
| PII-free lookup & invalid-code guidance | `390x844`, `1280x800` | **PASS** | Valid code shows status without `reporterName`/`reporterPhone`; invalid format shows inline Hindi hint; non-existent code returns HTTP `404` |
| Offline Service Worker cache, draft queue & 4xx stop | `390x844`, `1280x800` | **PASS** | Verified via Playwright offline reload, IndexedDB draft auto-sync on reconnect, and `needs_edit` stop after HTTP `400` |
| Navigation from `/report` header link → `/` | `390x844`, `1280x800` | **PASS (Fixed)** | Added 6s `AbortController` timeout on `/api/auth/session` check in `DashboardClient.tsx` and Playwright regression test |

---

## 2. Live Real-User Hindi Walkthrough (`2026-12-30` on `https://nagarpulse-theta.vercel.app/report`)

Real complaints were submitted end-to-end against live Neon PostgreSQL and verified via `/api/incidents/lookup`:

### Recorded Submissions & Observations

| Submission | Reference Code | City | Privacy / Demo Flags | Status (Live Lookup) | Observations & UX Feedback |
| :--- | :--- | :---: | :--- | :---: | :--- |
| Walkthrough 1 (`2026-12-30 09:56 UTC`) | `NP-KNU-VEKJY7` | Kanpur (`KNU`) | `isPrivate: true`, `isDemoData: false` | `triaged` | Overall flow clear and easy to complete; public lookup properly masked private details with zero PII. |
| Walkthrough 2 (`2026-12-30 09:59 UTC`) | `NP-LKO-P3KHX2` | Lucknow (`LKO`) | `isPrivate: true`, `isDemoData: false` | `triaged` | Voice dictation worked, but when re-speaking or clearing mistaken voice text, users needed a simple one-tap erase / re-record option without overcomplicating the screen. |

### Follow-Up UI Improvement Shipped from Real Feedback
- Added minimal contextual Step 3 utilities in `src/components/citizen/CitizenReportClient.tsx` and `src/lib/i18n.ts` that stay **hidden while the box is empty** and appear only once text exists:
  - **`मिटाएँ` / `Clear`** (`clear-description-btn`) — stops active voice listening (if any) and clears the description text in one tap.
  - **`दोबारा बोलें` / `Re-record`** (`rerecord-voice-btn`, shown when speech recognition is supported) — clears mistaken dictation and immediately restarts voice capture.
- Covered with a Playwright regression assertion in `tests/e2e/citizen-report.spec.ts` across Desktop (`1280x800`) and Mobile (`390x844`).
