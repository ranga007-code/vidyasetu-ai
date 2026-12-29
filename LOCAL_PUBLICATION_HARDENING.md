# Local publication hardening candidate — 2026-12-29

**Status: CONDITIONAL GO for review, pending full application regression.** This archive is based on the previously deployed RC7 source snapshot, with local code changes only. It is not byte-identical to production and has not been deployed. No production data, credentials, infrastructure or GitHub settings were touched.

## Targeted findings

| Finding | Local implementation | Verification |
|---|---|---|
| CI scan can expose matched secrets | `scripts/check-secrets.sh` uses quiet tracked-text matching, suppresses stdout/stderr, distinguishes scan errors, checks `.env.example` too; CI runs scan before dependencies and does not persist checkout credentials | PASS: clean tracked tree, synthetic match fails without revealing it, non-Git directory fails closed |
| Activity-triggered transcript expiry | `SandboxQuizController.startCleanup()` schedules a single unref'ed 5-second sweep. Expired records are invalidated and retained fields cleared; caption writes and late generation results are rejected after expiry. Shutdown disposes timer and records. | PASS: isolated controller harness using actual class methods with stubbed clock/SDK dependencies; new Vitest regressions added but not executed |
| Invite tokens in URL query | New links put tokens in fragments, legacy links still parse; browser strips query/fragment token from the current history entry after capture and clears in-memory token on successful join; join response uses no-referrer and no-store. API and image snapshot responses use no-store. | PASS: six dependency-free assertions on real link helper. React browser journey not run |

The invite expiry/use policy already enforced in the baseline is unchanged to preserve shared classroom functionality. New fragments do not reach HTTP servers in normal navigation. Old query links may already have been recorded before browser cleanup; cloud request-log redaction requires deployment configuration and has not been changed. Scheduled cleanup removes application references, not a physical memory wipe, and does not delete data processed by the external model provider. A request already sent upstream may continue until it finishes or times out.

## Validation and remaining risks

- Original public demo assets, package.json, dependency lockfile, and application feature scope are unchanged.
- Native Node 24 link-helper assertions, isolated controller harness, and shell scanner checks passed. Archive integrity and secret-pattern re-scan are performed separately before delivery.
- Full `npm ci` could not complete in this environment: the offline cache does not contain the required dependency tarballs. Consequently `typecheck`, complete Vitest suite, Vite/server build, browser E2E and production regression are NOT RUN for this candidate. Original baseline test results do not apply to changed code.
- The known Zod production advisory, Vitest/Tinypool development advisories, Firebase setup limitation, Firestore automated retention/erasure, other prior privacy/security observations, and third-party tool gaps remain open. No claim of zero vulnerabilities, formal compliance, or complete security is made.
- For a public repository, review the final CI settings and disable GitHub Actions or require outside collaborator approvals until dependencies are addressed.

## Before publication or deployment

On an authorized machine with npm registry access: run `npm ci`, `npm run typecheck`, `npm test`, `npm run build`, and browser QR join tests (new and legacy URL, consent, failed then successful retry, refresh after joining and leave). Verify the timer on expiry and shutdown. Review the diff against RC7. Deployment of these changes is a separate decision; leave the current production application as-is unless explicitly approved.
