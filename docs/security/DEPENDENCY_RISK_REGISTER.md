# VidyaSetu AI V6.1 RC1 — Dependency & Supply Chain Risk Register (`DEPENDENCY_RISK_REGISTER.md`)

**Date:** 2026-12-29 · **Package Manager:** `npm 11.19.1` · **Runtime:** `Node.js v26.10.0` (container: `node:22-slim`)
**Lockfile Integrity:** `592` entries; **`0` non-`registry.npmjs.org` origins**; **0 lifecycle scripts in root `package.json`**.

## 1. Production Dependency Audit (`npm audit --omit=dev`)
| Package | Installed | Severity | Advisory | Status & Exact Mitigation |
| :--- | :--- | :-: | :--- | :--- |
| **`zod`** *(direct)* | `3.25.76` | **HIGH** (`CVSS 7.5`, `CWE-770`) | `GHSA-mrhx-c7xc-m3w5` — memory exhaustion on oversized constrained collections | **MITIGATED / DEFERRED (NOT PATCHED).** Patch requires breaking `zod >=4.6.6`. Mitigated across REST (`express.json({ limit: "256kb" })`), Socket.IO (`maxHttpBufferSize: 128 KiB`), and Hydrogen AI outputs (`100 KB` cap + recursive `assertBoundedJson` max depth `8` / array `16` / keys `32` on `fix/rc2-hardening`). Schedule Zod 4 migration post-hackathon. |
| **`multer`** *(direct)* | `1.4.5-lts.2` | **Deprecated 1.x** | npm deprecation notice: vulnerabilities fixed in `multer 2.x` | **MITIGATED / DEFERRED.** `requireActiveOwnerBeforeUpload` middleware added on `fix/rc2-hardening` before `upload.single("file")`; `10 MB` cap, `files: 1`, MIME + magic-byte checks, `pdf-lib` parser. Upgrade to `2.x` post-hackathon. |

## 2. Development-Only Dependency Audit (`devDependencies` — NOT in Production Image)
`Dockerfile` runs `npm ci --omit=dev`, so these are **excluded** from the deployed Cloud Run container:
| Package | Severity | Range | Fix |
| :--- | :-: | :--- | :--- |
| `vitest` *(direct dev)* | **CRITICAL** | `0.0.95 - 4.1.10` | `vitest@5.1.2` *(breaking major — defer post-hackathon)* |
| `tinypool` *(transitive via `vitest`)* | **CRITICAL** | `<=2.1.1` | Resolved by `vitest@5.1.2` |
| `@vitest/mocker` *(transitive via `vitest`)* | **MODERATE** | `<=4.1.11` | Resolved by `vitest@5.1.2` |

## 3. Production SBOM Summary (`CycloneDX 1.5`)
Generated cleanly via `npm sbom --sbom-format cyclonedx --omit=dev` (stored in audit scratch outside repo):
- **Total production components:** **`308`**
- **License breakdown (100% permissive — 0 GPL/AGPL):**
  `MIT` (`183`) · `Apache-2.0` (`96`) · `ISC` (`13`) · `BSD-3-Clause` (`12`) · `BSD-2-Clause` (`1`) · `BlueOak-1.0.0` (`1`) · `(MIT AND Zlib)` (`1`) · `0BSD` (`1`).
- **Standard transitive packages declaring install scripts (`5`):** `@firebase/util@1.15.4`, `esbuild@0.28.2`, `esbuild@0.25.12`, `fsevents@2.3.3`, `protobufjs@7.6.6`.
- **Root repo license:** **No `LICENSE` file or `license` field in `package.json` yet** — choose and add explicitly before open-source publication (not applied autonomously).
