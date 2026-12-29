# VidyaSetu AI V6.1 — Judge Evaluation Guide (`JUDGE_GUIDE.md`)

**Live Application:** `https://vidyasetu-ai-1003300907295.asia-south1.run.app` (`vidyasetu-ai-00016-fnv`, RC6 `v6.2.0`; rollback `00015-g2c` RC5.2 / `00012-p6f` RC5.1 / `00010-qzq` RC5)
**Live AI Judge Sandbox (No Login):** `https://vidyasetu-ai-1003300907295.asia-south1.run.app/live-demo` *(**Live Voice Translation** via Gemini 4 Live Translate + **Multimodal Learning** via Gemini 4 Hydrogen across 4 predefined synthetic samples; `10 / 15m` per-IP voice cap, single-flight multimodal lock)*
**Interactive Demo (No Login, Zero API Calls):** `https://vidyasetu-ai-1003300907295.asia-south1.run.app/demo` *(prerecorded Gemini audio + recorded Hydrogen outputs for all 4 samples; `0` live API calls, `0` Firestore writes)*

---

## 1. Try Real Gemini Live Translation & Multimodal Analysis — Zero Credentials (`/live-demo`)

Open `/live-demo` (or click **`Try Live AI Sandbox`** on the homepage) and switch between two contextual tabs:
- **Live Voice Translation (`Gemini 4 Live Translate`):** Single-use `sbx_` ticket (`60s` join window, SHA-256 hashed, replay rejected) on isolated `/sandbox` namespace. Two synchronized lanes (`தமிழ்` source + `हिन्दी`/`English` translated) powered by `shared/captions.ts` with `4.5s` trailing silence flush so the final `"3 amperes"` clause is never truncated. Limits: `60s` max, `1` global concurrent session, **`10 / 15m` per-IP**, `20 / 15m` global, `40 / day` UTC, `16 KB` PCM16 frame & `25 chunks / 128 KB/s` caps, kill switch `SANDBOX_ENABLED=false → 503`.
- **Multimodal Learning (`Gemini 4 Hydrogen`):** Choose one of four predefined synthetic fixtures — **Typed Lesson Notes**, **Sample PDF Textbook (`ohms-law.pdf`)**, **Handwritten Physics Notes**, or **Whiteboard Circuit Diagram** — and click **`Analyze with Gemini`**. Displays genuine measured latency, extracted concepts, formulas, numeric checks, source evidence, uncertainty notes, trilingual explanations (`ta`/`hi`/`en`), and an interactive MCQ with corrective explanation. **No arbitrary text, uploads, custom prompts, or URLs accepted.** Limits: single-flight lock (`[200, 429]`), `5s` rapid-duplicate guard, `35s` timeout, `6 / 15m` per-IP, `20 / 15m` global, `30 / day` UTC, kill switch `MULTIMODAL_SANDBOX_ENABLED=false → 503`.
- *Honest limit:* In-memory rate/daily counters reset on instance restart/redeploy and are operational abuse controls, **not** guaranteed cloud spending caps. When unavailable, fall back directly to `/demo`.

## 2. Independent Recorded Evaluation — Zero Credentials (`/demo`)

Click **`Try interactive demo`** on the homepage (or open `/demo` directly):
- Uses **prerecorded Gemini Live Translate audio** (`Tamil` original, `Hindi` translated, `English` translated) and a **synthetic Ohm's Law fixture**.
- Requires **no** educator email, passphrase, registration, or API key.
- Makes **zero** billable Gemini calls and **zero** production Firestore writes.
- Lets you switch between **Learner view** and **Teacher preview**, answer **Q1**, review the teacher-approved corrective explanation, answer a **fresh Q2**, and see a deterministic before/after `ComprehensionChart` computed **strictly from your own responses**.

*(All prerecorded audio, simulated metrics, and sample items are explicitly labeled in the UI.)*

## 2. Full Live Workflow Evidence (3-Min Video)

Watch the uninterrupted demo video prepared from [DEMO.md](file://./DEMO.md) showing real microphone Tamil speech → live Hindi/English audio & captions → PDF upload → `Q1` → misconception → teacher-approved correction → fresh `Q2` → matched-cohort verification → real-time Classroom Participation Dashboard.

## 3. Authorized Live Judge Access (Proposed Policy — No Public Credentials)

> **Security Policy:** VidyaSetu AI **never** publishes workshop emails, educator passphrases, API keys, or cloud credentials in GitHub or public writeups, and **never** enables anonymous unrestricted live AI access.

If organizers provide a **private judge-credentials field** inside the submission portal:
1. Provision a **dedicated, restricted judge-only educator account** (separate allowlisted email + rotating judge-specific passphrase in Secret Manager — *not* the owner's workshop email).
2. Keep strict server-side pilot caps active (`maxActiveRooms: 1`, `maxLearnersPerRoom: 25`, `maxLiveDurationMinutes: 20`, `maxHydrogenCallsPerRoom: 25`, rate limits on auth & AI endpoints).
3. Share those credentials **exclusively** through the organizer's private judge-testing channel.
4. Rotate/revoke the judge passphrase immediately after judging closes.

If no verified private credential channel exists, rely on `/demo` + the 3-minute live demo video for safe, independent evaluation.

## 4. What to Inspect During Judging
- **Homepage (`/`):** 5-mode product portfolio (`Live Classroom` active; 4 future modes clearly `Coming soon`) + playable recorded Gemini translation preview.
- **Interactive Demo (`/demo`):** Closed-loop `Teach → Translate → Assess → Correct → Verify` workflow in 3 languages.
- **Architecture & Security:** [ARCHITECTURE.md](file://./ARCHITECTURE.md) · [SECURITY_REVIEW.md](file://./SECURITY_REVIEW.md) · [TEST_RESULTS.md](file://./TEST_RESULTS.md) · [ENTERPRISE_QUALITY_SCORECARD.md](file://./ENTERPRISE_QUALITY_SCORECARD.md)
