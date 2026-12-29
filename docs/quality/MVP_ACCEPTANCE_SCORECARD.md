# VidyaSetu AI V6.1 — Frozen MVP Acceptance Scorecard (`MVP_ACCEPTANCE_SCORECARD.md`)

**Date:** 2026-12-29 · **Live Revision:** **`vidyasetu-ai-00009-ck7`** (`main @ b189ca0`, RC4) · **RC3 (`00008-xnc`) physical mic confirmed PASS by owner**
**Applicable Frozen MVP Criteria:** **`24` P0 items** (`0` non-goals penalized!)
**Summary:** **`23 / 24 PASS` (`95.8%`: `22` automated/live + `1` owner-confirmed physical mic on RC3)** · **`1 / 24 NOT TESTED` (real handwritten photo — confirm if completed during owner check)** · **`0 FAIL`**

| # | Frozen MVP Requirement | Status | Evidence |
| :- | :--- | :-: | :--- |
| 1 | Teacher authentication (`allowlist` + prod contingency) | **`PASS`** | Live `00006-kn2`: `devDisabled: true`, `401` bad pass, `403` bad email, `200` `passphrase-contingency` |
| 2 | Classroom creation & closure | **`PASS`** | Live `00006-kn2`: create, close (`409` on post-close writes), `ACTIVE: 0` |
| 3 | Expiring invite link & QR joining | **`PASS`** | `SHA-256` hashed invites, `403` revoked/replayed, QR `data:` renders under CSP, prefill OK |
| 4 | Learner native language selection (`ta`/`hi`/`en`) | **`PASS`** | Trilingual onboarding + selector (`தமிழ்`/`हिन्दी`/`English`), `lang="hi"` verified |
| 5 | Teacher microphone capture & AudioWorklet | **`PASS`** *(owner-confirmed RC3)* | Owner confirmed physical mic PASS on `00008-xnc`; RC4 `00009-ck7` verified via live HTTPS Chrome AudioWorklet (`6 × 3,200 B` PCM16, `0` CSP violations) |
| 6 | Real-time Gemini Live Translate (`ta→hi`, `ta→en`) | **`PASS`** | Live `00006-kn2`: `499 ms` WS, `2,082 ms` HI (`588 KB`), `2,079 ms` EN (`576 KB`) |
| 7 | 1 upstream session per active language fan-out | **`PASS`** | Max `2` upstream WS across 5 learners (`00006-kn2`) + `vitest` concurrent dedupe |
| 8 | Tamil original audio passthrough | **`PASS`** | Live `00006-kn2`: `320 KB` direct passthrough (`29 ms` on `00004-zrz`) |
| 9 | Live translated captions | **`PASS`** | Real HI/EN/TA captions returned live over WSS |
| 10 | Captions-only accessibility mode | **`PASS`** | `0 B` downstream audio bytes; `13/13` rapid toggles stayed `Connected` |
| 11 | Mute, unmute & reconnect recovery | **`PASS`** | `DEF-002` fixed; Chromium `13/13` stayed `Connected`; WS reconnect `352 ms` |
| 12 | PDF upload, page slicing & understanding | **`PASS`** | `pdf-lib` valid/malformed `400`/oversized `413`/`selectedPages=99 → 400`, `5p→2p`, live `5,744 ms` |
| 13 | Handwritten note image understanding | **`NOT TESTED` (real)** | Synthetic PNG `PASS` (`7,609 ms`); **real phone photo pending human QA** |
| 14 | Typed lesson notes & prompt-injection defense | **`PASS`** | XML delimiter escape + live breakout probe `hacked: false` |
| 15 | Trilingual explanations (`en`/`ta`/`hi`) | **`PASS`** | Native scripts verified by Zod + live Hydrogen probes |
| 16 | Mandatory teacher review & publish gate | **`PASS`** | `DRAFT` hidden from learners until `PUBLISHED` |
| 17 | Baseline MCQ Q1 with canonical `A/B/C/D` IDs | **`PASS`** | Generated & published live; numeric/SI-unit options supported |
| 18 | Deterministic backend scoring & key isolation | **`PASS`** | `DEF-001` closed live: `isCorrect`/`answerKeys`/`tallies`/hints stripped while Q1 open |
| 19 | Observed misconception analysis | **`PASS`** | Derived deterministically from actual wrong submissions |
| 20 | Teacher-approved corrective explanation | **`PASS`** | Grounded trilingual correction + `uncertaintyFlags` published live |
| 21 | Fresh follow-up Q2 | **`PASS`** | New scenario/numbers testing same `conceptTag`; Jaccard overlap guard |
| 22 | Matched-cohort `U_initial ∩ U_followup` report | **`PASS`** | Live `2/2` of `3`/`2` *(simulated)* + `200` property-based trials |
| 23 | Responsive desktop/mobile UI & 5 homepage modes | **`PASS`** | `1440`/`1280`/`768`/`390`/`360` `0px` overflow; 1 active + 4 non-deceptive `Coming soon` |
| 24 | Recorded Gemini audio previews on `/` | **`PASS`** | All 3 `.m4a` `206 audio/mp4`, mutual exclusion, desktop & `390×844`/`360×800` |
