# VidyaSetu AI RC7 — Evidence-Tagged Baseline UX Audit (`RC7_UX_AUDIT.md`)

**Baseline:** RC6 (`v6.2.0`) · Cloud Run **`vidyasetu-ai-00016-fnv`** (`100%` traffic) · Branch `feat/rc7-ui-ux-excellence` (from `main @ d6dcb8f`)
**Evaluated Frameworks:** Nielsen's 10 Usability Heuristics, Material Design 3 principles (original VidyaSetu visual identity), WCAG 2.2 AA target, ISO/IEC 25010 interaction capability.

## Prioritized Baseline Findings (Before RC7 Fixes)

| ID | Route / File | Heuristic / Criterion | Severity | Evidence | Planned RC7 Fix |
| :--- | :--- | :--- | :-: | :--- | :--- |
| UX-01 | All pages (`AppHeader`) | WCAG 2.4.1 Bypass Blocks | P1 | No skip-to-content link or `#main-content` target | Add `sr-only focus:not-sr-only` skip link in `AppHeader` + `id="main-content"` on `<main>` |
| UX-02 | `/demo`, `/live-demo` (`tablist`) | WCAG 4.1.2 / Keyboard Nav | P1 | Tabs lack `aria-controls`, roving `tabIndex`, arrow-key handling, `role="tabpanel"` | Add full ARIA `tablist` keyboard contract (`ArrowLeft`/`ArrowRight`/`Home`/`End`) |
| UX-03 | `/teacher` (`window.confirm`) | WCAG 2.1.1 / MD3 Dialog | P2 | Uses native `window.confirm` instead of Escape-dismissible focus-managed dialog | Add reusable `ConfirmDialog` (`role="alertdialog"`, `aria-modal`, `Escape`, focus restore) |
| UX-04 | `AudioPreviewPlayer`, `ui.tsx`, `/demo` tabs | WCAG 2.5.8 Touch Targets | P2 | `Play` button `34px`, `sm` Button `40px`, `/demo` tabs `38px`, `AppHeader` logo `40px` | Standardize interactive controls to `>= 44px` minimum height |
| UX-05 | `/live-demo` (`LiveSandboxPage`) | Heuristic #1 Visibility of Status | P2 | Success notices (`"connected"`, `"finished streaming"`) render in amber warning boxes | Use emerald/teal success styling for positive notices, amber strictly for warnings |
| UX-06 | `/live-demo` (`LiveSandboxPage`) | Heuristic #8 Minimalist Design | P2 | Technical `sessionId` and raw latency always visible inside main control card | Move technical session ID & latency details into collapsible `<details>` Diagnostics |
| UX-07 | `/live-demo` (caption scroll) | Heuristic #3 User Control | P2 | Captions container doesn't smart-scroll or respect user reading earlier lines | Add smart auto-scroll that yields immediately when user scrolls up |
| UX-08 | `AudioPreviewPlayer`, `ParticipationDashboard` | WCAG 3.1.2 Language of Parts | P2 | Native Tamil/Hindi text missing HTML `lang="ta"/"hi"` attributes | Add explicit `lang` attributes on scripts & improve `slate-500`→`slate-600` contrast |
| UX-09 | `/demo`, `/live-demo` copy | Heuristic #2 Match Real World | P3 | Consumer UI mentions `"Firestore"` and `"Canonical A / B / C / D"` | Replace with plain-language `"classroom records"` and `"Multiple choice"` |
| UX-10 | `/teacher` (copy invite link) | WCAG 4.1.3 Status Messages | P3 | Copied confirmation lacks `aria-live="polite"` announcement | Add `aria-live="polite"` region for invite-link copy confirmation |

## Tooling Baseline (Honest Availability)
- `lighthouse`, `google-chrome` (PATH), `playwright`, `axe-core`, `@vitest/coverage-v8`: **Not installed globally or in `node_modules`** — we will run automated checks using our built-in browser verifier + Node API/security verification + manual WCAG 2.2 AA code audits and mark unavailable CLI tools as `NOT RUN` (no unapproved lockfile mutations).
