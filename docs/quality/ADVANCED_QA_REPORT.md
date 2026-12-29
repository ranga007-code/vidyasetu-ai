# VidyaSetu AI V6.1 RC1 — Advanced QA & Clean-Room Build Report (`ADVANCED_QA_REPORT.md`)

**Date:** 2026-12-29 · **Code Checkpoint:** `5b0be9f` · **Live Revision:** `vidyasetu-ai-00006-kn2`

## 1. Advanced Test Execution Summary
| Method | Suite / Scope | Result |
| :--- | :--- | :--- |
| **Deterministic Unit & Regression** | `tests/core.test.ts` (`vitest 3.2.7`) | **`10/10 PASS`** on `main`/`00006-kn2` (`110 ms`); **`11/11 PASS`** on `fix/rc2-hardening` (`153 ms`, adds late-AI closed-room `409`, in-flight WS epoch cancel, recursive `assertBoundedJson`). |
| **Property-Based & Permutation** | `scratch/rc1-property-tests.ts` (Mulberry32 seed `20261229`) | **`200/200 PASS`** — accuracy ∈ `[0,100]`, matched ≤ `min(Q1,Q2)`, duplicate exclusion, empty cohort `null`, delta arithmetic exactness, option-order permutation invariance (`[A,B,C,D]` ≡ `[D,C,B,A]`). |
| **Boundary-Value Analysis** | Max learner capacity (`25`) | **`PASS`** — 25 learners admitted, 26th rejected cleanly. |
| **Fault-Injection Checks** | Late `saveExplanation` on closed room; WS `ENOTFOUND` | **`OBSERVED` (P2 gap):** late `saveExplanation` writes `DRAFT` into closed room (hidden from learners, never published). `ENOTFOUND` caught without uncaught crash. |
| **Live Production E2E** | `vidyasetu-ai-00006-kn2` (`asia-south1`) | **`PASS`** — `499 ms` WS, `2,082/2,079 ms` HI/EN, `0 B` captions-only, `5,744 ms` PDF, `def001Isolated: true`, `def009ClosedWritesRejected: true`, `2/2` matched cohort *(simulated)*, `CSP`/`HSTS`/`PP`/`DENY`, `0` browser errors. |
| **Coverage Tool (`c8`)** | Line/branch coverage | **`NOT INSTALLED`** — no fake coverage figure reported. |

## 2. Clean-Room Publication Snapshot Build Verification
Built strictly from a **sanitized copy** outside the original repo (`scratch/clean-room-vidyasetu/` — zero `.env.local`, zero `qa-artifacts/`, zero `fixtures/`, zero `/Users/...` machine paths, zero workshop email):
- **Path/email leak check:** **`0 leaks`**
- **`npm ci --prefer-offline`:** **`PASS`** (`490` packages in `3s`)
- **`npm run typecheck`:** **`PASS`** (`0` TS errors)
- **`npm test`:** **`PASS`** (`10/10` in `110 ms`)
- **`npm run build`:** **`PASS`** (`vite` `927 ms`, `tsc -p tsconfig.server.json` `0` errors)
- **Bundle:** `index-*.js` **`553.84 kB`** (`152.84 kB` gzip) · `index-*.css` **`30.97 kB`** (`6.52 kB` gzip)

## 3. Lightweight CI Workflow Prepared
Added [ci.yml](file://./.github/workflows/ci.yml) (`permissions: contents: read`, zero secrets, zero deploy jobs): `npm ci`, `npm run typecheck`, `npm test`, `npm run build`, and basic tracked-file secret scan on `main` push/PR. **Not activated remotely yet** (no GitHub remote configured).

## 4. Compatibility Evidence Boundaries
- **Verified Desktop Chromium:** `1440px`, `1280px` (`0` errors).
- **Verified Emulated Mobile Chromium:** `768px`, `390px`, `360px` (`0px` overflow, `0` errors).
- **Firefox / WebKit engines:** **`NOT RUN`** (not installed locally).
- **Physical Android / iPhone devices:** **`HUMAN-PENDING`** (see [MANUAL_QA_CHECKLIST.md](file://./MANUAL_QA_CHECKLIST.md)).
