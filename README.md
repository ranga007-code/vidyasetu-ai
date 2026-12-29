> **Local publication hardening candidate (not deployed):** This source includes targeted security/privacy changes beyond the live RC7 baseline. See [LOCAL_PUBLICATION_HARDENING.md](LOCAL_PUBLICATION_HARDENING.md) for validation scope and remaining risks.

# VidyaSetu AI — Beyond Translation

> **Teach once. Learn in your language. Verify understanding.**
> *Translation removes the language barrier. VidyaSetu addresses the understanding barrier.*

[![License: Apache-2.0](https://img.shields.io/badge/License-Apache_2.0-teal.svg)](./LICENSE)
[![Node.js >=22](https://img.shields.io/badge/Node.js-%3E%3D22-0f766e.svg)](./package.json)
[![Version 6.2.0 RC7](https://img.shields.io/badge/Release-v6.2.0_RC7-047857.svg)](./CHANGELOG.md)

VidyaSetu AI is an open-source, closed-loop multilingual learning intelligence platform built for **Google Gemini 4 Sprints — Hyderabad Edition**. It helps adult learners, vocational institutes, NGOs, and CSR-funded education cohorts move beyond passive translation to **verified comprehension** through one educator-controlled workflow:

**`TEACH → TRANSLATE → ASSESS → CORRECT → VERIFY`**

> **Independence Notice:** VidyaSetu AI is an independent hackathon project built on Google Gemini APIs and Google Cloud Platform. **No official affiliation, endorsement, partnership, or roadmap commitment from Google is claimed.**

---

## Try It Live (Zero Login Required)

| Experience | URL | Requires |
| :--- | :--- | :--- |
| **Live AI Judge Sandbox** *(real Gemini 4 Live Translate + Hydrogen)* | https://vidyasetu-ai-1003300907295.asia-south1.run.app/live-demo | Nothing — zero credentials |
| **Recorded Interactive Demo** *(zero live API calls, instant fallback)* | https://vidyasetu-ai-1003300907295.asia-south1.run.app/demo | Nothing — zero credentials |
| **Production App** *(Homepage, Teacher Studio, Learner Join)* | https://vidyasetu-ai-1003300907295.asia-south1.run.app | Educator auth for `/teacher` only |

*Active Cloud Run revision: **`vidyasetu-ai-00017-z2q`** (`v6.2.0` RC7, `asia-south1`).*

---

## Product Screenshots

| Homepage with Recorded Trilingual Audio Preview | Live Gemini 4 Translation (Clean Two-Lane Captions) |
| :---: | :---: |
| ![VidyaSetu AI Homepage](./docs/screenshots/homepage-desktop.png) | ![Live Translation Two-Lane Captions](./docs/screenshots/live-translation.png) |

| Transcript-Grounded Quiz (Q1 → Correction → Fresh Q2) | Multimodal Learning Explorer (Live Hydrogen) |
| :---: | :---: |
| ![Transcript-Grounded Quiz](./docs/screenshots/grounded-quiz.png) | ![Multimodal Explorer](./docs/screenshots/multimodal-explorer.png) |

---

## Problem Statement & Social Impact

India has **246.9 million school students**, **10.1 million+ teachers**, and **1.04 lakh single-teacher schools** (UDISE+ 2024–25, MoE), while **90%+ of rural adolescents (ages 14–16)** can use a smartphone (ASER 2024, Pratham) and **4+ crore learners** participate in the **ULLAS** adult literacy program across 26–27 languages (MoE/PIB). Millions of adult and vocational learners still face a double barrier: lessons delivered in a language they do not fully understand, and translation tools that never verify whether concepts actually landed.

*(Current pilot scope is **adult-only**. K–12 deployment requires DPDP Section 9 verifiable parental/institutional consent and lifecycle erasure tooling — see [PRIVACY.md](./PRIVACY.md).)*

---

## Implemented Capabilities (Five-Mode Portfolio)

1. **Live Classroom — `LIVE TODAY`:**
   - Single Tamil speaker → learners choose **Tamil original**, **Hindi translated**, **English translated**, or **captions-only** (`0 B` audio).
   - **Single upstream session fan-out:** at most **1 `gemini-4-live-translate` WebSocket per active target language (`hi`, `en`)** per classroom — never one per learner.
   - Shared `shared/captions.ts` reducer eliminates repeating cumulative bubbles while preserving legitimate spoken repetitions; `4.5s` trailing silence flush preserves the complete Ohm's Law `"3 amperes"` tail.
   - Material ingestion (PDF page-sliced via `pdf-lib`, handwritten image, diagram image, typed notes) → teacher review (`DRAFT → APPROVED → PUBLISHED`).
   - Real-time unique-learner `ParticipationDashboard` (multi-tab safe), deterministic TypeScript grading on canonical `A/B/C/D` options, server-only `assessmentAnswerKeys`, and matched `U_initial ∩ U_followup` cohort deltas.
2. **Public Interactive Demo (`/demo`) — `LIVE TODAY`:** Zero-API-call recorded walkthrough with genuine Gemini audio clips, all 4 multimodal samples, and interactive Q1 → correction → Q2 scoring.
3. **Public Live AI Judge Sandbox (`/live-demo`) — `LIVE TODAY`:** Two isolated modes (`Live Voice Translation` + `Multimodal Learning`) plus **transcript-grounded live quiz generation** with **`HTTP 422 insufficient_content` silence refusal**.
4. **Private Tutoring, Professional Mentoring, Learning Studio, Live Language Bridge — `COMING SOON`:** Intentionally scoped out of the hackathon MVP (zero vaporware).

---

## Technical Architecture

![Single-Upstream Fan-Out Pipeline](./docs/screenshots/architecture-fanout.png)

### Actual Gemini Model Usage (`@google/genai 3.12.0`)
- **`gemini-4-live-translate` (`v1beta` `BidiGenerateContent` WebSocket):** 16 kHz PCM16 LE mono input via static same-origin AudioWorklet (`/audio/pcm16-capture-processor.js`, strict `script-src 'self'` CSP) → 24 kHz PCM16 Hindi/English audio + streaming captions. Includes `90s` silence watchdog, `60s` idle teardown, `goAway` make-before-break handoff, and dead-socket eviction.
- **`gemini-4-hydrogen` (`v1` Interactions API, `store: false`):** Inline PDF/handwriting/whiteboard/typed analysis, transcript-grounded quizzes, distractor-specific corrections, and fresh Q2 generation with JSON schema + `assertBoundedJson()` + Zod + Unicode script checks (`U+0B80–U+0BFF`, `U+0900–U+097F`).

### Technology Stack
- **Frontend:** React 19, TypeScript, Vite 6, Tailwind CSS 4, `lucide-react`, `socket.io-client`, Firebase Web Auth SDK.
- **Backend:** Node.js `>= 22`, Express 5, Socket.IO 4, Firebase Admin SDK, `pdf-lib`, `multer`, `zod`, `qrcode`.
- **Cloud Platform:** Cloud Run (`asia-south1`, single-instance stateful `--max-instances=1`), Cloud Firestore Native (deny-by-default rules), Secret Manager (per-secret least-privilege bindings).

---

## Local Setup

```bash
cp .env.example .env.local   # Add your GEMINI_API_KEY (never commit .env.local)
npm ci
npm run typecheck
npm test
npm run build
npm run start                # http://localhost:8080
```

See [`.env.example`](./.env.example) for every supported required and optional environment variable. `ALLOW_DEV_AUTH` defaults to `false` and is **strictly blocked (`403`) in production** (`NODE_ENV=production`).

---

## Google Cloud Run Deployment

1. Create secrets in **Google Secret Manager** (`GEMINI_API_KEY`, `SESSION_SIGNING_SECRET`, and optionally `TEACHER_ACCESS_PASSPHRASE` as a contingency when Identity Platform isn't initialized).
2. Grant `roles/secretmanager.secretAccessor` **per individual secret** (never project-wide) to your Cloud Run runtime service account.
3. Update placeholder values in [`cloud-run-env.yaml`](./cloud-run-env.yaml) with your own GCP project ID and allowlisted educator email.
4. Deploy with [`scripts/deploy-cloud-run.sh`](./scripts/deploy-cloud-run.sh):
   ```bash
   GOOGLE_CLOUD_PROJECT=your-gcp-project-id ./scripts/deploy-cloud-run.sh
   ```
5. Deploy [`firestore.rules`](./firestore.rules) (`allow read, write: if false;`) — all Firestore access is backend-mediated via Admin SDK.

---

## Testing & Security Verification

```bash
npm ci               # Verify lockfile reproducibility
npm run typecheck    # Client + server TypeScript checks
npm test             # 36/36 unit & security tests (captions, RBAC, scoring, sandbox, quiz)
npm run build        # Production Vite SPA + compiled server
npm audit --omit=dev # Production supply-chain check
```

See [`SBOM.json`](./SBOM.json) (CycloneDX 1.5, 591 locked packages, zero GPL/AGPL) and [`docs/quality/`](./docs/quality/) for complete QA, accessibility, compatibility, and performance reports.

---

## Responsible AI, Privacy & Known Limitations

- **Implemented controls:** Mandatory teacher approval gate (`DRAFT → APPROVED → PUBLISHED`), server-only answer keys, deterministic TypeScript grading, XML-escaped prompt-injection delimiting, `422` silence refusal, honest `uncertaintyFlags` / `incompleteTranscript`, zero raw live audio stored, `store: false` on Hydrogen API calls, strict CSP/HSTS/`Permissions-Policy`, and `0` leaked secrets.
- **Known limitations (disclosed honestly):**
  - `zod 3.25.76` HIGH advisory (`GHSA-mrhx-c7xc-m3w5`) is **mitigated** (`256 KB` body limit + recursive `assertBoundedJson()`) and **deferred** until a Zod v4 migration.
  - Firebase Google Sign-In is implemented but blocked when Identity Platform is uninitialized (Secret-Manager passphrase contingency active).
  - In-memory sandbox daily/rate quotas reset on restart and are **operational abuse controls, not guaranteed billing caps**.
  - Single-instance Cloud Run (`--max-instances=1`) requires a Redis Socket.IO adapter & durable counters for horizontal scale.
  - Simulated comprehension deltas (`25% → 100%`) and 25-learner Socket.IO tests are **engineering validations**, not human efficacy studies.
  - Firefox, Safari/WebKit, iOS physical device tests, `axe-core` CLI, and real classroom pilot remain `NOT RUN`.

---

## Proposed Future Roadmap *(Not Yet Built)*

- **Phase 1:** 3–5 adult NGO/vocational pilots, Firebase Google Sign-In enablement, Zod v4 upgrade, `axe-core` CI, cross-browser device QA.
- **Phase 2:** Multi-instance Cloud Run (Redis Socket.IO adapter + durable quotas), dedicated runtime service account, additional Indian languages (TE, KN, ML, BN, MR).
- **Phase 3:** DPDP Section 9 parental/institutional consent & erasure APIs for K–12, Private Tutoring & Learning Studio modes, optional standalone Workspace integration patterns *(no Google affiliation or endorsement claimed)*.

---

## Documentation Index

- **Governance:** [SECURITY.md](./SECURITY.md) · [PRIVACY.md](./PRIVACY.md) · [RESPONSIBLE_AI.md](./RESPONSIBLE_AI.md) · [THREAT_MODEL.md](./THREAT_MODEL.md) · [CONTRIBUTING.md](./CONTRIBUTING.md) · [CODE_OF_CONDUCT.md](./CODE_OF_CONDUCT.md) · [CHANGELOG.md](./CHANGELOG.md) · [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md) · [RELEASE_READINESS.md](./RELEASE_READINESS.md)
- **Deep Docs:** [docs/architecture/](./docs/architecture/) · [docs/security/](./docs/security/) · [docs/compliance/](./docs/compliance/) · [docs/quality/](./docs/quality/) · [docs/deployment/](./docs/deployment/)

---

## License & Attribution

Licensed under the [Apache License, Version 2.0](./LICENSE). See [NOTICE](./NOTICE) and [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md). Built for the **Google Gemini 4 Sprints — Hyderabad Edition** hackathon (December 2026).
