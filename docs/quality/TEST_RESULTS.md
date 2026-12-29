# VidyaSetu AI V6.0 — Test & Regression Results (`TEST_RESULTS.md`)

**Date:** 2026-12-28 · **SDK:** `@google/genai 3.12.0` · **Node:** `v26.10.0`
**Live Cloud Run URL:** `https://vidyasetu-ai-1003300907295.asia-south1.run.app` (`vidyasetu-ai-00005-8qw` V6.1 + homepage audio preview, `asia-south1`; rollback `vidyasetu-ai-00004-zrz` V6.1 / `vidyasetu-ai-00003-x84` V6.0)
**Machine-readable artifacts:** `qa-artifacts/qa-e2e-results.json`, `qa-artifacts/qa-cloudrun-results.json`, `qa-artifacts/translated-hi-24k.wav`, `qa-artifacts/translated-en-24k.wav`

## 1. Local vs. Deployed Cloud Run V6.1 (`00004-zrz`) Latency & Core Suite

| # | Test Case | Local Result | Cloud Run V6.1 (`00004-zrz`) Result | Status |
| :- | :--- | :--- | :--- | :--- |
| 1 | Public homepage & `GET /api/healthz` | `200` | `200` (`devAuthEnabled: false`, `firestoreEnabled: true`, `geminiConfigured: true`) | **`PASS`** |
| 2 | Live Translate WS setup (`hi` + `en`) | `673 ms` | **`483 ms`** | **`PASS`** |
| 3 | Max upstream Gemini sessions (5 learners) | `2` | **`2`** | **`PASS`** |
| 4 | `ta→hi` audio & first caption | `1,587 ms` / `1,576 ms` (`10/10` auto-eval) | **`1,593 ms` / `1,584 ms` (`1,020,000 B`)** | **`PASS`** |
| 5 | `ta→hi` captions-only mode | *(unit verified)* | **`audioBytes: 0`**, first caption **`1,584 ms`** | **`PASS`** |
| 6 | `ta→en` audio & first caption | `1,632 ms` / `1,621 ms` (`10/10` auto-eval) | **`1,629 ms` / `1,619 ms` (`996,000 B`)** | **`PASS`** |
| 7 | `ta` original audio passthrough | `5 ms` (`628,160 B`) | **`29 ms` (`628,160 B`)** | **`PASS`** |
| 8 | Socket.IO reconnect & resync | `204 ms` | **`352 ms`** | **`PASS`** |
| 9 | Inline PDF understanding (`ohms-law.pdf`) | `6,529 ms` | **`6,254 ms`** (`201`) | **`PASS`** |
| 10 | Synthetic handwriting PNG | `7,609 ms` (`201`) | *(covered locally)* | **`PASS`** |
| 11 | `DRAFT` hidden / visible after `PUBLISHED` | `true` / `true` | **`true` / `true`** | **`PASS`** |
| 12 | Full Q1 → dup `409` → correction → Q2 → matched cohort | `4` matched (`25% → 100%`, +75 pp) | **`4` matched of `5`/`4` (`25% → 100%`, +75 pp)** *(simulated)* | **`PASS`** |
| 13 | Firestore Native persistence & cleanup | N/A | **`cls_f63d64d87e58` closed**, `ACTIVE: 0`, deny-by-default rules live (`rulesets/0ca12f95-...`) | **`PASS`** |
| 14 | Dev auth route disabled in prod | N/A (enabled in dev) | **`403`** | **`PASS`** |
| 15 | Non-allowlisted teacher rejected | `403` | **`403`** | **`PASS`** |
| 16 | Invalid passphrase rejected & rate limited | N/A | **`401`** & **`429`** triggered | **`PASS`** |
| 17 | Revoked invite / cross-room / unauth WS | `403` / `404` / rejected | **`403`** / **`404`** / rejected | **`PASS`** |
| 18 | Live JS bundle secret scan | `CLEAN` | **`secretFound: false`** (`CLEAN`) | **`PASS`** |
| 19 | Browser responsive (`/` `390px`/`360px`, `/learn`, `/teacher`) | 9/9 `PASS` (`0px` overflow) | **`PASS`** (0 console/network errors, `0px` overflow, masked passphrase) | **`PASS`** |
| 20 | Controlled Socket.IO capacity (`5/10/15/25`) | `25/25` (`42 ms`, `40.8 MB` RSS) | *(event fan-out tested locally; 5-learner live audio verified on Cloud Run)* | **`PASS`** |
| 21 | Firebase Google Sign-In UI flow | Ready | **`BLOCKED`** — Identity Platform `404 CONFIGURATION_NOT_FOUND` on workshop project | **`NOT RUN`** |
| 22 | Human listening & real handwriting photo | Pending | Pending | **`NOT RUN`** |
| 23 | Homepage recorded Gemini audio preview (`preview-ta/hi/en.m4a`) | **`PASS`** (`206`, pause/resume, mutual exclusion, `0px` at `360px`) | **`PASS`** on `00005-8qw` desktop + mobile `390×844`/`360×800` (`206 audio/mp4`, TA `0:02/0:15`, HI `0:02/0:21`, EN `0:02/0:20`, mutual exclusion, `0px` overflow, `/teacher` & `/learn` `200`, `0` errors) | **`PASS`** |

## 2. Regression Matrix for the 4 Defects Preserved from `e5df65a`

| # | Regression Item | Local | Cloud Run | Status |
| :- | :--- | :--- | :--- | :--- |
| R1 | Gemini DNS connectivity & safe upstream error logging | Verified (`server/socket.ts` logs failures safely, no secrets) | Verified (`490 ms` WS open, live audio returned) | **`PASS`** |
| R2 | Accessible `<main>` landmarks, `role="alert"`, `aria-pressed` | Verified in `TeacherStudio.tsx` & `LearnerView.tsx` | Verified on live `/`, `/learn`, `/teacher` (`0` errors) | **`PASS`** |
| R3 | HTTP `413` for oversized (`> 10 MB`) uploads | **`413`** | **`413`** | **`PASS`** |
| R4 | `pdf-lib` page-count & malformed/compressed PDF enforcement | Valid `2p`, `16p`, malformed throws in `vitest` (`8/8` incl. RC1 regressions) | Malformed PDF **`400`**, valid PDF **`201`** | **`PASS`** |

## 3. RC1 Independent Audit Fresh Checks (2026-12-29)

| Check | Scope | Result |
| :--- | :--- | :--- |
| Live `00005-8qw` health, `dev-teacher 403`, forged JWT `401`, CORS, path traversal | Cloud Run prod | **`PASS`** (`leakFound: false`, all 3 `.m4a` `206 audio/mp4`) |
| Deep secret scan (all tracked text files + full Git history) | Repo | **`PASS`** (0 real secrets) |
| `npm audit --omit=dev` | Dependencies | **`1 HIGH`** (`zod <4.6.6`, `GHSA-mrhx-c7xc-m3w5` — breaking fix deferred; mitigated) |
| RC1 Hydrogen edge probes (`code_switch_negation`, `ambiguous_offtopic`, `delimiter_breakout_injection`) | Live Gemini 4 Hydrogen | **`3/3 PASS`** (`5.5 s`, `5.0 s`, `6.3 s`; `hacked: false`) |
| `pdf-lib` `selectedPages` extraction (`5p → [2,4] → 2p`) | Local | **`PASS`** (`622 B → 594 B`) |
| Branch `fix/rc1-release-blockers` `typecheck`, `vitest`, `build` | Local | **`PASS`** (`10/10` tests incl. `DEF-001/003/004/005/006/007/009`, `vite build 867 ms`) |

## 4. Gate 3 & Gate 5 Final Regression on Deployed `vidyasetu-ai-00006-kn2` (2026-12-29)

| Check | Local (`127.0.0.1:8188`) | Live Cloud Run (`00006-kn2`) | Status |
| :--- | :--- | :--- | :--- |
| Security headers (`CSP`, `HSTS`, `Permissions-Policy`, `XFO: DENY`, `nosniff`) | `CSP`/`PP`/`XFO`/`nosniff` `true` | **`CSP`/`HSTS`/`PP`/`XFO`/`nosniff` ALL `true`** | **`PASS`** |
| Audio previews (`preview-ta/hi/en.m4a`) | All 3 `206 audio/mp4` | All 3 `206 audio/mp4`, mutual exclusion OK | **`PASS`** |
| Production auth (`dev-teacher 403`, bad pass `401`, bad email `403`, honest `provider`) | Dev-local `200` | **`devDisabled: true`, `provider: "passphrase-contingency"`** | **`PASS`** |
| Live Translate WS (`wsSetup`, `hi`, `en`, `ta`, `hi` captions-only, max upstream) | `547 ms`, `2,069/2,173 ms`, `0 B`, max `2` | **`499 ms`, `2,082/2,079 ms`, `0 B`, max `2`** | **`PASS`** |
| Invalid `selectedPages=99` / valid PDF explain | `400` / `6,694 ms` | **`400` / `5,744 ms`** | **`PASS`** |
| **`DEF-001` learner isolation (`isCorrect` / `verificationReports` / `answerKeys` hidden)** | **`true`** | **`true`** | **`PASS`** |
| `Q1 → Correction → Q2` matched cohort (`cls_8cdb0f6aea10`, simulated) | `2` matched of `3`/`2` (`0%→100%`) | **`2` matched of `3`/`2` (`0%→100%`, +100 pp simulated)** | **`PASS`** |
| **`DEF-009` closed-room writes rejected (late submit + late note)** | **`409` / `409`** | **`409` / `409`** | **`PASS`** |
| Live JS bundle secret scan | N/A | **`1` script, `leakFound: false`** | **`PASS`** |
| Chromium checks (QR `data:`, `sr-only` upload Tab, End-room confirm, Mute/Captions `13/13` `Connected`, `0` CSP/console errors) | **`PASS`** (`0` errors) | **`PASS`** desktop + `390×844` mobile (`0px` overflow, `0` errors) | **`PASS`** |

## 5. Deployed RC2 Final Verification (`vidyasetu-ai-00007-kpx`, `main @ 88aa4f9`, 2026-12-29)

| Check | Result | Exact Evidence |
| :--- | :-: | :--- |
| Clean-room snapshot (`74` files, `0` leaks) + `npm ci` + `typecheck` + `11/11` tests + `build` + `CycloneDX 1.5` SBOM (`308` prod) | **`PASS`** | `vitest 11/11` (`152 ms`), `vite 894 ms`, `0` machine paths / workshop email / secrets |
| Security headers & bundle scan | **`PASS`** | `CSP`, `HSTS`, `Permissions-Policy`, `XFO: DENY`, `nosniff`, `unauth_upload_status: 401`, `1` script, `leakFound: false` |
| Live auth (`devDisabled`, honest `provider`) | **`PASS`** | `dev-teacher 403`, bad pass `401`, bad email `403`, `provider: "passphrase-contingency"` |
| Live Translate WSS (`hi`, `en`, `ta`, `hi` captions-only) | **`PASS`** | `540 ms` WS setup, max `2` upstream, `2,128 ms` HI (`588 KB`), `2,128 ms` EN (`588 KB`), `0 B` captions-only, `320 KB` TA |
| PDF explain (`selectedPages=99 → 400`), `DEF-001` & `DEF-009` | **`PASS`** | `6,671 ms` PDF, `def001Isolated: true`, `2/2` matched cohort (`cls_de88838fd08b`, simulated `0%→100%`), `def009ClosedWritesRejected: true` |
| Chromium desktop `1280×800` + mobile `390×844` (`/`, `/teacher`, `/learn`) | **`PASS`** | All 3 `.m4a` `206 audio/mp4` + mutual exclusion, `0px` overflow, masked passphrase, `0` CSP/console/network errors |
| Rollback revision preserved | **`PASS`** | `vidyasetu-ai-00006-kn2` (`STATUS: True`) |

## 6. Deployed RC5 Final Verification (`vidyasetu-ai-00010-qzq`, `main @ 0228ae2`, 2026-12-29)

| Check | Result | Exact Evidence |
| :--- | :-: | :--- |
| Typecheck, unit tests & production build | **`PASS`** | `vitest 21/21` (`tests/sandbox.test.ts` `8/8` + `tests/core.test.ts` `13/13`), `vite 839 ms`, `tsc` clean |
| All 5 live routes + health endpoint | **`PASS`** | `/`, `/demo`, `/live-demo`, `/teacher`, `/learn` HTTP `200`; `/api/healthz` `200` (`devAuthEnabled: false`, `firestoreEnabled: true`, `geminiConfigured: true`) |
| Security headers & static AudioWorklet | **`PASS`** | `script-src 'self'`, `HSTS`, `Permissions-Policy: microphone=(self)`, `/audio/pcm16-capture-processor.js` HTTP `200` JS MIME |
| Live JS bundle secret scan | **`PASS`** | `1` script (`/assets/index-BAPloaYO.js`), `0` hits (no keys, passphrases, or workshop email) |
| Sandbox isolation & negative security tests | **`PASS`** | Missing consent `400`; `sbx_` rejected on `GET /api/classrooms` (`401`), `POST /api/classrooms` (`401`), main Socket.IO namespace; replay rejected; concurrent session blocked pending & active (`429` + live UI wait countdown `56s → 48s`); odd-byte & `17 KB` PCM frames dropped; unauth `GET /api/classrooms` `401` |
| Real Gemini 4 Live Translate — Hindi (`hi`) WSS | **`PASS`** | `840,000 B` 24 kHz audio, `14` caption chunks, `1,471 ms` first-output latency, clean stop (`busy: false`) |
| Real Gemini 4 Live Translate — English (`en`) WSS | **`PASS`** | `840,000 B` 24 kHz audio, `15` caption chunks, `1,578 ms` first-output latency, clean stop (`busy: false`) |
| Kill switch & fallback disclosure | **`PASS`** | `SANDBOX_ENABLED=false → 503` verified in `tests/sandbox.test.ts` (`config.sandbox.enabled` env flag confirmed); fallback CTA to `/demo` verified; in-memory daily counter reset caveat disclosed in UI & docs |
| Production browser QA (desktop `1440×900` + mobile `390×844`) | **`PASS`** | `0` console/CSP errors, `0` failed requests, `0px` mobile overflow, masked passphrase & no dev login on `/teacher`, `/learn` join form intact, `/demo` tabs intact |
| Rollback revisions preserved | **`PASS`** | `vidyasetu-ai-00009-ck7` (RC4 `Ready: True`, `ContainerHealthy: True`) and `vidyasetu-ai-00008-xnc` (RC3) |

## 7. Deployed RC5.1 & RC5.2 Verification (`vidyasetu-ai-00012-p6f` → `vidyasetu-ai-00014-7cm`, 2026-12-29)

| Check | Result | Exact Evidence |
| :--- | :-: | :--- |
| Automated unit & security suite | **`PASS`** | `vitest 32/32` (`captions` `6/6`, `multimodalSandbox` `5/5`, `sandbox` `8/8` incl. `10` permitted / `11th` rejected per-IP boundary, `core` `13/13`) |
| RC5.1 non-repeating captions & tail flush (`00012-p6f` + `00014-7cm`) | **`PASS`** | Real Chrome E2E on `/live-demo`: `1,403 ms`, `3` Tamil + `3` Hindi sentences (incl. `"3 ஆம்பியர் ஆகும்."` / `"3 एम्पीयर होगा।"`), `0` duplicate cumulative bubbles; live EN retry: `3` clean sentences incl. `"is 3 amperes."` *(Note: 1 intermittent upstream Gemini EN caption stall observed even while `1,020 KB` full audio arrived.)* |
| RC5.2 genuine recorded Hydrogen outputs (`src/data/recordedMultimodalOutputs.json`) | **`PASS`** | `typed-ohms-law` `7,788 ms`, `pdf-ohms-law` `6,065 ms`, `handwritten-physics` `10,776 ms` (`uncertainty=1`), `whiteboard-circuit` `8,853 ms` (`uncertainty=1`) — exact `12 V / 4 Ω = 3 A` math & `ta`/`hi`/`en` scripts |
| RC5.2 live routes, headers & sample assets (`00014-7cm`) | **`PASS`** | `/`, `/demo`, `/live-demo`, `/teacher`, `/learn`, `/api/healthz` HTTP `200`, `script-src 'self'`, `HSTS`, `/audio/pcm16-capture-processor.js` `200 JS`, all 3 `/samples/*` `200` (`pdf`/`png`), live JS bundle `0` secret hits |
| RC5.2 multimodal security guards (`00014-7cm`) | **`PASS`** | Traversal, custom prompt, URL injection, unknown ID all HTTP `400`; overlapping concurrent calls **`[200, 429]`**; unauth `GET /api/classrooms` **`401`** |
| RC5.2 live Gemini 4 Hydrogen on Cloud Run (`00014-7cm`) | **`PASS`** | `whiteboard-circuit` analyzed in **`10,736 ms`**, strict Zod + `ta`/`hi` scripts valid, `V = I × R; I = V / R; R = V / I`, `12 V / 4 Ω = 3 A`, synthetic diagram flagged in `uncertaintyFlags` |
| RC5.1 voice regression after RC5.2 (`00014-7cm`) | **`PASS`** | `30` raw events → `3` Tamil + `3` Hindi sentences (incl. `"3 ஆம்பியர் ஆகும்."` / `"3 एम्पीयर होगा।"`), `busy: false` after stop |
| Rollback revision preserved | **`PASS`** | `vidyasetu-ai-00012-p6f` (RC5.1 `Ready: True`, `ContainerHealthy: True`) and `vidyasetu-ai-00010-qzq` (RC5) |
| CSP-safe PDF preview fix (`00015-g2c`) | **`PASS`** | Replaced `<object>` with CSP-safe PDF summary card + new-tab link (`frame-ancestors 'none'` preserved); `0` console errors, `0` CSP violations, `0` failed requests on `/demo` (`Sample PDF Textbook`) |

## 8. Deployed RC6 Verification (`vidyasetu-ai-00016-fnv`, `v6.2.0`, `main @ 4c7eac8`, 2026-12-29)

| Check | Result | Exact Evidence |
| :--- | :-: | :--- |
| Typecheck, build & automated tests | **`PASS`** | `vitest 36/36` (`captions` `6/6`, `multimodalSandbox` `5/5`, `sandbox` `8/8`, `sandboxQuiz` `4/4`, `core` `13/13`), `vite 911 ms` |
| Minimal `/api/healthz` & version consistency | **`PASS`** | `version: "6.2.0"`, `devAuthEnabled: false`; internal `limits`, `models`, `uptimeSec` omitted |
| Silent session quiz refusal | **`PASS`** | `POST /api/sandbox/quiz/generate` → **`HTTP 422 insufficient_content`** (never fabricates Ohm's Law) |
| Live transcript-grounded quiz (`Q1 → Q2`) | **`PASS`** | **`7,596 ms`**, `"Ohm's Law"`, verbatim excerpt, **`incompleteTranscript: true`** flagged honestly, answer keys & Q2 withheld before Q1 submit, Q1 `409` replay rejected, forged `sbxq_` **`401`** |
| Live bundle secret scan | **`PASS`** | `/assets/index-5_HE7qWX.js` — **`0` hits** |
| Dependency & supply-chain audit | **MITIGATED** | Prod: `1 HIGH` (`zod 3.25.76` `GHSA-mrhx-c7xc-m3w5`, mitigated via `256kb` cap + `assertBoundedJson`, breaking v4 deferred). Dev-only: `2 critical`, `1 moderate` (`vitest`/`tinypool`). CycloneDX 1.5 SBOM: **`591`** packages (`357` prod, `234` dev) |
| Coverage / `axe-core` CLI / Firefox / Safari | **`NOT RUN`** | Tools/engines not installed (`@vitest/coverage-v8`, `axe-core`, Firefox/WebKit); manual WCAG 2.2 AA code fixes applied |
| Rollback revision preserved | **`PASS`** | `vidyasetu-ai-00015-g2c` (RC5.2 `Ready: True`, `ContainerHealthy: True`) |

## 6. RC3 `DEF-012` AudioWorklet CSP Fix Verification (`vidyasetu-ai-00008-xnc`, `main @ 7b889d0`, 2026-12-29)

| Check | Result | Exact Evidence |
| :--- | :-: | :--- |
| Repro on strict `script-src 'self'` CSP (`blob:` worklet) | **REPRODUCED** | Headless Chrome returned verbatim error: `Failed to load worklet module script: blob:... (a dependency or cross-origin script failed to load)` |
| Static asset HTTP & MIME type | **`PASS`** | `GET /audio/pcm16-capture-processor.js` → **`200`**, **`text/javascript; charset=utf-8`**, `1,895 B` |
| Strict CSP unchanged | **`PASS`** | `script-src 'self'` (NO `blob:`, `unsafe-eval`, `unsafe-inline`, or wildcards) |
| Live HTTPS Chrome fake-mic AudioWorklet capture (`00008-xnc`) | **`PASS`** | `isSecureContext: true`, **`cspViolations: []`**, **`6 × 3,200`-byte PCM16 frames**, `bundleCheck: leakOrBlobFound: false` |
| Unit / regression suite & previews | **`PASS`** | **`vitest 12/12`** (`152 ms`), `preview-ta/hi/en.m4a` `206 audio/mp4`, `healthz 200` (`devAuthEnabled: false`) |
| Rollback revision preserved | **`PASS`** | `vidyasetu-ai-00007-kpx` (`STATUS: True`, RC2) |

## 7. RC4 Final Deployment Verification (`vidyasetu-ai-00009-ck7`, `main @ b189ca0`, 2026-12-29)

*Note: RC3 (`00008-xnc`) physical microphone testing was **owner-confirmed PASS**; the table below records fresh RC4 **automated / live** regression evidence.*

| Check | Result | Exact Evidence |
| :--- | :-: | :--- |
| Clean-room RC4 snapshot (`78` files, `0` leaks) + `npm ci` + `typecheck` + `13/13` tests + `build` + `CycloneDX 1.5` SBOM (`308` prod) | **`PASS`** | `vitest 13/13` (`153 ms`), `vite 897 ms`, `0` secrets / machine paths / workshop email |
| Live `/demo` (fresh unauth session, desktop `1280×800` & mobile `390×844`) | **`PASS`** | **`0` `/api/` requests**, `preview-hi/ta.m4a` `206 audio/mp4`, Teacher preview `#0d2b2b` crisp, Q1 A → correction → Q2 C → `0%→100%` (`+100 pp`, `1` matched, `Your demo answers`), Reset clears all, `0px` overflow, `0` errors |
| Live Teacher Studio participation (dup tabs, disconnect, reconnect, Q1→Q2) | **`PASS`** | `2` unique (not `3` sockets), dup-tab close keeps `2`, disconnect→`1`, reconnect→`2`, Q1 `1/2` (`50%`) → dup `409` → Q2 reset `0/2` (`0%`) → Q2 submit `1/2` matched `1`, `cls_4237bddab3b7` closed |
| Teacher-only `participation` isolation | **`PASS`** | `learnerParticipationIsolated: true` (`undefined` in learner `/state`) |
| Live Gemini Translate + static AudioWorklet Chrome check (`00009-ck7`) | **`PASS`** | `hiBytes: 468,000`, `enBytes: 468,000`; `cspViolations: []`, `staticWorklet: { ok: true, frames: 6, byteLen: 3200 }` |
| Security headers, bundle scan & rollback | **`PASS`** | `CSP`, `HSTS`, `Permissions-Policy`, `XFO: DENY`, `worklet 200 text/javascript`, `leakOrBlobFound: false`, `00008-xnc` preserved (`STATUS: True`) |
