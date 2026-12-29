# Changelog (`CHANGELOG.md`)

All notable releases of VidyaSetu AI are documented here.

## [6.2.0 — RC7] - 2026-12-29 *(Active Production: `vidyasetu-ai-00017-z2q`)*
- Merged & deployed **UI/UX & WCAG 2.2 AA excellence sprint** (`92.0/100` internal UI/UX scorecard vs. `88.5` in RC6).
- Added skip-to-content link & `<main id="main-content">` across all routes.
- Implemented full ARIA `tablist` roving `tabIndex`, `aria-controls`, and `ArrowLeft`/`ArrowRight`/`Home`/`End` DOM focus management on `/demo` and `/live-demo`.
- Replaced `window.confirm` with accessible Escape-dismissible `ConfirmDialog` (`role="alertdialog"`).
- Standardized `>= 44px` touch targets, emerald success states, collapsible `<details>` technical diagnostics, smart caption auto-scroll, and `aria-live="polite"` copy confirmation.
- Verified `0px` horizontal overflow across **9 widths (`320–1920px`)**, live WSS translation (`1,942 ms`, `912 KB` HI PCM, complete `"3 एम्पीयर होगा।"`), `422` silence refusal, and `7,448 ms` grounded quiz (`hasAnswerLeak: false`).

## [6.2.0 — RC6] - 2026-12-29 *(Rollback: `vidyasetu-ai-00016-fnv`)*
- Added **transcript-grounded live microphone quiz** (`server/sandboxQuiz.ts`, `shared/sandboxQuiz.ts`, `src/components/SandboxQuizCard.tsx`) with `HTTP 422 insufficient_content` silence refusal, server-only answer keys, `409` replay rejection, and honest `incompleteTranscript` disclosure.
- Added `refundReservation()` on failed upstream connect, `timingSafeEqualStr` on invite hashes, dead WS eviction, minimal `/api/healthz`, CycloneDX 1.5 SBOM (`591` packages), and `36/36` passing tests.

## [6.1.x — RC5 / RC5.1 / RC5.2] - 2026-12-29
- **RC5.2:** Added 4-sample **Multimodal Learning Explorer** (`typed`, `pdf`, `handwritten`, `whiteboard`) on `/demo` & `/live-demo` with CSP-safe PDF summary card and `dist/client/samples/` container fix.
- **RC5.1:** Fixed repeating cumulative captions with shared `shared/captions.ts` reducer and `4.5s` trailing silence flush; raised sandbox per-IP rate limit `3 → 10 / 15m`.
- **RC5:** Launched isolated `/live-demo` **Live AI Judge Sandbox** (`sbx_` single-use tickets, `60s`, `1` global concurrent, emergency kill switches).

## [6.1.0 — RC1–RC4] - 2026-12-28 to 2026-12-29
- **RC4:** Added real-time unique-learner `ParticipationDashboard` and zero-API-call `/demo` interactive experience.
- **RC3:** Moved AudioWorklet to static same-origin `/audio/pcm16-capture-processor.js` (DEF-012 CSP fix); owner-confirmed physical microphone pass.
- **RC2:** Added `assertBoundedJson()`, pre-upload auth middleware, room-close guards on late AI calls, and async stream cancellation.
- **RC1:** Remediated DEF-001 through DEF-010 (learner answer-key isolation, prompt escaping, `pdf-lib` page slicing, CSP/HSTS/`Permissions-Policy`).

## [6.0.0] - 2026-12-28
- Initial end-to-end Live Classroom MVP (`Teach → Translate → Assess → Correct → Verify`), Firestore Native persistence, Secret Manager bindings, Cloud Run deployment (`asia-south1`).
