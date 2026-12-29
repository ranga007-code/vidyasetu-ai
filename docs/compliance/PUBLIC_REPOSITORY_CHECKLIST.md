# VidyaSetu AI V6.1 RC1 — Public Repository Checklist (`PUBLIC_REPOSITORY_CHECKLIST.md`)

**Date:** 2026-12-29 · **Deployed Candidate:** `vidyasetu-ai-00006-kn2` (`main @ 593b073`) · **Local Hardening Branch:** `fix/rc2-hardening` (`efc03b9`)
**Original Local Repo:** Preserved intact with full history (do **not** rewrite destructively).

## 1. Before Pushing Publicly — Required Sanitization Steps
- [ ] **Pick a repository license** (e.g., `MIT` or `Apache-2.0`), check competition rules, add `LICENSE` and `package.json` `license` / `repository` / `author`.
- [ ] **Use a clean publication snapshot** (verified in `scratch/clean-room-vidyasetu/` — passed `npm ci`, `typecheck`, `10/10` tests, `build` with `0` leaks):
  - Replace workshop email in `cloud-run-env.yaml:7` (`educator@example.org`) & redact `SUBMISSION.md:52`.
  - Convert all `file:///Users/...` links in Markdown docs (`AGENTS`, `PLAN`, `README`, `RELEASE_READINESS`, `RESEARCH`, `RESUME_TOMORROW`, `STATUS`) to repo-relative `./` paths.
  - Exclude `qa-artifacts/*.wav` (~2 MB) and `fixtures/tamil-lesson-16k.pcm` (~488 KB) unless needed.
  - Exclude `.env*` (except `.env.example`), local logs, and scratch files.
  - Optionally configure a GitHub noreply commit email for the publication commit.
- [ ] **Verify difference vs. deployed `00006-kn2`:** Clean snapshot keeps **100% identical runtime code** (`src/`, `server/`, `shared/`, `public/audio/`, `Dockerfile`, `package.json`, `package-lock.json`, `firestore.rules`). Only docs, `cloud-run-env.yaml` email placeholder, and binary QA dumps differ.

## 2. Exact Publication Instructions (Run Only When You Approve)
```bash
# Option A (Recommended): Push sanitized clean-room snapshot as a fresh public repo
cd /path/to/sanitized-vidyasetu-public
git init -b main
git add .
git commit -m "feat: VidyaSetu AI V6.1 — multilingual closed-loop Live Classroom"
git remote add origin https://github.com/<YOUR_USER>/<YOUR_PUBLIC_REPO>.git
git push -u origin main
```
- **Never** publish `TEACHER_ACCESS_PASSPHRASE`, `GEMINI_API_KEY`, or `SESSION_SIGNING_SECRET` in GitHub, README, Issues, or public submission text.
- Share `TEACHER_ACCESS_PASSPHRASE` **only** via the hackathon portal's private judge-credentials field (if available).
- Keep your continuous 3-minute demo video as the primary judge walkthrough ([DEMO.md](file://./DEMO.md)).
