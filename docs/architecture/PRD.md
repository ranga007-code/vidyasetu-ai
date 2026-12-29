# VidyaSetu AI V5.0 — Product Requirements Document (Frozen MVP)

> **"Teach once. Learn in any language."**

**Event:** Google Gemini 4 Sprints Hyderabad
**Submission Deadline:** December 29, 2026, 11:59 PM IST *(subject to official organizer instructions)*
**Workflow:** RPI (`Research → Plan → Implement → Test → Deploy`)
**Phase Status:** Frozen MVP Scope (Consolidated in Phase R — do not expand)

---

## 1. Product Vision & Target Audience

VidyaSetu AI is a multilingual learning intelligence platform built for:
- Adult learners
- Vocational institutes
- NGOs and community training programs
- Professional education organizations

It eliminates the language barrier in live instruction without forcing educators to repeat classes, while closing the comprehension loop with source-grounded materials, deterministic scoring, observed-error remediation, and matched pre/post verification.

---

## 2. Product Modes

| # | Mode | Hackathon MVP Status |
| :--- | :--- | :--- |
| 1 | **Live Classroom** | **Fully functional** |
| 2 | **Private Tutoring** | Coming soon *(UI placeholder card only — no functional backend)* |
| 3 | **Professional Mentoring** | Coming soon *(UI placeholder card only — no functional backend)* |
| 4 | **Learning Studio** | Coming soon *(UI placeholder card only — no functional backend)* |

---

## 3. Core Differentiated Workflow

```
Teach → Translate → Assess → Correct → Verify
```

1. **Teach:** Teacher creates a live classroom, uploads lesson materials (PDF, handwritten images, or typed notes), reviews/approves Gemini's source-grounded localized explanations, and speaks naturally in **Tamil**.
2. **Translate:** Learners hear **Tamil original audio**, **Hindi translated audio**, or **English translated audio** based on their selected preference, with **live captions** and a **captions-only** viewing option.
3. **Assess:** Gemini generates an initial concept check with canonical question/option IDs; learners submit answers; the server scores deterministically.
4. **Correct:** AI analyzes *observed* common incorrect responses grounded in the approved lesson material and drafts a localized corrective explanation; the **teacher must review and approve** before learners see it.
5. **Verify:** Gemini generates a **fresh** follow-up question testing the **same concept**, excluding the prior question stem/ID; the system displays **actual matched learner results** (`U_initial ∩ U_followup`).

---

## 4. Frozen MVP Functional Requirements

### 4.1 Classroom Creation, Auth & Secure Invitations
- Teacher authenticates (Google Sign-In, allowlisted) and creates a live classroom with runtime limits.
- Teacher generates secure, expiring, revocable invite link/token for authorized adult learners.
- Learners authenticate (Firebase Auth) and redeem a valid invite token to join; server enforces room membership and role on every REST and Socket.IO operation.
- Mandatory privacy/consent notice for microphone capture, live transcription, and session retention rules before joining/publishing audio.

### 4.2 Real-Time Multilingual Audio & Captions
- Teacher speaks **Tamil (`ta`)**.
- Learners choose preference:
  - **Tamil (`ta`)** — original teacher audio passthrough + live Tamil captions.
  - **Hindi (`hi`)** — translated live audio + live Hindi captions.
  - **English (`en`)** — translated live audio + live English captions.
  - **Captions-only mode** — suppresses audio playback/subscription while delivering live captions in the chosen language.
- **Hard Architecture Rule:** Exactly **one upstream Gemini Live Translate session per active target language (`hi`, `en`)** per classroom — **never** one upstream Gemini session per learner. Backend fans out translated audio and captions via Socket.IO language rooms.
- Streams open lazily when `>= 1` learner selects a language and close when idle/muted or when silence threshold is approached.
- Resilient reconnect handling for both teacher and learners (re-auth + state pointer resync).

### 4.3 Source-Grounded Material Ingestion & Synchronized Lesson Canvas
- Teacher uploads **PDF** documents, **handwritten images** (`PNG`, `JPEG`, `WebP`), or **typed notes** (within hackathon limits: `<= 10 MiB`, `<= 15 pages`).
- Gemini 4 Hydrogen understands uploaded content and drafts **source-grounded localized explanations** (`ta`, `hi`, `en`) with `materialId`, `pageNumber`, verbatim source reference, and OCR confidence flags for ambiguous handwriting.
- **Mandatory teacher approval gate** (`DRAFT → APPROVED → PUBLISHED`) before explanations become visible to learners.
- **Synchronized lesson canvas:** Server broadcasts active `materialId` / `pageNumber` pointers so all connected learners stay on the teacher's current page, with reliable image/text fallbacks on mobile and low-bandwidth connections.

### 4.4 Deterministic Assessment, Observed-Error Correction & Verification
- Gemini 4 Hydrogen generates **initial** and **fresh follow-up** MCQs with:
  - Canonical `questionId` and `optionId` (`A`, `B`, `C`, `D`)
  - Shared `conceptTag` and learning objective
  - Localized stems/options (`ta`, `hi`, `en`)
  - Grounded source citation
- **Strict Answer Key Isolation:** Answer keys are stored strictly server-side (`assessmentAnswerKeys/{assessmentId}`) and are **never** sent to learner clients before/during an assessment.
- **Deterministic Application-Side Scoring:** Server computes correctness and score percentages purely from canonical option IDs — never via an LLM grader.
- **Observed Distractor Analysis:** AI identifies actually observed common incorrect responses from the real submission tally and drafts a localized corrective explanation tied to the lesson source.
- **Mandatory Teacher Approval Gate:** Corrective explanation remains hidden (`DRAFT`) until the teacher approves and publishes it (`APPROVED → PUBLISHED`).
- **Fresh Follow-Up Verification:** Follow-up question tests the same `conceptTag` with a distinct stem/ID (server enforces non-duplicate guard).
- **Matched Learner Results:** Verification dashboard displays actual matched learner outcomes computed strictly over the intersection of learners who completed **both** the initial and follow-up assessments (`U_initial ∩ U_followup`). No fabricated or synthetic cohort deltas.

### 4.5 Runtime Safeguards, Privacy & UX Quality
- Server-side runtime usage limits (max active classrooms, max concurrent learners/room, max live duration, max upload size/pages, max AI generation calls/classroom, max reconnect attempts) to protect Tier 3 workshop billing.
- Live audio streams are **not persisted** to disk or database by default (ephemeral passthrough only).
- Responsive, enterprise-quality UI:
  - **Teacher desktop/tablet studio** (controls, material review/approval, live canvas pointer, quiz launcher, distractor correction approval, matched verification metrics).
  - **Mobile-first learner view** (language selector, captions-only toggle, synchronized lesson canvas with text/image fallback, clean MCQ flow, approved correction cards).

---

## 5. Explicit Non-Goals (Out of Scope)

Do **NOT** design, stub functional backends for, or implement:
- Video conferencing / webcam streams
- Screen sharing
- Payments, subscriptions, or billing checkout
- 1:1 bookings / calendar scheduling
- Functional YouTube translation
- Custom fine-tuning or multi-classroom RAG/File Search vector stores
- Multi-instance Redis/Memorystore scaling for the hackathon MVP
- Unapproved "auto-publish" AI explanations or AI-graded learner responses

---

## 6. Preferred Technology Stack

- **Frontend:** React, TypeScript, Vite, Tailwind CSS
- **Backend:** Node.js (`>= 22`, local `v26.10.0`), Express, Socket.IO
- **AI Models (`@google/genai`):**
  - Real-time speech translation: **`gemini-4-live-translate`** (`v1beta` `BidiGenerateContent` WebSocket) + optional `gemini-transcribe-live-1` for Tamil-only caption rooms
  - Multimodal material, localization, assessment & correction: **`gemini-4-hydrogen`** (`v1` Interactions API + Files API)
- **Data & Auth:** Cloud Firestore (backend Admin SDK only), Firebase Authentication
- **Deployment & Storage:** Google Cloud Run (single-origin SPA + API + WebSocket, `asia-south1`), Cloud Storage (private bucket with 1-day lifecycle deletion), Secret Manager

---

## 7. MVP Acceptance Criteria (End-to-End Demo Gate)

1. Teacher logs in, creates a classroom, and generates a secure invite link.
2. Two+ learners join on separate sessions/devices (e.g., Hindi audio, English audio, Tamil original or captions-only).
3. Teacher uploads a sample PDF/note/handwritten image, reviews/approves the grounded `ta`/`hi`/`en` explanation, and switches pages — learners' canvases stay synchronized with image/text fallback.
4. Teacher speaks Tamil; `hi` and `en` learners receive translated audio + live captions via **1 upstream Gemini session per active target language**, while `ta` receives original audio + Tamil captions.
5. Teacher launches an initial MCQ; learners submit answers; server computes deterministic scores and reveals observed common wrong answers.
6. Teacher reviews/approves the AI-drafted corrective explanation; learners receive the approved explanation in their language.
7. Teacher launches a **fresh** follow-up MCQ on the same concept; learners submit; dashboard displays **real matched pre/post results** (`U_initial ∩ U_followup`).
8. Reconnecting a learner tab or stopping/muting teacher audio cleans up or resyncs cleanly without leaking credentials, answer keys, or zombie Gemini sessions.
