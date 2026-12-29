# VidyaSetu AI V6.1 — Architecture & Design Pattern Review (`ARCHITECTURE_REVIEW.md`)

**Date:** 2026-12-29 · **Style:** Single-origin modular monolith on Google Cloud Run (`asia-south1`, `--max-instances=1`).

## 1. Patterns Actually Verified in Code (Not Just Docs)
- **Dual-Client Adapter Singleton (`server/ai/clients.ts`):** Clean separation of `v1` (`gemini-4-hydrogen`) and `v1beta` (`gemini-4-live-translate`) using `@google/genai@3.12.0` only.
- **Single-Per-Language Upstream Fan-Out (`server/ai/liveTranslate.ts` + `server/socket.ts`):** At most 1 upstream Gemini Live Translate WS per target language (`hi`, `en`) per classroom; learners receive fanned-out audio/captions via Socket.IO rooms. Tamil original audio bypasses AI (`29 ms` on Cloud Run).
- **Shared API & Schema Contracts (`shared/contracts.ts`, `shared/schemas.ts`):** Single TypeScript + Zod source shared across React client and Express/Socket.IO server.
- **Pure Deterministic Scoring Helpers (`server/store.ts`):** `computeAssessmentTally` and `computeMatchedVerification` compute `U_initial ∩ U_followup` without LLM involvement.
- **Partial Repository / Write-Behind (`server/persistence.ts`):** Persists control/assessment state to Firestore Native (`asia-south1`) while isolating ephemeral audio/PDF buffers strictly in bounded RAM.
- **Graceful Shutdown (`server/index.ts`):** Handles `SIGTERM`/`SIGINT`, clears interval timers, drains Socket.IO + Gemini sessions with 10s failsafe.

## 2. Real Architectural Weaknesses Found
| Severity | Finding | Current Mitigation / Recommended Fix |
| :-: | :--- | :--- |
| **P1** | Upstream `LiveTranslateManager` lacked `opening` dedupe, fenced `onclose`, and make-before-break `goAway`. | **Fixed on `fix/rc1-release-blockers`.** |
| **P2** | **Single-instance statefulness:** In-memory authoritative `ClassroomStore`, rate limiter, and `LiveTranslateManager` cannot scale horizontally. | Intentional MVP constraint (`--max-instances=1`). Future: Redis Socket.IO adapter + leader-pinned Live Translate worker + Firestore transactions. |
| **P2** | **Write-behind Firestore split-brain:** Writes in `store.ts` are fire-and-forget (`void ...catch()`), returning HTTP `200`/`201` before commit; `updatePointer`/`updateMemberPreference` are memory-only; `hydrogenCallsUsed` resets on cold start. | Acceptable for single-instance demo; await/transact critical writes before institutional rollout. |
| **P2** | **Cloud Run sizing drift:** `scripts/deploy-cloud-run.sh` deploys `--cpu=1 --memory=1Gi` (vs `AGENTS.md` `--cpu=2 --memory=2Gi`); uses default Compute Engine SA; unpinned `node:22-slim`. | Adequate for 5-learner pilot; pin image digest, bump CPU/RAM on load, and add dedicated SA post-hackathon. |
| **P2** | **Large single JS bundle (`553.8 kB` / `152.8 kB` gzip):** `firebase/auth` & `qrcode` bundled eagerly on `/`. | Defer route-level `React.lazy()` splitting to V6.2. |
| **P3** | **Monolithic `TeacherStudio.tsx` (`1,150+` lines)** and duplicated `transitionExplanation`/`transitionCorrection` helpers. | Defer refactoring (feature freeze). |
