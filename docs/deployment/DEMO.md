# VidyaSetu AI V6.1 — 3-Minute Demo Script & Backup Recording Guide (`DEMO.md`)

**Live URL:** `https://vidyasetu-ai-1003300907295.asia-south1.run.app`
**Primary Concept:** Ohm's Law (`V = I × R`, `V = 12 V`, `R = 4 Ω`, `I = 3 A`)
**Golden Rule:** NEVER show API keys, `.env.local`, Secret Manager values, or your typed teacher passphrase on screen!

---

## Pre-Demo Setup (2 Minutes Before Recording)

1. Warm up Cloud Run by opening `https://vidyasetu-ai-1003300907295.asia-south1.run.app/` (avoids `--min-instances=0` cold start).
2. Open **3 browser windows/profiles side by side** (or 1 desktop + 2 mobile-width panes):
   - **Window 1 (Teacher):** `/teacher` — already signed in, classroom created, invite QR visible.
   - **Window 2 (Hindi Learner):** `/join/...` — Hindi (`हिन्दी`), audio enabled.
   - **Window 3 (English Learner):** `/join/...` — English (`English`), audio enabled (optional 4th tab: Tamil or Hindi Captions-Only).
3. Have ready: `fixtures/ohms-law.pdf` (and/or a real phone photo of handwritten Ohm's Law notes).

---

## 3-Minute Timed Demo Script

### `0:00 – 0:25` · The Problem & Differentiation
- Show the **5-mode homepage** (`Live Classroom` Available; 4 future modes clearly marked *Coming soon*) and note the **Recorded Gemini translation example** (`Tamil`, `Hindi`, `English` playable directly on the hero card — also useful as a quick backup if live audio drops!).
- Script: *"Millions of vocational and adult learners study in classrooms where they don't share the instructor's language. Live translation helps them hear words — but hearing isn't understanding. **VidyaSetu AI** closes the loop: **Teach → Translate → Assess → Correct → Verify**."*

### `0:25 – 1:05` · Live Tamil Speech → Hindi & English Translation
- Upload `ohms-law.pdf` (or real handwritten photo) and click **Explain (Hydrogen)** to draft trilingual grounded explanation; review & click **Publish to learners**.
- Click **Go live** in Teacher Studio and speak naturally in Tamil:
  *“வணக்கம் மாணவர்களே. இன்று நாம் ஓம் விதியைப் பற்றி கற்றுக்கொள்ளப் போகிறோம். Voltage is equal to current multiplied by resistance. மின்னழுத்தம் 12 வோல்ட் மற்றும் மின்தடை 4 ஓம் என்றால், மின்னோட்டம் 3 ஆம்பியர் ஆகும்.”*
- Point to the **Upstream Gemini Streams** KPI card showing **`2 max` (`hi`, `en`)** even with multiple learners connected, and show both Hindi and English live captions + audio!

### `1:05 – 1:35` · Baseline Assessment (Q1) & Deterministic Scoring
- Click **Draft Q1** → review → click **Publish Q1**.
- Submit answers from learner windows (e.g., intentionally show one wrong choice `48 A` and one right choice `3 A`).
- Highlight on Teacher Studio: canonical `A/B/C/D` options, real-time wrong-option tally, server-side deterministic scoring (answer keys **never** sent to learner browsers).

### `1:35 – 2:05` · Observed Misconception → Teacher-Approved Correction
- Click **Draft AI correction** grounded strictly in the observed wrong option + lesson source.
- Show the trilingual draft (`DRAFT` badge — hidden from learners!), then click **Approve & publish correction**.
- Switch briefly to the Hindi/English learner view showing the approved localized correction card appearing instantly.

### `2:05 – 2:35` · Fresh Follow-Up (Q2) & Matched Cohort Verification
- Click **Draft fresh Q2** (new numbers/wording testing the exact same conceptTag!) → **Publish Q2**.
- Learners submit Q2 → show the **Matched Cohort Verification** card (`U_initial ∩ U_followup` excluding unmatched learners). *(Note transparently on screen: "Simulated pilot / live demo data".)*

### `2:35 – 3:00` · Architecture, Security & Vision
- Briefly expand **Technical diagnostics** showing real latency (`~483 ms` WS setup, `~1.6 s` first translated audio/caption, `6.3 s` PDF explain on Cloud Run `asia-south1`).
- Closing line: *"One upstream `gemini-4-live-translate` stream per active language, `gemini-4-hydrogen` for source-grounded pedagogy, deny-by-default Firestore rules, and a clear path to institutional SaaS and **Live Language Bridge** for multilingual public communication. VidyaSetu AI — teach once, learn in any language."*

---

## Continuous Backup Recording Checklist
- Record one clean **uninterrupted 1080p MP4** (no jump cuts, screen + audio clearly audible) of the full live Cloud Run flow.
- Keep `qa-artifacts/translated-hi-24k.wav` and `qa-artifacts/translated-en-24k.wav` as verifiable backup audio samples.
- Scrub the recording before uploading to ensure zero secret values, API keys, or personal emails appear.
