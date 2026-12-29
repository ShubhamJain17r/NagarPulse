# Hindi First-Time-User Usability Testing Guide — NagarPulse UP

Use this sheet when testing `/report` with first-time users (especially Hindi-speaking residents from villages and smaller towns). **Do not explain the interface beforehand.**

## Pre-Test Setup
1. Open `/report` on an Android phone (or Chrome DevTools mobile emulation at `390x844`).
2. Confirm the default language is **हिन्दी**.
3. Hand the phone to the participant and read the prompt below aloud.

## Participant Prompt (Hindi)
> "मान लीजिए आपके मोहल्ले या गाँव में कूड़ा जमा है। इस वेबसाइट पर जाकर इसकी शिकायत दर्ज कीजिए और अंत में जो शिकायत नंबर मिले, वह मुझे बताइए।"

## 6-Step Observation Checklist

| Step | Task | Completed Without Help? (Y/N) | Hesitation / Confusion Observed | Notes / Suggested Fix |
| :--- | :--- | :--- | :--- | :--- |
| 1 | Open `/report` and understand what the page is for | | | |
| 2 | Select the garbage problem category (**कूड़े की समस्या**) | | | |
| 3 | Choose rural/urban location (District/Block/Panchayat/Village or City/Ward/Locality) | | | |
| 4 | Enter a short description (text, optional photo, or optional voice) | | | |
| 5 | Tap **शिकायत दर्ज करें** and submit | | | |
| 6 | Locate and read back the complaint reference number | | | |

## Offline / Slow-Network Check (Optional)
- Turn on Airplane Mode mid-form, tap submit, verify the offline draft notice appears (never a false success), turn network back on, and verify retry succeeds without duplicate complaints.

## Where to Submit Findings
1. Create a branch from `develop`:
   `git checkout -b contrib/<github-username>/hindi-ux-fixes develop`
2. Document observations and any Hindi copy / touch-target fixes, run `npm run typecheck && npm run lint && npm test`, and open a PR into `develop`.
