# VidyaSetu AI — Accessibility, Responsible AI & Privacy Summary (`ACCESSIBILITY_REPORT.md`)

**Release:** RC6 (`v6.2.0`) · **Target:** WCAG 2.2 AA (internal audit — *no formal WCAG certification claimed*).

## 1. Accessibility Remediation Applied in RC6
- **Form Labels (WCAG 3.3.2 / 4.1.2):** Added explicit `<label htmlFor>` + `aria-label` to `uploadTitle` and `selectedPages` in [TeacherStudio.tsx](file://./src/pages/TeacherStudio.tsx).
- **Progressbar Names (WCAG 4.1.2):** Added `aria-label` to both pre/post bars in [ComprehensionChart.tsx](file://./src/components/ComprehensionChart.tsx).
- **Contrast (WCAG 1.4.3):** Replaced low-contrast `text-slate-400` placeholders/metadata with `text-slate-600` in [LiveSandboxPage.tsx](file://./src/pages/LiveSandboxPage.tsx).
- **Language Attributes (WCAG 3.1.2):** Added HTML `lang={item.code}` on native Tamil/Hindi buttons in [ui.tsx](file://./src/components/ui.tsx) and [LiveSandboxPage.tsx](file://./src/pages/LiveSandboxPage.tsx).
- **Touch Targets (WCAG 2.5.8):** Raised `Button size="sm"` min-height from `38px` to `40px` (`44px` on `md`/upload inputs).
- **Verified Existing Controls:** `prefers-reduced-motion: reduce` (`src/index.css`), `aria-live="polite"` on captions/errors/status, visible `focus-visible` teal outline, `0px` horizontal overflow at `390×844` mobile.

## 2. Not Run / Remaining A11y Items
- Automated `axe-core` CLI scan: **`NOT RUN`** (`axe-core` not installed; avoided unapproved lockfile changes before freeze).
- Screen-reader manual testing (VoiceOver / TalkBack): **`NOT RUN`**.
- **Closed in RC7 (`feat/rc7-ui-ux-excellence`):** Added skip-to-content link + `#main-content` across all routes; full ARIA `tablist` keyboard contract (`aria-controls`, roving `tabIndex`, `ArrowLeft`/`ArrowRight`/`Home`/`End` + DOM `.focus()`) on `/demo` & `/live-demo`; Escape-dismissible `ConfirmDialog` (`role="alertdialog"`) replacing `window.confirm` in `TeacherStudio`; standardized `>= 44px` touch targets on `AudioPreviewPlayer`, `Button size="sm"`, `/demo` tabs, and `AppHeader`; `aria-live="polite"` invite copy confirmation; `lang` attributes on `AudioPreviewPlayer` & `ParticipationDashboard`; smart caption auto-scroll; emerald success notices replacing amber warnings; collapsible `<details>` diagnostics.
- **Remaining:** Roving arrow-key handlers on `TeacherStudio` tabs & Shift+Tab focus loop inside `ConfirmDialog` (`P3`).

## 3. Responsible AI & DPDP Privacy Disclosures
- **No Fabricated Learning Outcomes:** Live sandbox quiz refuses silence/short speech (`422 insufficient_content`) and honestly flags `incompleteTranscript` when Gemini does not finalize the final clause (verified live on `vidyasetu-ai-00016-fnv`).
- **Adult-Only Public Pilot:** Learners must confirm adult-only consent; future K-12 school deployment requires verifiable parental/institutional consent (DPDP Section 9).
- **External AI Processing:** Audio, uploaded PDFs/images, and captured transcripts are sent to Google Gemini (`store: false` on Hydrogen; no raw live audio stored by VidyaSetu AI).
- **Retention & Erasure Roadmap:** In-memory materials purge on room close / 2-hour TTL; sandbox transcripts purge after 10 min. Post-hackathon roadmap adds Firestore TTL policies, versioned consent audit logs, and an explicit learner-erasure endpoint.
