# VidyaSetu AI V5.0 — Phase R Consolidated Research (`RESEARCH.md`)

**Date:** 2026-12-28
**Coordinator:** Principal Engineering Coordinator
**Research Swarm:** `@realtime-gemini`, `@multimodal-ai`, `@cloud-architect`
**GCP Project:** `<GCP_PROJECT_ID>` (AI Studio Billing Tier 3 reported; HTTP 200 auth check only — **not** proof of Live Translate or Hydrogen streaming/generation)
**Scope:** Research only. Zero application code implemented, zero cloud resources created, zero APIs enabled, `.env.local` untouched.

### Detailed Specialist Reports (Scratch Archive)
- Real-time audio & Live Translate: [research-realtime.md](file://<LOCAL_ARTIFACT_PATH>)
- Multimodal AI, schemas & scoring: [research-multimodal.md](file://<LOCAL_ARTIFACT_PATH>)
- Cloud Run, Firebase, Firestore & security: [research-cloud.md](file://<LOCAL_ARTIFACT_PATH>)

### Evidence Tag Legend
- **`VERIFIED DOCUMENTATION`** — Confirmed in official Google docs or installed official `gemini-api` / `google-cloud-developer` plugins.
- **`VERIFIED RUNTIME`** — Verified directly in the local environment (`STATUS.md`, `node v26.10.0`, `gcloud 596.0.2` `--help`).
- **`ASSUMPTION`** — Recommended hackathon engineering policy / cap not mandated by vendor docs.
- **`BLOCKER`** — Unverified runtime dependency or human-approval gate required before Phase I UI / Cloud Deploy.

---

## 1. Confirmed Architecture Decisions

| Layer | Confirmed Decision | Evidence Tag | Key Source |
| :--- | :--- | :--- | :--- |
| **SDK & Runtime** | `@google/genai` (`>= 3.9.0`; never `@google/generative-ai`) on Node.js `>= 22` (local `v26.10.0`) | `VERIFIED DOCUMENTATION` + `VERIFIED RUNTIME` | `gemini-live-api-dev/SKILL.md`, `gemini-api-dev/SKILL.md`, `STATUS.md` |
| **Dual Client Pattern** | Separate singletons: `v1` default client for Hydrogen (`interactions.create` + `files.*`); `v1beta` pinned client for Live Translate (`ai.live.connect`) | `VERIFIED DOCUMENTATION` | `https://aistudio.google.com/docs/api-versions.md` |
| **Real-Time Translation** | **`gemini-4-live-translate`** via server-side `BidiGenerateContent` WebSocket (`v1beta`). Source `ta` auto-detected; targets `"hi"`, `"en"`. `<2s` start, 60-min max session. | `VERIFIED DOCUMENTATION` | `https://aistudio.google.com/docs/models/gemini-4-live-translate.md`, `https://aistudio.google.com/docs/live-api/live-translate.md` |
| **Tamil-Only STT / Fallback** | **`gemini-transcribe-live-1`** only when `ta` captions needed and `hi=0 && en=0` (`$0.38/hr`, 10-min rotation). **`gemini-live-1`** emergency fallback only if Workshop key blocks `gemini-4-live-translate`. | `VERIFIED DOCUMENTATION` | `https://aistudio.google.com/docs/models/gemini-transcribe-live-1.md`, `https://aistudio.google.com/docs/models/gemini-live-1.md` |
| **Fan-Out Architecture** | **1 upstream Gemini session per active target language (`hi`, `en`)**, fanned out by Node.js Socket.IO rooms (`audio:{lang}`, `captions:{lang}`). Tamil original audio relayed directly at 16 kHz (`0 ms` AI overhead). | `VERIFIED DOCUMENTATION` + `ASSUMPTION` | `gemini-live-api-dev/SKILL.md` |
| **Multimodal & Learning AI** | **`gemini-4-hydrogen`** via **Interactions API** (`ai.interactions.create`, `store: false`). `1,048,576` unified context, `65,536` sync output cap, `$1.50/1M` in, `$7.50/1M` out (incl. thinking), `$0.075/1M` implicit prefix cache hits. Drop-in env fallback: **`gemini-helium`**. | `VERIFIED DOCUMENTATION` | `https://aistudio.google.com/docs/whats-new-gemini-4-hydrogen.md`, `https://aistudio.google.com/docs/whats-new-gemini-helium.md` |
| **Material Ingestion** | Upload PDFs (`type: "document"`, `resolution: "medium" \| "high"`, `content_layers: ["page_image", "page_text"]`) & handwritten images (`type: "image"`, `resolution: "ultra_high"`) once per lesson via **Files API** (`ai.files.upload`), poll until `ACTIVE`, reuse `uri` across all 4 stages. **Skip File Search / RAG.** | `VERIFIED DOCUMENTATION` | `https://aistudio.google.com/docs/files.md`, `https://aistudio.google.com/docs/document-processing.md`, `gemini-embeddings-rag/SKILL.md` |
| **Structured Output & Scoring** | Top-level `response_format: { type: "text", mime_type: "application/json", schema }` + server-side **Zod** validation + Unicode script checks (`ta`/`hi`) + 1-shot bounded repair. Canonical `questionId`/`optionId` (`A/B/C/D`); deterministic TS scoring; `assessmentAnswerKeys` strictly server-only. | `VERIFIED DOCUMENTATION` + `ASSUMPTION` | `https://aistudio.google.com/docs/structured-output.md`, `gemini-api-cli/SKILL.md` |
| **Safety & Teacher Gate** | Untrusted-material prompt isolation + closed-set MCQ learner inputs (no learner free-text into AI) + mandatory **`DRAFT → APPROVED → PUBLISHED`** teacher state machine. | `ASSUMPTION` (Frozen Scope) | `PRD.md` |
| **Hosting & WebSockets** | **Single-instance Cloud Run (`asia-south1` Mumbai)**: `--max-instances=1`, `--no-cpu-throttling`, `--execution-environment=gen2`, `--cpu=2`, `--memory=2Gi`, `--concurrency=250`, `--timeout=3600`, `--no-use-http2`, `--session-affinity`, `--min=0` dev / `--min=1` demo. Serve built Vite SPA directly from Express (single origin HTTPS + WSS). | `VERIFIED DOCUMENTATION` + `VERIFIED RUNTIME` (`gcloud help run deploy`) | `https://cloud.google.com/run/docs/tutorials/websockets`, `https://cloud.google.com/run/docs/configuring/cpu-allocation` |
| **Auth & Authorization** | Teacher: verified Google Sign-In (`ALLOWED_TEACHER_EMAILS`). Learners: cryptographic invite token (`SHA-256` hashed in Firestore, atomic redemption) + Firebase Auth (Google Sign-In or invite-gated Anonymous Auth for fast live demos with persistent `uid`). `verifyIdToken()` on REST + Socket.IO handshake. | `VERIFIED DOCUMENTATION` + `ASSUMPTION` | `https://firebase.google.com/docs/auth/admin/verify-id-tokens` |
| **Database & Media Storage** | Firestore (Native, `asia-south1`) with **deny-by-default rules** (`allow read, write: if false;`) — 100% Admin SDK backend-mediated. Private GCS bucket (`asia-south1`) with **1-day `Delete` lifecycle rule** + authenticated Express proxy (no `/tmp` RAM OOM, no `signBlob` dependency). | `VERIFIED DOCUMENTATION` + `ASSUMPTION` | `https://cloud.google.com/storage/docs/lifecycle` |
| **Workshop Key Runtime** | Both `gemini-4-live-translate` dual-stream WebSocket AND `gemini-4-hydrogen` multimodal structured JSON remain **unverified at runtime** on `<GCP_PROJECT_ID>`. | **`BLOCKER`** | `STATUS.md` — cleared by Phase I Step 0 smoke tests |

---

## 2. Exact SDK, Model & API Recommendations

### 2.1 Audio & Captions (`gemini-4-live-translate`)
- **Transport:** `BidiGenerateContent` WebSocket via `ai.live.connect(...)` on `v1beta` client (`gemini-4-live-translate` does **not** support Live Interactions / WebRTC or unary `generateContent`).
- **Input Audio:** Raw 16-bit LE mono PCM @ **16 kHz** (`audio/pcm;rate=16000`), **`3,200`-byte (`100 ms`)** binary chunks.
- **Output Audio:** Raw 16-bit LE mono PCM @ **24 kHz** (filter leading `<= 4`-byte zero chunks).
- **Language Config:** `translationConfig: { targetLanguageCode: "hi" | "en", echoTargetLanguage: boolean }`. Source language (`ta`) is auto-detected (do **not** pass `sourceLanguageCode`).
  - Set `echoTargetLanguage: true` on `en` (prevents English STEM code-switching/Tanglish phrases from being silenced) and `false` on `hi` (test during smoke test).
- **Transcription:**
  - `responseModalities: [Modality.AUDIO]` (mandatory; `[Modality.TEXT]` is rejected).
  - `inputAudioTranscription: {}` on **one** primary upstream stream only (prevents duplicate `ta` captions).
  - `outputAudioTranscription: {}` on both `hi` and `en` streams (concatenate incremental chunks until `turnComplete`).
  - Captions-only learners subscribe only to `captions:{lang}` Socket.IO rooms; if `audioSubscribers[lang] === 0`, Node drops audio bytes while continuing to broadcast captions.
- **Unsupported Fields (omit):** `thinkingConfig`, `tools`, `sessionResumption`, `contextWindowCompression`, `enableAffectiveDialog`, `proactiveAudio: false`.

### 2.2 Multimodal & Structured Learning (`gemini-4-hydrogen`)
- **Transport:** `ai.interactions.create(...)` on default `v1` client (`store: false`).
- **`thinking_level` & Token Budget:**
  - Explanations, Initial Quiz, Distractor Correction: `generation_config: { thinking_level: "medium", max_output_tokens: 32768 }`.
  - Fresh Follow-Up Verification Quiz: `generation_config: { thinking_level: "low", max_output_tokens: 32768 }`.
  - **Hard `400` Traps:** Never pass `thinking_level: "minimal"` (invalid on `gemini-4-hydrogen`), never pass `top_k`, never pass `resolution: "ultra_high"` on PDF `document` blocks (images only), and never set tight `max_output_tokens` (thinking tokens share that cap!).
- **4 Core Structured Schemas:**
  1. `LessonExplanationDraft` — `materialId`, `pageNumber`, `verbatimSourceSpan`, `ocrConfidence`, localized `{ ta, hi, en }` explanations, `status: "DRAFT"`.
  2. `AssessmentDraft` — `assessmentId`, `conceptTag`, `questions[]` with canonical `questionId`, localized stems, canonical options `A/B/C/D`, and `answerKey` (stripped into server-only `assessmentAnswerKeys/{assessmentId}`).
  3. `CorrectionDraft` — grounded strictly in observed wrong-option tallies + source excerpt, localized `{ ta, hi, en }`, `status: "DRAFT"`.
  4. `FollowUpQuestionDraft` — fresh question on same `conceptTag`, excluding prior `questionId`/stem (server enforces `< 0.60` token overlap check).

### 2.3 Reconciled Upload & Runtime Cost Caps (`ASSUMPTION`)
To protect organizer Workshop Tier 3 billing and Cloud Run memory (`2Gi`, `32 MiB` HTTP/1.1 body limit):
- Max active classrooms: **`3`**
- Max concurrent learners per classroom: **`25`**
- Live audio stream idle close: **`60s`** with zero listeners for a language; **`90s`** teacher silence watchdog (before Gemini's `120s` `WS 1008` abort)
- Live session cap: **`20 min`** default (`45 min` hard max; `120 min`/day cap)
- Teacher file upload cap: **`10 MiB`**, **`15 pages`** per PDF (`PNG`/`JPEG`/`WebP`/`PDF` only) *(tighter of the two specialist recommendations, well within Files API 50 MB / 1,000-page and Cloud Run 32 MiB limits)*
- Hydrogen generation cap: **`25` calls/classroom** (estimated `~$0.17` per complete 5-stage classroom loop)
- Live Translate cost estimate: **`~$2.21/hr` per active target language stream** (`$3.50/1M` audio in + `$21.00/1M` audio out; Tier 3 documented at `5M` TPM / ~50 concurrent sessions)
- Live audio persistence: **Disabled** (zero disk/DB retention); uploaded media auto-deleted via GCS 1-day lifecycle rule.

### 2.4 Firestore Schema Summary (Admin SDK Only; `allow read, write: if false;`)
- `classrooms/{classroomId}` — teacherOwnerUid, title, state, activePointer (`materialId`, `pageNumber`), activeAssessmentId, caps/usageCounters
- `classrooms/{classroomId}/invites/{inviteId}` — `tokenHash` (`SHA-256`), expiresAt, maxUses, usedCount, revoked
- `classrooms/{classroomId}/members/{uid}` — role (`teacher` \| `learner`), preferredLang (`ta` \| `hi` \| `en`), captionsOnly, joinedAt
- `classrooms/{classroomId}/materials/{materialId}` — type, gcsObjectPath, geminiFileUri, pageCount, ocrFlags, status
- `classrooms/{classroomId}/explanations/{explanationId}` — materialId, pageNumber, verbatimSourceSpan, `{ ta, hi, en }`, status (`DRAFT` \| `APPROVED` \| `PUBLISHED`)
- `classrooms/{classroomId}/assessments/{assessmentId}` — phase (`initial` \| `followup`), conceptTag, canonical questions/options (**NO answer keys**), status
- `assessmentAnswerKeys/{assessmentId}` — **top-level server-only collection** mapping `questionId -> correctOptionId`
- `classrooms/{classroomId}/attempts/{assessmentId}_{uid}` — deterministic idempotent attempt doc (`answers`, `score`, `submittedAt`)
- `classrooms/{classroomId}/corrections/{correctionId}` — observedDistribution, sourceExcerpt, `{ ta, hi, en }`, status (`DRAFT` \| `APPROVED` \| `PUBLISHED`)
- `classrooms/{classroomId}/conceptVerifications/{conceptTag}` — real matched pre/post metrics computed strictly over `U_initial ∩ U_followup`

---

## 3. Top Implementation Risks

| Risk | Severity | Mitigation |
| :--- | :--- | :--- |
| **Workshop key restricts `gemini-4-live-translate` or `gemini-4-hydrogen`** | **High** | Run Phase I Step 0 smoke tests immediately before building UI; keep `gemini-live-1` and `gemini-helium` env-configurable contingencies ready. |
| **120s Inactivity Trap (`WS 1008`, no `GoAway`)** | **High** | Send `{ audioStreamEnd: true }` and close upstream sessions on Mute/Quiz pause; 90s silence watchdog; keep 2s pre-roll PCM buffer on resume; warm make-before-break handoff on `goAway` (~50s left). |
| **Tanglish / English STEM code-switching dropped** | **Medium** | Enable `echoTargetLanguage: true` on `en` stream (`false` on `hi`) + client RMS noise gate; verify with real Tamil/English sample during smoke test. |
| **Hard `400` / Truncated JSON on Hydrogen** | **Medium** | Ban `thinking_level: "minimal"`, `top_k`, and PDF `ultra_high`; keep `max_output_tokens >= 32768`; validate every payload with Zod + 1-shot bounded repair. |
| **Cloud Run HTTP/2 or CPU throttling breaks WebSockets** | **High** | Enforce `--no-use-http2`, `--no-cpu-throttling`, `--max-instances=1`, `--timeout=3600`, `--session-affinity`, and single-origin Express SPA serving. |
| **Messy handwriting OCR hallucinations** | **Medium** | Use `resolution: "ultra_high"` on images, surface `ocrConfidence` warnings, and enforce mandatory teacher `DRAFT → APPROVED → PUBLISHED` review. |
| **Secret / Answer-Key leakage** | **High** | Separate `assessmentAnswerKeys`, deny-by-default Firestore rules, server-only `GEMINI_API_KEY`, Secret Manager on Cloud Run, zero raw token logging. |

---

## 4. Minimal Non-Destructive Smoke-Test Plan (Phase I Step 0)

Run **before** writing any React UI (total estimated cost `< $0.05`; clean up uploaded Files API objects immediately):

1. **Hydrogen Text + Structured JSON (`v1`):** One `interactions.create` call to `gemini-4-hydrogen` with `thinking_level: "low"`, `max_output_tokens: 32768`, `store: false`, and `response_format` returning `{ ta, hi, en }` JSON; verify Zod parse + Unicode scripts.
2. **Hydrogen PDF Ingestion (`v1`):** Upload a tiny 1–2 page PDF via `ai.files.upload`, poll until `ACTIVE`, extract grounded page-1 citation JSON, then call `ai.files.delete`.
3. **Hydrogen Handwritten Image (`v1`):** Upload a small handwritten JPEG/PNG at `resolution: "ultra_high"`, verify OCR + confidence flag JSON, then delete file.
4. **Live Translate Dual-Stream (`v1beta`):** Open **2 concurrent** `ai.live.connect` sessions (`gemini-4-live-translate`, targets `"hi"` and `"en"`, `inputAudioTranscription: {}` on primary only, `outputAudioTranscription: {}` on both), stream ~8 seconds of 16 kHz PCM Tamil speech sample (including 1 English STEM term), verify `hi`/`en` 24 kHz audio output + `ta`/`hi`/`en` caption chunks, then cleanly close both sessions.
5. **Read-Only GCP Pre-Deploy Check (requires user-approved out-of-sandbox `gcloud`):** Check enabled status of required APIs on `<GCP_PROJECT_ID>` without enabling anything yet.

---

## 5. Unresolved Blockers (Requiring Verification or User Approval)

1. **`BLOCKER` — Workshop Key Streaming/Generation Runtime:** HTTP 200 auth check is **not** proof that `gemini-4-live-translate` (`v1beta` dual WS) or `gemini-4-hydrogen` (`v1` multimodal + `response_format`) works on `<GCP_PROJECT_ID>`. Must pass Section 4 Smoke Tests in Phase I Step 0.
2. **`BLOCKER` — Sandbox `gcloud` Config Access:** Local standard sandbox cannot read `~/.config/gcloud/active_config` (`Errno 1`); read-only GCP checks require user-approved execution outside the sandbox.
3. **`BLOCKER` — GCP APIs & Firebase Auth Setup (Approval Required Before Deploy):** Check read-only first, then ask explicit user approval before enabling any disabled APIs among:
   - `run.googleapis.com`
   - `cloudbuild.googleapis.com`
   - `artifactregistry.googleapis.com`
   - `firestore.googleapis.com` (+ `asia-south1` Native DB)
   - `identitytoolkit.googleapis.com` & `securetoken.googleapis.com` (+ Firebase Console Google & Anonymous Auth setup)
   - `secretmanager.googleapis.com`
   - `storage.googleapis.com`
   - `generativelanguage.googleapis.com`
   - *(Optional)* `iamcredentials.googleapis.com` only if V4 Signed URLs are later used
4. **Non-Blocking Note — Developer Knowledge MCP `Forbidden`:** `google-cloud-developer_developer-knowledge` returns HTTP `Forbidden`; treated as non-blocking (official web docs + installed `gemini-api` plugin docs work).

---

## 6. Recommended Next Step

Approve entry into **RPI Phase P (Plan)** — or approve a focused **Phase I Step 0 Smoke Test** first (installing `@google/genai`, `zod`, and running the `< $0.05` read-only/ephemeral Gemini smoke tests against `.env.local` without printing secrets) so our two core model assumptions are converted to **`VERIFIED RUNTIME`** before finalizing the implementation plan and building the app.
