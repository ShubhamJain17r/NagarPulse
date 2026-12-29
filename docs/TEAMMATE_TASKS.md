# Minimal, Zero-Risk Task Plan for 3 Teammates — NagarPulse UP

This guide splits **safe, Markdown-only** tasks across your **3 teammates** so everyone makes genuine, useful Git contributions **without risking any breakage to the app, database, APIs, or Vercel deployment**.

> **Guardrail for All 3 Teammates:**
> **Do NOT edit** anything inside `src/`, `db/`, `tests/`, `scripts/`, `public/`, `package.json`, `package-lock.json`, `neon.ts`, or `.env*`.
> Only create or edit the **exact Markdown file(s)** assigned to you below.

---

## Setup (Same for Everyone)

```bash
git clone git@github.com:ShubhamJain17r/NagarPulse.git
cd NagarPulse
git checkout develop
git pull origin develop
```

*(If SSH is not set up, clone via HTTPS: `git clone https://github.com/ShubhamJain17r/NagarPulse.git`.)*

---

## Teammate 1 — Hindi Phone Usability Check

- **Branch:** `contrib/<github-username>/hindi-usability-notes`
- **File to CREATE (do not edit existing files):** `docs/USABILITY_RESULTS.md`
- **Task (~15–20 min):**
  1. Open `https://nagarpulse-theta.vercel.app/report` on a phone (or Chrome DevTools mobile view).
  2. Ask 1–2 Hindi-speaking friends/family members to follow the 6-step prompt in `docs/USABILITY_TESTING_GUIDE.md` **without explaining the UI**.
  3. Record where they tapped easily, hesitated, or had wording suggestions in `docs/USABILITY_RESULTS.md`.
- **Commands:**
  ```bash
  git checkout -b contrib/<github-username>/hindi-usability-notes develop
  # create and save docs/USABILITY_RESULTS.md
  git add docs/USABILITY_RESULTS.md
  git commit -m "docs(ux): record Hindi first-time-user usability results"
  git push -u origin contrib/<github-username>/hindi-usability-notes
  ```
- **PR:** Open a Pull Request on GitHub into **`develop`** (NOT `main`).

---

## Teammate 2 — Contributors Section & Demo Pitch Cues

- **Branch:** `contrib/<github-username>/contributors-and-pitch`
- **Files to EDIT:** `README.md` (add a **Team & Contributors** section at the bottom) and `docs/demo-script.md` (optional timing/speaker cues).
- **Task (~10–15 min):**
  1. Add a concise **Team & Contributors** table to the bottom of `README.md` listing each member's real name, GitHub username, and actual contribution (e.g., Architecture & Engineering, Hindi Usability Testing, Geo Data Provenance, Demo & QA).
  2. Add speaker names/handoff cues to `docs/demo-script.md` for your 2–3 minute live presentation.
- **Commands:**
  ```bash
  git checkout -b contrib/<github-username>/contributors-and-pitch develop
  # edit README.md and docs/demo-script.md
  git add README.md docs/demo-script.md
  git commit -m "docs: add team contributors table and demo speaker cues"
  git push -u origin contrib/<github-username>/contributors-and-pitch
  ```
- **PR:** Open a Pull Request on GitHub into **`develop`** (NOT `main`).

---

## Teammate 3 — Geographic Dataset Provenance & Demo Disclaimer Doc

- **Branch:** `contrib/<github-username>/geo-sources-doc`
- **File to CREATE (do not edit existing files):** `docs/GEO_DATA_PROVENANCE.md`
- **Task (~15 min):**
  1. Read-only inspect `src/data/up-locations.ts` (do **not** modify it!).
  2. Create `docs/GEO_DATA_PROVENANCE.md` summarizing the 3 cities (**Lucknow `LKO`**, **Varanasi `VNS`**, **Kanpur `KNU`**), their urban wards and rural UP hierarchy (`District → Block → Gram Panchayat → Village`), sensitive zones, approximate coordinate accuracy notes, and a clear disclaimer that seeded complaints and vehicle fleets are synthetic `DEMO DATA` / `SIMULATED FLEET`.
- **Commands:**
  ```bash
  git checkout -b contrib/<github-username>/geo-sources-doc develop
  # create and save docs/GEO_DATA_PROVENANCE.md
  git add docs/GEO_DATA_PROVENANCE.md
  git commit -m "docs(data): document UP geographic dataset provenance and demo disclaimers"
  git push -u origin contrib/<github-username>/geo-sources-doc
  ```
- **PR:** Open a Pull Request on GitHub into **`develop`** (NOT `main`).

---

## Merge Policy (Project Lead)
Review each PR diff on GitHub to confirm **only** the assigned `.md` file(s) changed, then merge into **`develop`**. Never merge directly into `main` until the final release PR.
