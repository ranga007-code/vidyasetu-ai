# Security Policy (`SECURITY.md`)

VidyaSetu AI follows security-by-design practices informed by **OWASP ASVS**, **OWASP Top 10**, **OWASP API Security Top 10**, and **OWASP Top 10 for LLM Applications**. **This repository is not formally certified against ISO/IEC 27001, SOC 2, or OWASP ASVS.**

## Reporting a Vulnerability

Please **do not** open public issues containing exploit payloads, credentials, or learner data.
Report security findings privately to the repository maintainer via GitHub **Private Vulnerability Reporting** (Security tab → *Report a vulnerability*) once published, including affected route/file, reproduction steps, and impact assessment.

- **Target acknowledgment:** within 72 hours.
- **Target remediation/mitigation triage:** within 7 business days (critical credential leaks prioritized immediately).

## Implemented Security Controls (Verified on `vidyasetu-ai-00017-z2q`)

| Domain | Control Implemented | Status |
| :--- | :--- | :-: |
| **Secrets** | `GEMINI_API_KEY`, `SESSION_SIGNING_SECRET`, `TEACHER_ACCESS_PASSPHRASE` injected server-side via Google Secret Manager (`roles/secretmanager.secretAccessor` per secret). Zero secrets in Vite client bundle. | Implemented |
| **Auth** | Server-verified Firebase Admin ID tokens (`email_verified === true` for teachers) on REST & Socket.IO. Dev-local auth route blocked (`403`) in production. | Implemented *(see note)* |
| **Contingency Auth** | Secret-Manager passphrase contingency (`SHA-256` `timingSafeEqual`, `10/15m/IP`, 8h `vsp_` token) active while Identity Platform is uninitialized in host GCP project. | Active contingency |
| **RBAC / BOLA** | Zero trust in client-supplied `role`, `roomId`, `score`, `isCorrect`. Invite tokens stored as `SHA-256` hashes with expiry & revocation. | Implemented |
| **Sandbox Isolation** | Dedicated `/sandbox` Socket.IO namespace, single-use `sbx_` / `sbxq_` tokens, `60s` cap, `1` global session, `16 KB` PCM frame cap, `25 chunks / 128 KB/s` limit, kill switches. | Implemented |
| **HTTP Hardening** | Strict CSP (`script-src 'self'`, `frame-ancestors 'none'`, `base-uri 'self'`, `form-action 'self'`), HSTS, `Permissions-Policy: microphone=(self), camera=(), geolocation=()`, `nosniff`, `X-Powered-By` stripped. | Implemented |
| **Database Rules** | Firestore Native rules deployed live: `allow read, write: if false;` — backend-mediated Admin SDK access only. | Implemented |
| **Upload Safety** | Auth/active-room checked *before* `multer` buffers uploads; `pdf-lib` extracts only selected pages (max 2); size & page limits enforced. | Implemented |
| **CI Hygiene** | `.github/workflows/ci.yml` uses `permissions: contents: read`, zero deployment secrets, clean `npm ci`, typecheck, tests, build, and regex secret scan. | Implemented |

## Known Mitigated / Deferred Risks
- **`zod 3.25.76` (`GHSA-mrhx-c7xc-m3w5`, HIGH):** Mitigated via `256 KB` JSON body cap + recursive `assertBoundedJson()` (max depth `8`, array `16`, keys `32`). **Not patched** — breaking upgrade to Zod v4 deferred post-hackathon.
- **`vitest / tinypool` advisories:** `devDependencies` only — excluded from production Docker image (`npm ci --omit=dev`).
- **`multer 1.4.5-lts.2`:** Deprecated 1.x branch; protected by pre-upload auth middleware. Upgrade to 2.x deferred.
- **In-memory sandbox quotas:** Reset on container restart; operational abuse controls, not guaranteed cloud billing caps.

See [THREAT_MODEL.md](./THREAT_MODEL.md) and [docs/security/](./docs/security/) for detailed findings and defect closure history.

## Post-RC7 Hardening Addendum (GitHub `main`)
*(Applied to the public GitHub repository; live Cloud Run hackathon deployment remains frozen on RC7 `vidyasetu-ai-00017-z2q`.)*
- **SEC-01 (Closed in code):** Every privileged REST & Socket.IO operation enforces **both** stored classroom ownership **and** current verified `authRole === "teacher"`. Downgraded former educators immediately lose teacher state/owner access.
- **SEC-04 (Closed in code):** Revoked session token hashes persist to Firestore (`revokedTokens/{tokenHash}`) and re-hydrate on startup when `USE_FIRESTORE=true` (unit tested across simulated restart).
- **SEC-06 (Closed in code):** Both `TeacherStudio` and `LearnerView` sign-out flows call `POST /api/auth/logout` (and `signOutFirebase()` for teachers) before clearing `sessionStorage` and disconnecting Socket.IO.
- **SEC-07 (Closed in code):** Long-lived Socket.IO connections continuously re-verify session expiry/revocation on privileged teacher events (sync check on every `teacher:audio:chunk` for `vsp_`/`vsl_`; async check on `teacher:audio:state` and `teacher:pointer`).
- **SEC-15 (Documented):** Public `/api/healthz` intentionally returns only minimal non-secret UI-mode booleans needed by the login screen (no secrets, limits, or uptime details).
- **Deferred (Post-Hackathon):** `SEC-02` (`multer 1.x → 2.x`), `SEC-03` (`zod 3.x → 4.x`), `vitest 3.x → 5.x`, `SEC-05` (Redis/Firestore durable AI quotas), `SEC-08` (Identity Platform Google Sign-In replacing shared passphrase), `SEC-12` (Firestore transactions for all mutations), `SEC-13` (dedicated least-privilege SA), `SEC-14` (automated TTL & DSAR erasure).
