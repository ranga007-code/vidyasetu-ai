# Threat Model (`THREAT_MODEL.md`)

**Scope:** VidyaSetu AI `v6.2.0` (`RC7`, `vidyasetu-ai-00017-z2q`) — single-instance Cloud Run backend, React SPA, Socket.IO (`/`, `/sandbox`), Firestore Native, Secret Manager, Gemini 4 Live Translate & Hydrogen.

## Trust Boundaries
1. **Browser (untrusted)** ↔ **Cloud Run HTTPS/WSS** (strict CSP, CORS, rate limits, auth verification).
2. **Public `/sandbox` user** ↔ **Authenticated classroom state** (separate namespace, `sbx_`/`sbxq_` tokens, zero Firestore access).
3. **Learner role** ↔ **Teacher role & server-only `assessmentAnswerKeys`** (RBAC, stripped payloads while open).
4. **Uploaded/spoken untrusted content** ↔ **Gemini 4 prompts** (XML escaping, closed-set MCQ inputs, schema validation).

## Threat Register (STRIDE + OWASP Top 10 / API / LLM)

| ID | Threat / Category | Severity | Existing Mitigation | Residual Risk |
| :--- | :--- | :-: | :--- | :--- |
| **T-01** | Answer-key / misconception leakage to learners (API3 BOLA / Data Exposure) | High | Server-only `assessmentAnswerKeys`; stripped `isCorrect` / `mostCommonWrongOption` / `question2` while open (DEF-001 closed; live verified `hasAnswerLeak: false`). | Low |
| **T-02** | Unauthorized teacher access / passphrase brute force (API2 Broken Auth) | High | Firebase Admin ID token verification; passphrase contingency uses `SHA-256` `timingSafeEqual`, `10/15m/IP` limiter, 8h `vsp_` token. Dev auth disabled (`403`) in prod. | **Medium** — shared secret lacks per-user revocation until Identity Platform is enabled |
| **T-03** | Prompt injection via PDF / image / notes (LLM01) | High | Untrusted text escaped (`<`, `>`, `&`) & XML-delimited; closed-set MCQ learner inputs; `assertBoundedJson()` + Zod + Unicode checks. | Low–Medium (no automated adversarial benchmark suite) |
| **T-04** | Cost abuse via Live Translate / Hydrogen (API4 Unrestricted Resource) | High | `1` upstream WS per lang, `90s` silence watchdog, `60s` sandbox cap, `1` global concurrent session, frame/rate caps, per-IP & daily UTC caps, kill switches, `refundReservation()`. | **Medium** — in-memory daily caps reset on restart |
| **T-05** | Sandbox privilege escalation to live classrooms (API5 BFLA) | High | Separate `/sandbox` namespace, single-use hashed tickets, zero access to classroom routes/Firestore/keys. | Low |
| **T-06** | Malicious JSON depth DoS (`zod GHSA-mrhx-c7xc-m3w5`) | High | `256 KB` body cap + recursive `assertBoundedJson()` (depth ≤ 8, array ≤ 16, keys ≤ 32). | **Medium** — advisory mitigated, not patched (Zod v4 deferred) |
| **T-07** | XSS / clickjacking / MIME / rogue worklet (OWASP A03/A05) | Medium | `script-src 'self'`, `frame-ancestors 'none'`, static `/audio/pcm16-capture-processor.js`, HSTS, `nosniff`, React auto-escaping. | Low |
| **T-08** | Path traversal / SSRF in multimodal explorer (A01/A10) | Medium | Hardcoded `ALLOWED_SAMPLE_FILES` allowlist; invalid `sampleId` rejected `400`; zero URL fetching. | Low |
| **T-09** | Unauthorized upload RAM exhaustion (API4) | Medium | `requireActiveOwnerBeforeUpload` runs *before* `multer` buffers uploads; size/page caps enforced. | Low (`multer 1.x` upgrade deferred) |
| **T-10** | Quiz replay / cross-room join spoofing (API1) | Medium | Single-use/replay-guarded (`409`); `room:join` leaves previous rooms; closed rooms reject writes (`409`). | Low |
| **T-11** | Secret exposure in frontend / Git / logs | Critical | Secret Manager per-secret bindings; minimal `/api/healthz`; regex/PII scans (`0` hits in JS bundle & release ZIP). | Low |

See [docs/security/DEFECT_REGISTER.md](./docs/security/DEFECT_REGISTER.md) for DEF-001 through DEF-012 closure records.
