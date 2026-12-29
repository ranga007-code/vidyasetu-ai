# VidyaSetu AI V6.1 — Manual QA & Physical Device Checklist (`MANUAL_QA_CHECKLIST.md`)

> **Important:** None of these items are marked passed until **you** physically execute them and record real evidence.

**Live URL:** `https://vidyasetu-ai-1003300907295.asia-south1.run.app`
**Tester / Date:** _____________________ · **Device / OS / Browser:** _____________________

| # | Step | Exact Action | Expected Result | Result | Notes |
| :- | :--- | :--- | :--- | :-: | :--- |
| 1 | **Homepage audio (mobile phone)** | Open `/` on real Android/iPhone. Tap Play on Tamil, then Hindi, then English. | Audio is audible, intelligible, switches cleanly (only 1 plays at once), zero overflow. | `[ ] PASS  [ ] FAIL` | |
| 2 | **Teacher login** | Open `/teacher`, enter allowlisted email + Secret Manager passphrase *(keep off screen!)*. | Signs in cleanly; invalid passphrase shows `401` error without revealing secrets. | `[ ] PASS  [ ] FAIL` | |
| 3 | **Create room & QR** | Create room `"Ohm's Law Live"`, click **Generate invite**, scan QR on phone. | `/join/...` opens with room ID & token **prefilled** (collapsed manual fields). | `[ ] PASS  [ ] FAIL` | |
| 4 | **Learner onboarding** | Choose `हिन्दी` (or `English`), check adult consent box, tap enter. | Enters mobile classroom cleanly; audio unlock prompt visible. | `[ ] PASS  [ ] FAIL` | |
| 5 | **Physical Tamil mic** | Teacher checks mic consent, taps **Go live**, speaks Ohm's Law Tamil sentence *(use headphones on phone!)*. | Phone hears translated Hindi/English speech + live captions; Tamil device hears original speech. | `[ ] PASS  [ ] FAIL` | |
| 6 | **Human listening quality** | Listen to `qa-artifacts/translated-hi-24k.wav` & `translated-en-24k.wav` + live stream. | Accurate `Ohm's Law`, `12 V`, `4 Ω`, `3 A`; natural pacing and clarity. | `[ ] PASS  [ ] FAIL` | |
| 7 | **Language switching** | Switch learner `हिन्दी → English → தமிழ்` mid-session. | Audio & captions switch smoothly; no duplicate speech. | `[ ] PASS  [ ] FAIL` | |
| 8 | **Captions-only mode** | Toggle **Captions only** on learner phone. | Downstream audio stops; captions continue; UI makes no false claim about upstream cost. | `[ ] PASS  [ ] FAIL` | |
| 9 | **Mute / Unmute audio** | Toggle Mute → Unmute *(note: test after deploying `fix/rc1-release-blockers` for DEF-002!)*. | Live audio resumes cleanly without needing a page refresh. | `[ ] PASS  [ ] FAIL` | |
| 10 | **Real handwritten photo** | Photograph real handwritten Ohm's Law notes on phone, upload in Teacher Studio, click **Explain**. | Accurate extraction + trilingual explanation; illegible sections flagged honestly in `uncertaintyFlags`. | `[ ] PASS  [ ] FAIL` | |
| 11 | **Publish gate & Q1** | Verify `DRAFT` is hidden on phone; publish explanation + Q1; submit mix of wrong & right answers. | Answer keys & wrong-option hints stay hidden from learners; teacher sees deterministic tally. | `[ ] PASS  [ ] FAIL` | |
| 12 | **Approved correction & Q2** | Draft correction → review → publish; draft & publish fresh Q2; submit Q2. | Correction appears on phone; fresh Q2 uses new numbers; matched cohort updates accurately. | `[ ] PASS  [ ] FAIL` | |
| 13 | **Room closure & cleanup** | Tap **Mute & pause**, then **End room** *(confirm dialog on RC1 branch)*. | Active upstream Gemini streams drop to `0`; Firestore active rooms returns to `0`. | `[ ] PASS  [ ] FAIL` | |

### Optional 3–5 Consenting Adult Pilot Notes
- Participant count / languages: `_____` (TA: `___`, HI: `___`, EN: `___`, Captions-only: `___`)
- Audio clarity avg (1–5): `___` · Caption speed avg (1–5): `___` · Correction helpful? `___`
- Key quote / friction point *(no PII!)*: _______________________________________________
