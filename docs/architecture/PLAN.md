# VidyaSetu AI V5.0 — Executable Implementation Plan (`PLAN.md`)

**Workflow:** RPI — Phase P (`Plan`) complete; awaiting approval for Phase I (`Implement`).
**Submission Deadline:** December 29, 2026, 11:59 PM IST *(~34 hours remaining from 2026-12-28 14:04 IST; target demo-ready freeze by Dec 29, 19:00 IST).*
**Source of Truth:** [PRD.md](file://./PRD.md), [AGENTS.md](file://./AGENTS.md), [RESEARCH.md](file://./RESEARCH.md), [TEST_RESULTS.md](file://./TEST_RESULTS.md), [STATUS.md](file://./STATUS.md).

---

## 1. Fixed Architecture & Verified Baseline

- **Frontend:** React 19 + TypeScript + Vite + Tailwind CSS (served directly from Express as a single origin).
- **Backend:** Node.js `v26.10.0` + Express + Socket.IO (`perMessageDeflate: false`, 20s ping / 15s timeout).
- **AI SDK (`@google/genai 3.12.0` — validated runtime):**
  - `v1` singleton → **`gemini-4-hydrogen`** (`ai.interactions.create`, `store: false`, `thinking_level: "medium" | "low"`, `max_output_tokens: 32768`; contingency `GEMINI_MULTIMODAL_MODEL=gemini-helium`).
  - `v1beta` singleton → **`gemini-4-live-translate`** (`ai.live.connect` `BidiGenerateContent` WS, `16 kHz` 16-bit LE mono PCM in / `24 kHz` out; `inputAudioTranscription: {}` on **one** primary stream only; `outputAudioTranscription: {}` on both; `echoTargetLanguage: true` on `en`, `false` on `hi`).
- **Pilot Scale Target:** **1** active classroom, **5** adult learners, **2** translated language channels (`hi`, `en`) + Tamil (`ta`) original passthrough.
- **Storage & State:** Bounded temporary in-memory store for uploaded lesson materials (`<= 10 MiB`, `<= 15 pages`, auto-cleared on room end / TTL) + Firestore (Admin SDK only, `allow read, write: if false;`) + Firebase Auth (Google Sign-In for teacher; expiring `SHA-256` invite tokens + Google/Anonymous Auth for adult learners). **No GCS bucket, no RAG/File Search, no Redis, no video/screen-share.**
- **Cloud Run (Modest Pilot Sizing, `asia-south1`):** `--max-instances=1`, `--min-instances=0` (dev) / `--min-instances=1` (demo), `--cpu=1`, `--memory=1Gi` *(bump to `2Gi` only if PDF rendering spikes memory)*, `--concurrency=40`, `--timeout=3600`, `--no-use-http2`, `--no-cpu-throttling`, `--session-affinity`, `--execution-environment=gen2`.
- **Zod Validation Lesson (from `TEST_RESULTS.md`):** Apply Unicode script regex checks (`ta` `\u0B80-\u0BFF`, `hi` `\u0900-\u097F`) to **prose fields only** (`stem`, `explanation`, `correction`, `summary`) — **never** to short numeric/SI-unit/formula option labels (e.g. `"2 A"`, `"3 A"`, `"V = I * R"`).

---

## 2. Implementation Sequence (G1 → G7)

Total active build target: **~13–16 focused hours** across Dec 28–29 (leaving generous buffer for live Tamil testing, bug fixes, and submission recording).

| Gate | Est. Duration | Scope & Deliverables | Testable Exit Criteria | Key Blockers / Notes |
| :--- | :--- | :--- | :--- | :--- |
| **G1 — Foundation** | **2.0 hrs** | Monorepo scaffold (`package.json`, `tsconfig.json`, Vite + Tailwind v4, Express + Socket.IO server, `tsx` dev script), design tokens & typography (enterprise VidyaSetu palette), **4-mode homepage** (Live Classroom active; Private Tutoring, Professional Mentoring, Learning Studio clearly marked *Coming soon*), shared TypeScript contracts (`shared/contracts.ts`), room state store & auth middleware skeleton (with dev-mode mock/token guard strictly gated off in `NODE_ENV=production`). | `npm run build` succeeds; `GET /api/healthz` returns `200`; homepage renders all 4 modes responsively on desktop & mobile viewport; TypeScript strict check passes (`tsc --noEmit`). | None. |
| **G2 — Realtime Classroom** | **3.0 hrs** | Teacher mic capture + `AudioWorklet` resampling to `16 kHz` 16-bit LE mono PCM (`3,200`-byte / `100 ms` binary frames); server `LiveTranslateManager` holding **at most 1 upstream `gemini-4-live-translate` session per active target language (`hi`, `en`)**; lazy open / 60s zero-listener idle close / 90s silence watchdog; `ta` direct audio passthrough; `ta`/`hi`/`en` caption fan-out + captions-only toggle; browser `AudioWorklet`/Web Audio `24 kHz` PCM playback queue; reconnect + state resync; live teacher mic test. | Teacher opens mic & speaks Tamil; Hindi & English tabs receive translated audio + live captions via **2 total** upstream Gemini WS sessions (verified by server counter); Tamil tab gets original audio + Tamil captions; captions-only tab receives captions with zero audio bytes; mute/stop cleanly closes upstream WS. | **Live Tamil speech translation quality & first-audio latency** must be verified live here (either with mic or `fixtures/` recording). |
| **G3 — Material Intelligence** | **2.5 hrs** | Teacher upload UI for **PDF** (`<= 10 MiB`, `<= 15 pages`), **handwritten image** (`PNG`/`JPEG`/`WebP`), or **typed notes**; bounded in-memory material store with TTL cleanup; inline Gemini 4 Hydrogen multimodal processing (`ai.interactions.create`, `store: false`, `thinking_level: "medium"`, `max_output_tokens: 32768`); source-grounded trilingual explanation draft (`materialId`, `pageNumber`, verbatim source span, `ocrConfidence`); **mandatory teacher review & `DRAFT → APPROVED → PUBLISHED` gate**; synchronized shared lesson canvas pointer (`activePointer`) with image/text fallbacks; initial MCQ assessment generation (`questionId`, `conceptTag`, `optionId: A/B/C/D`). | Uploaded synthetic PDF (and typed notes) produces trilingual explanation + citation + 3–5 MCQs passing Zod validation (prose script check only); learners **cannot** fetch `DRAFT` items; teacher clicking *Approve & Publish* broadcasts explanation & page pointer to all connected learners. | Handwritten note photo still needs live verification (covered again in G7 if fixture arrives later). |
| **G4 — Learning Intelligence** | **2.5 hrs** | Separate server-only `answerKeys` store (never returned to learner endpoints/events); **deterministic TypeScript scoring** on canonical option IDs (`A/B/C/D`); observed distractor tally (no hallucinated wrong answers); AI-drafted localized corrective explanation grounded in **actual** wrong options + lesson source; mandatory teacher approval before publishing correction; **fresh Q2 follow-up generation** (`thinking_level: "low"`, same `conceptTag`, stem overlap `< 0.60` guard); **actual matched learner intelligence report** computed strictly over `U_initial ∩ U_followup`. | Learners submit Q1 → server scores deterministically & strips keys → teacher sees real wrong-option counts → teacher approves correction → learners see approved correction in `ta`/`hi`/`en` → teacher launches fresh Q2 → dashboard displays exact matched count & pre/post delta (0 fabrication if unmatched). | None. |
| **G5 — Security & Reliability** | **2.0 hrs** | Firebase Admin `verifyIdToken()` on REST + Socket.IO handshakes; teacher Google email allowlist (`ALLOWED_TEACHER_EMAILS`); cryptographic `SHA-256` hashed expiring/revocable invite tokens redeemed in atomic transaction; strict room RBAC (zero client trust for `role`/`score`/`roomId`/`approved`); file MIME/magic-byte & size/page validation; untrusted-material prompt delimiting + closed-set MCQ learner inputs; hard runtime caps (1–3 rooms, 5–25 learners, 20m live cap, 25 Hydrogen calls/room); `SIGTERM` graceful drain; disconnect recovery; temp memory purge on room close. | Unit tests pass for RBAC, expired/revoked invite rejection, key isolation, Zod schemas, approval state transitions, deterministic scoring & `U_initial ∩ U_followup` math; `GEMINI_API_KEY` absent from built frontend `dist/`; zero raw tokens/PII in logs. | Firebase Auth provider setup (needed for live Google/Anonymous sign-in beyond local tests). |
| **G6 — Deployment** | **1.5 hrs** | Production multi-stage `Dockerfile` (`node:22-slim` or `node:24-slim`), Express serving compiled Vite SPA + `/api` + `/socket.io`, `.gcloudignore` / `.dockerignore`, Firestore deny-by-default rules (`firestore.rules`), Secret Manager wiring for `GEMINI_API_KEY`, **user approval gate** before enabling GCP APIs and deploying to Cloud Run (`asia-south1`). | Cloud Run service healthy at HTTPS URL; WSS upgrade works end-to-end; Firestore persists room/invite/attempt/verification state; secrets injected via Secret Manager only. | **BLOCKER (Approval Gate):** Enabling `run`, `cloudbuild`, `artifactregistry`, `firestore`, `identitytoolkit`, `securetoken`, `secretmanager` + Firebase Console Auth setup requires explicit user approval. |
| **G7 — Validation & Submission** | **2.0 hrs** | End-to-end functional walkthrough, mobile browser viewport tests (Android/iOS simulation + real phone if available), live Tamil→Hindi/English translation quality & first-audio latency capture, handwritten material test, negative authorization tests (wrong room, expired invite, learner hitting teacher approval or answer-key endpoints), 2 consecutive clean demo runs, live URL evidence & final README/submission notes. | All 8 PRD acceptance criteria pass on live Cloud Run URL; 2 consecutive demo runs succeed cleanly; final `TEST_RESULTS.md` & `STATUS.md` updated. | Requires real Tamil audio/mic & handwritten fixture for complete live proof. |

---

## 3. Repository Layout & File Ownership (Zero Collisions)

To build cleanly with **1 coordinator + up to 3 focused workers** (parallelizing G1–G4 safely):

```text
./
├── shared/                     # OWNED BY: coordinator (contract lock before parallel edits)
│   ├── contracts.ts            # Room, member, material, explanation, assessment, event types
│   └── schemas.ts              # Zod schemas (prose-only script regex, canonical IDs, caps)
├── server/
│   ├── index.ts                # OWNED BY: backend-core (Express, static SPA, HTTP/WSS, SIGTERM)
│   ├── config.ts               # OWNED BY: backend-core (env parsing, hard runtime caps)
│   ├── auth.ts                 # OWNED BY: backend-core (Firebase Admin verifyIdToken, invites, RBAC)
│   ├── store.ts                # OWNED BY: backend-core (Firestore adapter + bounded in-memory materials)
│   ├── routes/
│   │   ├── classrooms.ts       # OWNED BY: backend-core (CRUD, invites, pointers, approvals)
│   │   ├── materials.ts        # OWNED BY: backend-core (upload, validation, Hydrogen orchestration)
│   │   └── assessments.ts      # OWNED BY: backend-core (Q1/Q2, deterministic scoring, matched report)
│   ├── ai/
│   │   ├── clients.ts          # OWNED BY: backend-core (dual v1 & v1beta @google/genai singletons)
│   │   ├── hydrogen.ts         # OWNED BY: backend-core (explain, Q1, correction, fresh Q2 + repair)
│   │   └── liveTranslate.ts    # OWNED BY: realtime-audio (1-per-lang WS pool, watchdogs, fan-out)
│   └── socket.ts               # OWNED BY: realtime-audio (Socket.IO auth, rooms, audio/caption relay)
├── src/
│   ├── main.tsx, index.css     # OWNED BY: frontend-ui (Tailwind, design tokens, routing)
│   ├── lib/
│   │   ├── api.ts, socket.ts   # OWNED BY: frontend-ui (typed REST + Socket.IO client + reconnect)
│   │   ├── firebase.ts         # OWNED BY: frontend-ui (Firebase Auth client)
│   │   └── audio.ts            # OWNED BY: realtime-audio (AudioWorklet 16kHz capture & 24kHz playback)
│   ├── components/             # OWNED BY: frontend-ui (Canvas, Captions, MCQ, Insights, Badges)
│   └── pages/
│       ├── HomePage.tsx        # OWNED BY: frontend-ui (4-mode unified homepage)
│       ├── TeacherStudio.tsx   # OWNED BY: frontend-ui (desktop/tablet teacher studio)
│       └── LearnerView.tsx     # OWNED BY: frontend-ui (mobile-first learner classroom)
├── tests/                      # OWNED BY: coordinator / verifier
│   └── core.test.ts            # Scoring, U_initial∩U_followup, RBAC, Zod, approval transitions
├── Dockerfile                  # OWNED BY: coordinator (G6)
└── firestore.rules             # OWNED BY: coordinator (G6: allow read, write: if false;)
```

**Rule:** `shared/contracts.ts` and `shared/schemas.ts` are written **first** by the coordinator and frozen before workers edit `server/` and `src/` in parallel.

---

## 4. Core Interface Contracts

### 4.1 REST API (Authenticated via `Authorization: Bearer <Firebase ID Token>`)
- `GET /api/healthz` — Public liveness probe (`{ status: "ok", uptimeSec }`, no AI calls).
- `POST /api/classrooms` — Teacher creates classroom (returns `{ classroomId, title, limits }`).
- `POST /api/classrooms/:id/invites` — Teacher creates expiring invite token (returns raw token **once**; DB stores `SHA-256` hash).
- `POST /api/classrooms/:id/join` — Learner redeems invite token + selects `{ preferredLang: "ta" | "hi" | "en", captionsOnly: boolean }`.
- `GET /api/classrooms/:id/state` — Hydrates room metadata, active pointer, **only `PUBLISHED`** explanations/corrections/assessments (never `answerKeys` for learners).
- `POST /api/classrooms/:id/pointer` — Teacher updates `{ materialId, pageNumber }`.
- `POST /api/classrooms/:id/materials` — Teacher uploads multipart PDF/image or typed notes (bounded in-memory, `<= 10 MiB`, `<= 15 pages`).
- `POST /api/classrooms/:id/materials/:mid/explain` — Generates `DRAFT` trilingual source-grounded explanation via `gemini-4-hydrogen`.
- `POST /api/classrooms/:id/explanations/:eid/status` — Teacher transitions `DRAFT → APPROVED → PUBLISHED`.
- `POST /api/classrooms/:id/assessments/generate` — Teacher generates `initial` (`Q1`) or `followup` (`Q2`, requires `priorQuestionId` + same `conceptTag`) assessment; strips `correctOptionId` into server-only `answerKeys`.
- `POST /api/classrooms/:id/assessments/:aid/submit` — Learner submits `{ questionId, selectedOptionId: "A" | "B" | "C" | "D" }`; server scores deterministically.
- `POST /api/classrooms/:id/assessments/:aid/correction` — Teacher drafts `DRAFT` corrective explanation from **observed** wrong options.
- `POST /api/classrooms/:id/corrections/:cid/status` — Teacher transitions `DRAFT → APPROVED → PUBLISHED`.
- `GET /api/classrooms/:id/verification/:conceptTag` — Returns **actual matched** `{ initialCount, followupCount, matchedCount, preAccuracy, postAccuracy, delta }`.

### 4.2 Socket.IO Events (Handshake Auth: `socket.handshake.auth.token`)
- **Client → Server:** `room:join`, `room:preference` (`ta|hi|en`, `captionsOnly`), `teacher:audio:chunk` (binary `3,200`-byte `16 kHz` PCM), `teacher:audio:state` (`live|muted|stopped`), `teacher:pointer`.
- **Server → Client:** `audio:pcm` (binary `16 kHz` for `ta` or `24 kHz` for `hi`/`en`, only to `room:<id>:audio:<lang>`), `caption:update` (`{ lang, source, text, isFinal, seq }`, to `room:<id>:captions:<lang>`), `pointer:update`, `content:published` (explanation/correction/assessment), `metrics:update` (live upstream session count + learner counts — proves 1-per-language fan-out!), `assessment:tally` (teacher only), `system:notice` (limits, reconnect, idle close).

---

## 5. GCP APIs Requiring Explicit User Approval (Gate G6 Only)

Do **not** enable until G1–G5 pass locally and user approves:
1. `run.googleapis.com` (Cloud Run)
2. `cloudbuild.googleapis.com` (source build)
3. `artifactregistry.googleapis.com` (container images)
4. `firestore.googleapis.com` (Native DB in `asia-south1`)
5. `identitytoolkit.googleapis.com` & `securetoken.googleapis.com` (Firebase Auth — Google + Anonymous providers enabled in console)
6. `secretmanager.googleapis.com` (inject `GEMINI_API_KEY` into Cloud Run)

*(Already enabled: `generativelanguage.googleapis.com`. Not needed for MVP: GCS bucket, Redis/Memorystore, Vertex AI.)*

---

## 6. Unresolved Blockers Entering Phase I

1. **Real Tamil Audio & Handwritten Note Fixtures:** Actual Tamil→Hindi/English voice translation, Tanglish code-switching, first-audio latency, and handwritten image OCR remain to be verified live in **G2 / G3 / G7** (either live mic or files placed in `fixtures/`).
2. **Cloud API Enablement & Firebase Console Setup:** Gated on explicit user approval in **G6**.
