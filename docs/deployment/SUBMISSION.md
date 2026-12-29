# VidyaSetu AI V6.1 — Submission Readiness & Human Validation Pack (`SUBMISSION.md`)

**Event:** Google Gemini 4 Sprints — Hyderabad Edition
**Submission Deadline:** December 29, 2026, 11:59 PM IST *(confirm exact portal rules in official organizer invitation before submitting)*
**Live Deployed URL:** `https://vidyasetu-ai-1003300907295.asia-south1.run.app`
**Live AI Judge Sandbox (No Login, 60s Max):** `https://vidyasetu-ai-1003300907295.asia-south1.run.app/live-demo`
**Public Interactive Judge Demo (No Login, Zero API Calls):** `https://vidyasetu-ai-1003300907295.asia-south1.run.app/demo`
**GCP Project / Region:** `<GCP_PROJECT_ID>` · `asia-south1` · Active Revision **`vidyasetu-ai-00016-fnv`** (`v6.2.0`, `100%` traffic; rollback `00015-g2c` RC5.2 / `00012-p6f` RC5.1)
**Git Checkpoint:** `main @ 4c7eac8` (RC6 deployed & frozen; no remote/license yet)

---

## 1. Safe Judge-Access Strategy (NO Secrets in Repo!)

- **Public access:** Homepage (`/`), `/learn` join form, and all 5 product mode cards open publicly with zero login required.
- **Educator access (`/teacher`):** Protected by allowlisted email + **`TEACHER_ACCESS_PASSPHRASE`** stored **strictly in Secret Manager** (never commit or paste into README/writeup!).
- **Recommended judge experience:**
  - Primary: Include your **3-minute demo video** showing the live educator + learner experience end-to-end.
  - Optional private evaluation: Share the educator passphrase **only** through the hackathon portal's private "testing instructions / judge credentials" field (if provided by organizers) — never in public GitHub or public project description.
  - Remind judges that **no live raw audio is persisted** and uploaded documents are purged on room close / 2-hour TTL.

## 2. Human Validation Checklist (For You to Run in Parallel)

### A. Physical Microphone Test (5 min)
1. Open `https://vidyasetu-ai-1003300907295.asia-south1.run.app/teacher` and sign in with your educator email + passphrase from Secret Manager.
2. Create a room, generate an invite link, and open `/join/...` on a **mobile phone** (select **Hindi** or **English**) + optionally a second tab.
3. Check the microphone consent box, click **Go live**, speak the Tamil Ohm's Law sentence at normal pace (use headphones if testing in one room to prevent acoustic feedback!).
4. Record: Did audio play cleanly on mobile? Were Tamil, Hindi, and English captions accurate? Did clicking **Mute & pause streams** stop upstream Gemini sessions (KPI drops to `0`)?

### B. Human Listening Verification (2 min)
Play both saved QA audio outputs and note voice naturalness, pronunciation of `12 / 4 / 3` & `Ohm's Law`, and pacing:
- `qa-artifacts/translated-hi-24k.wav`
- `qa-artifacts/translated-en-24k.wav`

### C. Real Handwritten Photo Test (3 min)
1. Snap one real phone photo of handwritten notes (paper or whiteboard) with a simple formula/example.
2. Upload it in Teacher Studio (`Upload PDF / Image`), click **Explain (Hydrogen)**, and inspect whether the trilingual explanation + `uncertaintyFlags` handle your real handwriting honestly.

### D. Optional 3–5 Adult Learner Pilot Feedback Form
Ask consenting adult participants (never record PII or claim long-term mastery from a 5-person pilot!):
1. *Which language did you select? (`தமிழ்` / `हिन्दी` / `English` / `Captions only`)*
2. *Audio clarity & naturalness (1–5)*
3. *Caption readability & speed (1–5)*
4. *Did the teacher-approved correction clarify the concept? (`Yes` / `Somewhat` / `No`)*
5. *One thing that felt confusing or slow (short text)*
6. *Would you use this in a real vocational/training class? (`Yes` / `Maybe` / `No`)*

## 3. Final Submission Checklist

- [x] Live Cloud Run HTTPS/WSS URL healthy & serving 100% traffic (`vidyasetu-ai-00016-fnv`, RC6 `v6.2.0` verified `2026-12-29`)
- [x] RC6 transcript-grounded sandbox quiz verified live (`422` silence refusal, `7,596 ms` real transcript-grounded quiz, honest `incompleteTranscript` flag, server-only answer keys, `409` duplicate rejection, forged `sbxq_` `401`)
- [x] RC5.1 repeating-caption fix verified live in browser (`3` Tamil + `3` Hindi sentences, `1,403 ms`, full `"3 amperes"` tail flush) & per-IP voice cap raised to `10 / 15m`
- [x] RC5.2 Multimodal Learning Explorer live on `/demo` (recorded, `0` live API calls) & `/live-demo` (real Gemini 4 Hydrogen across 4 predefined samples; `whiteboard-circuit` `10,736 ms`, concurrent `[200, 429]`, malformed `400`s)
- [x] Isolated `/live-demo` real Gemini 4 Live Translate sandbox verified live (`hi` `840 KB` / `1,471 ms`, `en` `840 KB` / `1,578 ms`, replay/concurrent/cross-route bypass blocked; in-memory daily counters documented as non-guaranteed billing cap)
- [x] Homepage recorded Gemini audio previews (`preview-ta/hi/en.m4a`) verified `206 audio/mp4` desktop + mobile (`390×844` / `360×800`)
- [x] Actual deny-by-default **`firestore.rules`** deployed and verified (`rulesets/0ca12f95-6ad1-41fe-8026-038cabc98327`)
- [x] Zero lingering active test classrooms in Firestore (`ACTIVE: 0`)
- [x] Zero secrets in repository, git text history, or live deployed JS bundle (`leakFound: false`; note `cloud-run-env.yaml` lists the workshop allowlist email `<AUTHORIZED_TEACHER_EMAIL>` — review before making repo public)
- [x] Complete docs: `README.md`, `ARCHITECTURE.md`, `SECURITY.md`, `TEST_RESULTS.md`, `QA_REPORT.md`, `DEMO.md`, `PITCH.md`, `SUBMISSION.md`, `STATUS.md`, `DECISIONS.md`
- [x] Transparent labeling of synthetic fixtures, simulated cohort (`25% → 100%`), and local 25-learner Socket.IO capacity test
- [ ] Human listening check of `translated-hi-24k.wav` & `translated-en-24k.wav`
- [ ] 1 real handwritten photo test & physical mic live test
- [ ] Record uninterrupted 3-minute demo video
- [ ] Confirm official Hyderabad submission portal fields (repo URL, video URL, description) & approve GitHub push + submission
