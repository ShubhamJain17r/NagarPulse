# Hackathon Demo Script (`demo-script.md`) — NagarPulse UP

**Target Runtime:** 2 minutes 40 seconds (fits cleanly inside a 2:30–3:00 hackathon pitch window)  
**Live URLs (Recommended for Judging):**
- Citizen PWA (`/report`): [https://nagarpulse-theta.vercel.app/report](https://nagarpulse-theta.vercel.app/report)
- Municipal Command Dashboard (`/`): [https://nagarpulse-theta.vercel.app/](https://nagarpulse-theta.vercel.app/)

**Pre-Demo Local Fallback (Optional):**
```bash
npm run db:migrate && npm run db:seed
npm run dev
```
Open two browser tabs side-by-side (mobile `390x844` frame for `/report` and desktop `1280x800` for `/`). *(Tip: Keep existing live Neon test reports like `NP-LKO-2MVQKT` and `NP-LKO-F38EXA` as live persistence proof, or use **Admin → Reset Demo Dispatch** before presenting if you want a fresh dispatch state.)*

---

## `0:00 – 0:30` | Hook & Civic Problem

> **Narration:**  
> "Across Uttar Pradesh—from Lucknow's arterial crossings to Gram Panchayats in Bakshi Ka Talab and Pindra—two problems slow down municipal response: citizens face English-only, connectivity-fragile portals, while control rooms dispatch crews First-In-First-Out without spatial deduplication or urgency awareness.  
> **NagarPulse UP** solves both: an offline-capable, Hindi-first Citizen PWA connected in real time to an H3-clustered, CVRP-optimized municipal command center."

- **Visual:** Split view showing `/report` in mobile frame (`390x844`) alongside `/` LoginGate (`1280x800`).

---

## `0:30 – 1:20` | Citizen PWA (`/report`) — Hindi Default, Rural Cascade & Offline Recovery

1. **Everyday Hindi & Bilingual Toggle (`0:30 – 0:42`):**
   - Point out default Hindi interface (`नगरपल्स यूपी`, `समस्या चुनें`) with zero technical jargon (`H3`, `CVRP`, `PostgreSQL`).
   - Tap `हिंदी / English` once to show instant bilingual switching, then toggle back to `हिंदी`.
2. **Rural Hierarchy + Privacy Mode (`0:42 – 1:00`):**
   - Select `पेयजल समस्या` (`water_supply`) → `आगे बढ़ें`.
   - Switch area toggle to `ग्रामीण (Rural)` and walk through the cascading UP hierarchy (`District: Lucknow → Block: Bakshi Ka Talab → Gram Panchayat: Itaunja → Village: Itaunja Khas`).
   - Check `"मेरी शिकायत गोपनीय रखें"` (`isPrivate`), proceed to Step 3, enter a Hindi description (`इटौंजा PHC के पास पाइपलाइन लीक`), optionally attach a photo, and submit.
   - Highlight the unguessable tracking code (`NP-LKO-XXXXXX`) and open `स्थिति देखें` (Lookup Drawer) to prove private reports return status-only metadata with zero PII (`reporterName`/`reporterPhone` never exposed).
3. **Offline PWA Recovery (`1:00 – 1:20`):**
   - Toggle browser DevTools to **Offline** and reload `/report`—the Service Worker serves `/report` cleanly with the offline banner visible.
   - Submit a quick pothole report (`ऑफ़लाइन सड़क गड्ढा`), showing it queued in the **Offline Drafts Bar** (`IndexedDB`) with a persistent `idempotencyKey`.
   - Restore **Online**—the draft auto-flushes idempotently and clears into a live `NP-LKO-*` reference code.

---

## `1:20 – 2:30` | Municipal Command Dashboard (`/`) — GIS Hotspots, CVRP & Triage

1. **Operator Auth & Demo Transparency (`1:20 – 1:32`):**
   - On `/`, click **Fill Dispatcher** (`DEMO OPERATOR CREDENTIALS`) and **Sign In to Control Room**.
   - Point out the prominent **`DEMO DATA`**, **`SIMULATED FLEET`**, and **`SSE Live`** indicators in the command header.
2. **Overview & Non-False-Merge H3 Clusters (`1:32 – 1:48`):**
   - In **Overview**, show the explainable `0–100` priority score breakdown bars (`Severity 0–35`, `Corroboration 0–25`, `Sensitive Zone 0–20`, `Open Age 0–20`)—noting how 3 pothole reports in Hazratganj cluster together while 3 *distinct* categories in Aminabad (`garbage`, `drainage`, `streetlight`) stay separate rather than falsely merging.
3. **MapLibre + deck.gl GIS & Live Fleet (`1:48 – 2:05`):**
   - **Presenter cue:** Switch to **Map** (`Lucknow (LKO)`), toggle **FIFO Baseline** (orange) vs **Optimized Routes** (cyan) and **H3 Hotspots** + **Live Fleet**, then click a hotspot in the **Inspect Hotspots** bar below the map to open its breakdown cleanly.
   - Switch briefly to **Vehicles** to show 1-second deterministic telemetry (`UP32-NG-101`, progress `%`, stop count, live coordinates, ETA).
4. **CVRP Optimization, What-If Surge Simulator & Telemetry (`2:05 – 2:20`):**
   - Open **Route Optimization** and click **Optimize Dispatch (LKO)**.
   - Show side-by-side **FIFO Baseline** vs **Optimized (Clarke-Wright + 2-Opt)** cards + **Recharts comparison chart** (`~15.7%` real distance savings, `~63%` urgency delay reduction), expand **Solver Telemetry**, and run the **What-If Crew Capacity & Monsoon Surge Simulator** (`1.5×` demand + disable 1 truck or add `+1` rapid-response van).
   - Note that Admin-only **Reset Demo Dispatch** / **Export Audit Log** buttons are RBAC-locked (`403` enforced server-side for `dispatcher`).
5. **Human Triage Override & Resolution (`2:20 – 2:30`):**
   - Open **Reports**, click **Verify / Override** on the newly submitted report (**`Gemini AI` badge** when live `gemini-3.5-flash-lite` responds, or `Local Fallback` automatically if rate-limited/offline), escalate severity to `critical` (`Human Override` badge), and **Resolve**—demonstrating cluster priority recomputation and immutable audit logging.

---

## `2:30 – 2:50` | Architecture, Fallbacks & Impact

> **Narration:**  
> "Under the hood, NagarPulse UP runs pure, React-independent domain engines in TypeScript, backed by standard PostgreSQL SQL on Neon in production (and zero-config embedded PGlite locally), live `@google/genai` multimodal triage (`gemini-3.5-flash-lite`) with deterministic Devanagari/Hinglish/English fallback, and OSRM routing with labeled UP road-circuity fallback—verified locally and live in Production on Vercel. Thank you!"
