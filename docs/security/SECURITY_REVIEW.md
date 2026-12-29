# VidyaSetu AI V6.1 — Independent Security Review (`SECURITY_REVIEW.md`)

**Date:** 2026-12-29 · **Reference Checklist:** OWASP-style application security principles *(not a certification or penetration test)*
**Live Deployment Audited:** `https://vidyasetu-ai-1003300907295.asia-south1.run.app` (`vidyasetu-ai-00005-8qw`)
**Fix Branch:** `fix/rc1-release-blockers` *(local; awaiting approval before merge/deploy)*

## 1. Live Production Control Checks (Executed 2026-12-29)
- `POST /api/auth/dev-teacher` → **`403`** (dev auth strictly disabled in production)
- Unauthenticated `POST /api/classrooms` → **`401`**
- Forged `alg: none` JWT `POST /api/classrooms` → **`401`**
- Unauthenticated `GET /api/classrooms/cls_doesnotexist/state` → **`401`**
- Untrusted `Origin: https://evil.example.com` → `access-control-allow-origin: null` (no wildcard CORS)
- Path traversal `GET /audio/%2e%2e/%2e%2e/package.json` → SPA fallback `index.html` (file NOT leaked)
- Live JS bundle scan (`1` chunk) → **`leakFound: false`**
- Deep repo + Git text history scan (all tracked text files) → **0 real secrets** (only `.env.example` placeholder and `scripts/deploy-cloud-run.sh` Secret Manager `--set-secrets` reference)
- `firestore.rules` (local + live release `rulesets/0ca12f95-6ad1-41fe-8026-038cabc98327`) → **`allow read, write: if false;`**
- Response headers on `00005-8qw`: `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `X-Powered-By` stripped. *(CSP, HSTS, and `Permissions-Policy` added on `fix/rc1-release-blockers`.)*
- `npm audit --omit=dev`: **1 HIGH** (`zod <4.6.6`, `GHSA-mrhx-c7xc-m3w5` — breaking major fix `zod@4.6.7` deferred; mitigated by `2 mb` JSON body limit & bounded schemas).

## 2. Trust Boundaries & Identity Assessment
- **Zero browser Gemini access:** `GEMINI_API_KEY` stays strictly inside Secret Manager + Node.js server.
- **Passphrase contingency (honest framing):** Active production teacher sign-in uses Secret-Manager-backed `TEACHER_ACCESS_PASSPHRASE` (`crypto.timingSafeEqual` over SHA-256 digests on fix branch, `10 req / 15 min / IP` limiter, `8h` signed `vsp_` token). This is a **hackathon contingency — NOT enterprise-grade identity federation** (shared secret, no per-user revocation until rotation/expiry). Firebase Google Sign-In remains implemented but blocked by uninitialized Identity Platform (`404 CONFIGURATION_NOT_FOUND`).
- **Cloud Run service identity:** Uses default Compute Engine SA (`<PROJECT_NUMBER>-compute@developer.gserviceaccount.com`) with **per-secret** `roles/secretmanager.secretAccessor` bindings on the 3 secrets only. **Future improvement:** create a dedicated least-privilege runtime service account (no IAM changes executed in this audit).

## 3. Critical Defects Remediated on `fix/rc1-release-blockers`
1. **DEF-001 (P0):** Stripped `isCorrect`, `mostCommonWrongOption`, and server-only `potentialMisconceptions` fallback from learner `/state` and `/verification`.
2. **DEF-004 (P1):** Escaped `<` / `>` / `&` in all untrusted prompt fields (`</UNTRUSTED_LESSON_SOURCE>` breakout neutralized).
3. **DEF-005 (P1):** Added `app.set("trust proxy", 1)`, bounded rate-limit map eviction, SHA-256 fixed-length `timingSafeEqualStr`, honest token `provider` labels, `email_verified === true` on Firebase teachers, removed placeholder `teacher@vidyasetu.local` from `cloud-run-env.yaml`, and rate-limited `/join` & `/preview`.
4. **DEF-006 (P1):** Extracted only `selectedPages` (max 2) via `pdf-lib` before sending PDFs to Gemini.
5. **DEF-003 (P1) / Socket.IO:** Left previous classroom rooms on `room:join`; stopped live streams on abrupt teacher disconnect; cleared `maxDurationTimers` on room close.
6. **DEF-009 (P2):** Atomic `reserveHydrogenBudget()` before `await`; blocked writes/AI on closed classrooms (`409`).
7. **DEF-010 (P2):** Added `CSP`, `HSTS`, `Permissions-Policy`, and `qa-artifacts` in `.dockerignore`.

## 4. Phase 4 Targeted Reassessment (`fix/rc2-hardening` — Local Only, Not Deployed)
1. **Zod `GHSA-mrhx-c7xc-m3w5` (`3.25.76`):** Added recursive `assertBoundedJson()` (max depth `8`, max array `16`, max keys `32`) before Zod on AI outputs alongside `express.json({ limit: "256kb" })` & `100 KB` output cap. Still **MITIGATED / DEFERRED (not patched)** until Zod 4 migration.
2. **Dev-tool advisories (`vitest`/`tinypool`):** `devDependencies` only — excluded from Cloud Run (`npm ci --omit=dev`); applies only to local dev & CI execution on trusted inputs.
3. **Deprecated `multer 1.4.5-lts.2`:** Added `requireActiveOwnerBeforeUpload` middleware *before* `upload.single("file")` so unauthorized/closed requests never buffer 10 MB in RAM; migration to `multer 2.x` deferred post-hackathon.
4. **Late Gemini responses after close:** Guarded `saveExplanation`, `saveAssessment`, `saveCorrection`, and `transition*` with `status === "active"` (`409`); tested in `vitest 11/11`.
5. **`LiveTranslateManager` async cancel:** Added `roomEpochs` check post-`await` in `openStreamInternal` + `onSilenceClose` resetting `teacherAudioState: "stopped"` + `syncUpstreamForRoom` loop re-check; tested in `vitest 11/11`.
