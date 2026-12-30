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

## 2. Live Human First-Time-User Walkthrough (Pending Execution)

Use the 6-step Hindi prompt in `docs/USABILITY_TESTING_GUIDE.md` on an Android phone with 1–2 first-time Hindi-speaking users **without explaining the interface beforehand**, then record genuine observations below.

### Participant Log

| Participant | Date | Device / Network | Step 1 (Open) | Step 2 (Category) | Step 3 (Location) | Step 4 (Details) | Step 5 (Submit) | Step 6 (Ref Code) | Hesitations / Copy Fixes Noted |
| :--- | :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :--- |
| *Participant 1 (Pending)* | — | — | — | — | — | — | — | — | *To be filled after real-user phone test* |
| *Participant 2 (Pending)* | — | — | — | — | — | — | — | — | *To be filled after real-user phone test* |

### Summary of Follow-Up Changes
- *Record any Hindi wording, font-size, or button-label changes made in response to real-user feedback.*
