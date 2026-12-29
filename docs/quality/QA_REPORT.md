# VidyaSetu AI V6.1 — Final Consolidated QA & Release Report (`QA_REPORT.md`)

**Date:** 2026-12-29
**Live Cloud Run URL:** `https://vidyasetu-ai-1003300907295.asia-south1.run.app` (`vidyasetu-ai-00008-xnc` RC3, `<GCP_PROJECT_ID>`, `asia-south1`)
**Recommendation:** **`GO` for Submission (Pending Your Parallel Human Validation)**

## Consolidated Unique Test Case Accounting (No Double-Counting)

| Bucket | Count | Details |
| :--- | ---: | :--- |
| **Unique automated / live tests PASSED** | **27** | Health, `devAuthEnabled: false`, teacher allowlist `403`, invalid passphrase `401`, rate limit `429`, valid passphrase `200`, `ta→hi` audio/captions, `hi` captions-only (`0 B` audio), `ta→en` audio/captions, `ta` passthrough, WSS reconnect (`352 ms`), PDF (`pdf-lib` valid/malformed `400`/oversized `413`/spoofed `400`), synthetic handwriting PNG, prompt injection resisted, `DRAFT→PUBLISHED` gate, Q1/Q2 + dup `409` + key stripping + matched `U_initial ∩ U_followup`, Firestore persistence + live deny-by-default rules, unauth WS / revoked invite / cross-room, secret scan CLEAN (repo + history + live JS bundle), responsive UX (`1440`/`1280`/`768`/`390`/`360`), `vitest` 6/6, controlled local 25-learner Socket.IO capacity, **homepage recorded Gemini audio previews (`preview-ta/hi/en.m4a`, `206 audio/mp4` desktop + mobile `390×844`/`360×800`, mutual exclusion)** |
| **Failed** | **0** | All critical defects discovered across G5/G6/G7 were fixed and re-verified |
| **Not Run / Human-Only / Blocked** | **4** | (1) Firebase Google Sign-In UI (blocked by organizer Identity Platform `404 CONFIGURATION_NOT_FOUND`; contingency active), (2) Human listening check of `translated-hi-24k.wav` / `translated-en-24k.wav`, (3) Real phone photo of handwritten notes, (4) Physical mic + 3–5 adult learner pilot |

## Evidence Integrity Labels
- **Synthetic Fixtures:** `fixtures/tamil-lesson.wav` (`gemini-3.8-flash-lite-tts` `v1beta`), `fixtures/ohms-law-handwriting-style.png` (headless Chrome HTML/SVG), `fixtures/ohms-law.pdf`.
- **Simulated Engineering Validation:** `25% → 100%` (+75 pp, `4` matched of `5`/`4`) cohort run — **not** proof of real educational efficacy.
- **Controlled Local Capacity Test:** `25/25` Socket.IO learners (`42 ms` join, `40.8 MB` RSS, `0` extra Gemini sessions) — event fan-out test, **not** 25-user continuous live audio streaming.
- **Automated Translation Quality:** `10/10` HI & `10/10` EN judged by `gemini-4-hydrogen` on local run — not independent human linguistic validation.

## Critical G7 Audit Catch & Fixes
1. **Deployed Firestore Security Rules (CRITICAL FIX):** Initial `firestore.rules` existed locally only (`releases: {}`). Deployed and verified live release `projects/<GCP_PROJECT_ID>/releases/cloud.firestore` → `rulesets/0ca12f95-6ad1-41fe-8026-038cabc98327` (`allow read, write: if false;`).
2. **Stale Classroom Audit:** Confirmed `ACTIVE: 0` (`cls_f63d64d87e58` cleanly `closed`, `persistedRawMaterials: 0`).
3. **Enterprise UX Polish (Targeted):**
   - Balanced 5-mode homepage grid (`Live Classroom` full-width featured above symmetric 2×2 Coming Soon grid; eliminated orphan card & middot wrap).
   - Replaced internal implementation jargon & pre-filled demo email on `/teacher` sign-in; standardized `Back to home`; bumped mobile touch targets (`~44px`) on `/teacher` & `/learn`.
