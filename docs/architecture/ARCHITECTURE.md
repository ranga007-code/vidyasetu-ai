# VidyaSetu AI V6.0 — Architecture (`ARCHITECTURE.md`)

> **"Teach once. Learn in any language."**

## High-Level Single-Origin Topology (Google Cloud Run — `asia-south1`)

```mermaid
flowchart LR
  Teacher["Teacher Browser<br/>(Mic AudioWorklet 16kHz PCM)"] -->|"HTTPS + WSS"| CR["Cloud Run Single Instance<br/>Express + Socket.IO + Vite SPA"]
  LHI["Hindi Learners<br/>(24kHz PCM + Captions)"] <-->|"WSS room:audio:hi"| CR
  LEN["English Learners<br/>(24kHz PCM + Captions)"] <-->|"WSS room:audio:en"| CR
  LTA["Tamil Learners<br/>(16kHz Passthrough)"] <-->|"WSS room:audio:ta"| CR

  CR -->|"1 WS / language: hi, en<br/>(v1beta BidiGenerateContent)"| GLT["Gemini 4 Live Translate"]
  CR -->|"v1 Interactions API<br/>(store: false)"| GH["Gemini 4 Hydrogen"]
  CR -->|"Admin SDK Only<br/>(deny-by-default rules)"| FS["Firestore Native<br/>(asia-south1)"]
  CR -->|"Secrets injected at boot"| SM["Secret Manager"]
```

## Key Design Boundaries

1. **1-Per-Language Upstream Fan-Out:** Node.js holds **at most one** `gemini-4-live-translate` WebSocket per active target language (`hi`, `en`) per classroom. Tamil original audio bypasses AI (`5 ms` local passthrough).
2. **Dual `@google/genai 3.12.0` Clients:** `v1` client for `gemini-4-hydrogen` (`interactions.create`); `v1beta` client for `gemini-4-live-translate` (`ai.live.connect`).
3. **Persistence vs. Transient Media:**
   - **Firestore Native (`asia-south1`):** Classrooms, hashed expiring invites, pseudonymous members, `DRAFT → APPROVED → PUBLISHED` explanations/corrections, assessments, isolated top-level **`assessmentAnswerKeys/{assessmentId}`**, atomic learner attempts, and matched cohort verification reports.
   - **Bounded Temporary Memory Only (NO GCS):** Uploaded PDFs (`<= 10 MB`, `<= 15 pages`, parsed with `pdf-lib`) and handwritten images live strictly in memory with TTL cleanup. Live raw audio is **never** persisted.
4. **Zero-Client-Trust Security:** Server verifies every REST & Socket.IO request (Firebase Admin `verifyIdToken` + allowlist, signed expiring invite-gated learner tokens, optional Secret Manager teacher passphrase contingency when Identity Platform isn't initialized). `firestore.rules` denies all direct client reads/writes (`allow read, write: if false;`).
5. **Single-Instance Pilot Note:** `--max-instances=1`, `--no-cpu-throttling`, `--no-use-http2`, `--timeout=3600`, `--session-affinity`. Horizontal scaling beyond 1 instance is explicitly out of scope for MVP (future design: Redis adapter + leader-pinned Live Translate worker).

## Enabled APIs (`<GCP_PROJECT_ID>`)
- `generativelanguage.googleapis.com` *(pre-enabled)*
- `run.googleapis.com`, `cloudbuild.googleapis.com`, `artifactregistry.googleapis.com`
- `firestore.googleapis.com`, `identitytoolkit.googleapis.com`, `securetoken.googleapis.com`
- `secretmanager.googleapis.com`
