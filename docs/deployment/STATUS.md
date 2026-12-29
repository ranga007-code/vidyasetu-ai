# VidyaSetu AI V6.1 — Environment & Project Status (`STATUS.md`)

**Workflow:** RPI (`Research → Plan → Implement → Test → Deploy`)
**Active Revision:** `vidyasetu-ai-00016-fnv` (`100%` traffic, `asia-south1`, `<GCP_PROJECT_ID>`; rollback preserved: **`vidyasetu-ai-00015-g2c`** RC5.2 / **`vidyasetu-ai-00012-p6f`** RC5.1)
**Current Phase:** **RC6 (`v6.2.0`) DEPLOYED, VERIFIED & ENGINEERING FROZEN — `vidyasetu-ai-00016-fnv`**
**Human Validation Evidence:** Owner confirmed **RC3 (`00008-xnc`) physical microphone testing passed**; RC6 (`00016-fnv`) verified transcript-grounded sandbox quiz (`422` silence refusal, `7,596 ms` Ohm's Law w/ honest `incompleteTranscript` flag, server-only keys, `409` replay rejection), minimal `/api/healthz` `v6.2.0`, quota refund on failed upstream connect, and targeted WCAG 2.2 AA fixes. All **`36/36`** automated tests pass.
**RC1 Audit Pack:** [RELEASE_READINESS.md](file://./RELEASE_READINESS.md) · [DEFECT_REGISTER.md](file://./DEFECT_REGISTER.md) · [QA_MASTER_TEST_MATRIX.md](file://./QA_MASTER_TEST_MATRIX.md) · [SECURITY_REVIEW.md](file://./SECURITY_REVIEW.md) · [PRIVACY_COMPLIANCE_MATRIX.md](file://./PRIVACY_COMPLIANCE_MATRIX.md) · [AI_EVAL_REPORT.md](file://./AI_EVAL_REPORT.md) · [ARCHITECTURE_REVIEW.md](file://./ARCHITECTURE_REVIEW.md) · [MANUAL_QA_CHECKLIST.md](file://./MANUAL_QA_CHECKLIST.md)
**Firestore Security Rules:** **LIVE** (`rulesets/0ca12f95-6ad1-41fe-8026-038cabc98327` — `allow read, write: if false;`)
**Active Test Rooms:** `0` (`cls_f63d64d87e58` verified `closed`)
**Submission Deadline:** December 29, 2026, 11:59 PM IST *(subject to official organizer instructions)*
**Last Updated:** 2026-12-29

## Gate Progress

| Gate | Status | Notes |
| :--- | :--- | :--- |
| **Phase R — Research** | `DONE` | [PRD.md](file://./PRD.md), [AGENTS.md](file://./AGENTS.md), [RESEARCH.md](file://./RESEARCH.md) |
| **Step 0 — Smoke Tests** | `DONE` | Verified `@google/genai 3.12.0` live on `gemini-4-hydrogen` + `gemini-4-live-translate` |
| **Phase P — Plan** | `DONE` | [PLAN.md](file://./PLAN.md), [DECISIONS.md](file://./DECISIONS.md) |
| **G1 — Foundation** | `PASS` | 5-mode homepage, Tailwind v4 teal design system, shared contracts/schemas, auth boundaries, `healthz`. |
| **G2 — Realtime Classroom** | `PASS (local + Cloud Run WSS)` | Real `ta→hi` (`1,593 ms` Cloud Run), `ta→en` (`1,629 ms` Cloud Run), `ta` passthrough (`29 ms`), captions-only (`0 B` audio), max `2` upstream WS across 5 learners, `352 ms` reconnect. *Human listening check pending.* |
| **G3 — Material Intelligence** | `PASS (local + Cloud Run)` | `pdf-lib` parser (valid `201`, malformed `400`, oversized `413`), inline PDF (`6,254 ms` Cloud Run), synthetic handwriting (`7,609 ms` local), `DRAFT` hidden until `PUBLISHED`. *Real handwriting photo pending.* |
| **G4 — Learning Intelligence** | `PASS (local + Cloud Run)` | Q1→deterministic score→dup `409`→correction→fresh Q2→matched `4` (`25% → 100%`, +75 pp simulated). |
| **G5 — Security & Capacity** | `PASS (local + Cloud Run)` | `devAuthEnabled: false`, allowlist `403`, invalid pass `401`, rate limit `429`, unauth WS rejected, revoked invite `403`, cross-room `404`, `leakFound: false` in live JS bundle, deep repo/history secret scan CLEAN, 25/25 local Socket.IO capacity. |
| **G6 — Cloud Run Deployment** | **`PASS (LIVE)`** | Single-instance Cloud Run (`1 vCPU`, `1 GiB`, `concurrency=40`, `max=1`, `min=0`, `timeout=3600`, `--no-use-http2`, `--no-cpu-throttling`, `--session-affinity`). Firestore Native `(default)` verified live (`cls_f63d64d87e58`). Secrets injected via per-secret `secretAccessor` bindings ONLY. |
| **G7 — Final Release & Competition Pack** | **`PASS (GO)`** | Deployed deny-by-default `firestore.rules`, confirmed `ACTIVE: 0` rooms, polished 5-mode grid symmetry & mobile touch targets, **added playable recorded Gemini audio preview on `/` (`preview-ta/hi/en.m4a`, lazy-loaded AAC, mutual exclusion verified live on `00005-8qw`)**, created `SECURITY.md`, `DEMO.md`, `PITCH.md`, `SUBMISSION.md`, `RESUME_TOMORROW.md`. |

## Authentication Mode Distinction (Important)

- **Firebase Google Sign-In (`server/firebase.ts` + `src/lib/firebase.ts`):** Implemented and ready (`verifyIdToken(token, true)` + Google allowlist), **currently blocked** because Identity Platform is not yet initialized in the organizer workshop project (`404 CONFIGURATION_NOT_FOUND` on `identitytoolkit.googleapis.com`).
- **Active Production Contingency (`TEACHER_ACCESS_PASSPHRASE`):** Secret-Manager-backed allowlisted educator passphrase sign-in with timing-safe comparison and rate limiting (`10 / 15 min / IP`). Passphrase is never committed, logged, or embedded in frontend bundles.
- **Dev-local HMAC route (`/api/auth/dev-teacher`):** Strictly disabled in production (`HTTP 403`).
