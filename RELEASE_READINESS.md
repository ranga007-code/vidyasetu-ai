# Release Readiness Summary (`RELEASE_READINESS.md`)

- **Version:** `6.2.0` (`RC7`)
- **Production Cloud Run Revision:** `vidyasetu-ai-00017-z2q` (`100%` traffic, `asia-south1`)
- **Rollback Revision Preserved:** `vidyasetu-ai-00016-fnv` (RC6)
- **Live URL:** https://vidyasetu-ai-1003300907295.asia-south1.run.app
- **Source baseline:** `main @ 24d8e1d`; this local publication hardening candidate contains targeted source changes and is **not identical to or deployed on** the live revision.
- **Status:** Local candidate — verification scope and remaining risks in [LOCAL_PUBLICATION_HARDENING.md](LOCAL_PUBLICATION_HARDENING.md). Full application regression and production verification remain pending.

## Verified Readiness Highlights
- **Baseline Tests & Build (before local changes):** Earlier Antigravity report: `npm run typecheck`, `npm test` (`36/36`), and `npm run build` passed. Not evidence for this modified archive.
- **Security:** `0` secret/PII/local-path leaks in live bundle & publication archive; strict CSP/HSTS/`Permissions-Policy`; deny-by-default Firestore rules; server-only answer keys; `422` silence refusal.
- **Accessibility & UX:** RC7 internal UI/UX scorecard **`92.0 / 100`** (`0px` overflow across `320–1920px`).
- **Enterprise Quality:** RC6/RC7 internal scorecard **`86.5 / 100`** (ISO/IEC 25010-inspired; not inflated).
- **Supply Chain:** CycloneDX 1.5 `SBOM.json` (`591` locked packages, zero GPL/AGPL).

## Open Conditions & Deferred Items
1. `zod 3.25.76` HIGH advisory (`GHSA-mrhx-c7xc-m3w5`) mitigated via `256 KB` body cap + `assertBoundedJson()`, deferred until Zod v4 migration.
2. `vitest/tinypool` dev-only advisories excluded from production container.
3. Firebase Google Sign-In code implemented but blocked on host Identity Platform config; Secret-Manager passphrase contingency active.
4. In-memory sandbox daily/rate counters reset on restart (operational abuse controls, not guaranteed cloud billing caps).
5. `server/config.ts` retains a non-secret default fallback string for `GOOGLE_CLOUD_PROJECT` when env var is unset (reported for awareness; unchanged in this limited-scope hardening candidate).
6. Firefox/Safari/Edge/iOS physical device QA, `axe-core` CLI, automated Firestore TTL erasure, and real human classroom pilot remain `NOT RUN` / future roadmap.

See [docs/quality/ENTERPRISE_QUALITY_SCORECARD.md](./docs/quality/ENTERPRISE_QUALITY_SCORECARD.md) and [docs/quality/RC7_UI_UX_SCORECARD.md](./docs/quality/RC7_UI_UX_SCORECARD.md) for full deduction breakdowns.
