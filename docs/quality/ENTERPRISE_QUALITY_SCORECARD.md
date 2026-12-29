# VidyaSetu AI — Final Enterprise Quality Scorecard (`ENTERPRISE_QUALITY_SCORECARD.md`)

**Active Release:** **RC6 (`v6.2.0`)** · Cloud Run **`vidyasetu-ai-00016-fnv`** (`100%` traffic) · `main @ 4c7eac8`
**Date:** 2026-12-29 · **Framework:** ISO/IEC 25010-inspired internal evaluation (not formal certification).

## 1. Transparent Release Progression (Same 100-Point Matrix)

| Quality Dimension | Max | RC1 | RC2 | RC5.1 | **RC6 (`v6.2.0`)** | Evidence & Remaining Deductions |
| :--- | :-: | :-: | :-: | :-: | :-: | :--- |
| **Functional suitability** | 15 | 12.0 | 12.5 | 13.5 | **14.5** | Closed A1 (transcript-grounded quiz w/ `422` silence guard & server-only keys), A2 (4-sample Multimodal Explorer on `/demo` & `/live-demo`), A3 (clean two-lane captions & `4.5s` flush), full live classroom loop. *−0.5: human listening & real handwritten photo pending.* |
| **Performance efficiency** | 10 | 7.5 | 7.5 | 8.0 | **8.0** | `1.4–1.8s` first audio/caption, `6.1–10.7s` Hydrogen multimodal, `7.6s` grounded quiz, `688 KB` JS bundle (`184 KB` gzip). *−2.0: single-run timings, no p95/p99 load benchmark.* |
| **UI, UX & interaction quality** | 15 | 11.0 | 11.5 | 12.5 | **13.5** | CSP-safe PDF card, explicit upload `<label>`/`aria-label`, `lang="ta"/"hi"`, `aria-label` progressbars, `text-slate-600` contrast fix, jargon trimmed, `0` CSP/console errors. *−1.5: no automated `axe-core` CLI run; minor `tablist` roving tabindex & `window.confirm` polish deferred.* |
| **Reliability & resilience** | 15 | 10.5 | 11.5 | 12.0 | **13.0** | Failed-reservation quota refund (`refundReservation`), dead WS eviction in `forwardTeacherPcm`, `35s` timeouts, `90s` silence watchdog, `goAway` make-before-break, `4` healthy rollback revisions. *−2.0: fire-and-forget Firestore writes & in-memory materials lost on restart.* |
| **Security & privacy** | 15 | 11.0 | 12.0 | 12.5 | **13.5** | Minimal `/api/healthz`, `timingSafeEqualStr` on invite hashes, server-only answer keys (incl. live quiz `Q1`/`Q2`), `sbx_`/`sbxq_` isolation, `script-src 'self'` + `frame-ancestors 'none'`, `0` secret leaks. *−1.5: `zod` HIGH advisory deferred (`GHSA-mrhx-c7xc-m3w5`, mitigated), DPDP erasure/TTL & versioned consent record pending.* |
| **Maintainability & design patterns** | 10 | 7.0 | 7.5 | 8.0 | **8.5** | Clean shared modules (`shared/captions.ts`, `shared/multimodalSamples.ts`, `shared/sandboxQuiz.ts`), consistent `v6.2.0` version, `36/36` tests. *−1.5: `server/store.ts` (~1,137 lines) & Hydrogen retry helper duplication.* |
| **Compatibility** | 5 | 3.0 | 3.0 | 3.5 | **3.5** | Chrome desktop + mobile `360/390px` verified (`0px` overflow), owner-confirmed physical mic (RC3). *−1.5: Firefox, Safari/WebKit, & iPhone Safari `NOT RUN`.* |
| **Flexibility & scalability** | 5 | 3.0 | 3.0 | 3.0 | **3.0** | Single-instance Cloud Run (`--max-instances=1`), `1` active classroom cap, `1` upstream session per target language. *−2.0: multi-instance requires Redis Socket.IO adapter & durable quotas.* |
| **AI quality & responsible AI** | 10 | 7.5 | 8.0 | 7.5 | **9.0** | Honest `incompleteTranscript` & `uncertaintyFlags` verified live (`00016-fnv` refused to fabricate missing sentence 3!), `422` silence refusal, synthetic labels, XML prompt-injection delimiting, teacher approval gate. *−1.0: 1 intermittent upstream EN caption stall; human efficacy pilot pending.* |
| **TOTAL** | **100** | **72.5** | **76.5** | **80.5** | **86.5** | **Honest evidence-backed score (`+14.0` pts vs RC1).** *Not inflated above 90 because multi-instance durability, `zod v4`, automated `axe-core`/`coverage`, Firefox/Safari, & human pilot remain open.* |

## 2. UI/UX Scorecard (Out of 100)

| Criterion | Max | Score | Notes |
| :--- | :-: | :-: | :--- |
| Visual identity & typography | 20 | **18.5** | Cohesive deep-teal VidyaSetu identity, native Tamil/Hindi fonts |
| Interaction design & navigation | 20 | **17.5** | Clean 2-mode `/live-demo`, clear `/demo` flow, explicit quiz trigger |
| Accessibility (WCAG 2.2 AA target) | 15 | **12.5** | Labels, `lang`, contrast fixes, `prefers-reduced-motion`; `axe-core` CLI `NOT RUN` |
| Responsive usability (`360–1440px`) | 15 | **14.0** | `0px` overflow verified desktop & `390×844` mobile |
| Loading, error & recovery states | 10 | **9.0** | `422` insufficient speech, busy countdown, kill switch fallback to `/demo` |
| Multilingual localization | 10 | **9.0** | Trilingual UI, explanations, captions, and grounded quizzes |
| Enterprise usability & clarity | 10 | **8.0** | Jargon trimmed on public flows; teacher dashboard crisp |
| **UI/UX TOTAL** | **100** | **88.5** | Strong consumer & enterprise feel |

## 3. Internal Hackathon Benchmark (Pune-Style Rubric — NOT Google's Official Rubric)

| Criterion | Max | Score | Notes |
| :--- | :-: | :-: | :--- |
| Problem & social impact | 30 | **28** | Vocational/adult multilingual education, NGO/CSR fit |
| Gemini integration & technical depth | 30 | **28.5** | Dual-model (`gemini-4-live-translate` + `gemini-4-hydrogen`), single upstream fan-out, grounded Q1/Q2, multimodal 4-sample explorer |
| Innovation & originality | 15 | **14** | Closed-loop `Teach → Translate → Assess → Correct → Verify` + no-login live sandbox |
| Working functionality | 15 | **14** | Live HTTPS/WSS Cloud Run `00016-fnv`, `36/36` tests, physical mic confirmed (RC3) |
| Presentation, documentation & UX | 10 | **9** | Crisp screenshots, sanitized snapshot, honest disclosures |
| **BENCHMARK TOTAL** | **100** | **93.5** | *Internal benchmark only; not an official Google rubric.* |
