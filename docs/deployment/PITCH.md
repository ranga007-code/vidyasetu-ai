# VidyaSetu AI V6.1 — Competition Pitch & Story (`PITCH.md`)

> **"Teach once. Learn in any language."**

## Problem
In multilingual vocational institutes, NGOs, and adult-education programs across India and beyond, a single skilled educator often teaches learners who speak different native languages. Existing real-time translation tools solve *hearing* the lecture — they do **not** check whether learners actually *understood* the concept, detect where misconceptions occurred, or keep educators in control of what gets taught.

## Solution: Closed-Loop Multilingual Learning Intelligence
**VidyaSetu AI** combines Google's newest Gemini 4 models into one educator-controlled workflow:

**`TEACH → TRANSLATE → ASSESS → CORRECT → VERIFY`**

1. **Teach:** Educator speaks naturally in Tamil and shares a PDF, handwritten note, or typed lesson.
2. **Translate:** Learners hear Tamil original audio, Hindi translated audio, or English translated audio (+ live captions / captions-only accessibility) via **at most 1 upstream Gemini Live Translate session per active language**.
3. **Assess:** Gemini 4 Hydrogen generates source-grounded, trilingual baseline MCQs (`Q1`) with canonical `A/B/C/D` options; scoring runs **deterministically** on the backend with server-only answer keys.
4. **Correct:** Gemini analyzes *actual observed* wrong answers and drafts a localized corrective explanation; the **teacher must review, approve, and publish** (`DRAFT → APPROVED → PUBLISHED`).
5. **Verify:** Gemini generates a **fresh** follow-up question (`Q2`) testing the same concept, and the dashboard reports **actual matched learner comprehension** (`U_initial ∩ U_followup`).

## Why This Stands Out
- **Beyond a translation wrapper:** Connects real-time speech translation directly to source-grounded pedagogy, observed-error remediation, and matched pre/post verification.
- **Cost-efficient fan-out architecture:** Upstream AI cost scales with **active languages (`hi`, `en` = max 2 streams)**, never with learner headcount.
- **Built for real constraints:** Mobile-first (`360px` clean, `captions-only` low-bandwidth mode with `0 B` downstream audio), native Tamil & Devanagari typography, deny-by-default Firestore rules, prompt-injection isolation, and Secret Manager hygiene.

## Measured Live Evidence (`asia-south1` Cloud Run — `qa-artifacts/qa-cloudrun-results.json`)
- **Live URL:** `https://vidyasetu-ai-1003300907295.asia-south1.run.app` (active revision **`vidyasetu-ai-00005-8qw`**)
- **Upstream Gemini WS setup (`hi` + `en`):** **`483 ms`**
- **First translated audio:** **`1,593 ms` (Hindi)** · **`1,629 ms` (English)** · **`29 ms` (Tamil passthrough)**
- **First translated caption:** **`1,584 ms` (Hindi)** · **`1,619 ms` (English)** · **`1,584 ms` (Captions-only, `0 B` audio)**
- **Inline PDF explanation (`ohms-law.pdf`):** **`6,254 ms`**
- **Reconnect recovery:** **`352 ms`**
- **Automated translation quality evaluation (`gemini-4-hydrogen` judge on local run):** **`10/10` HI & `10/10` EN** *(labeled automated assessment, not independent human linguistics study)*
- **Controlled local Socket.IO capacity:** **`25/25` learners joined in `42 ms`**, `40.8 MB` RSS, `0` extra Gemini sessions *(event fan-out test, not 25-user continuous live audio test)*
- **Comprehension loop:** Verified end-to-end on Cloud Run with Firestore persistence (`4` matched of `5`/`4` → `25% → 100%`, **explicitly labeled simulated engineering validation — not real educational efficacy data**)

## Five-Mode Product Vision & Business Potential
1. **Live Classroom** *(Available — Hackathon MVP)*: Vocational institutes, NGOs, adult education, corporate L&D.
2. **Private Tutoring** *(Coming soon)*: 1:1 personalized multilingual tutoring.
3. **Professional Mentoring** *(Coming soon)*: Expert-led technical mentorship and career coaching.
4. **Learning Studio** *(Coming soon)*: Self-paced localized learning packs from documents & authorized media.
5. **Live Language Bridge** *(Coming soon — conceptual)*: One-to-many speech translation for conferences, corporate meetings, and public communication *(no government adoption or partnerships claimed)*.

**Potential commercial hypotheses** *(unvalidated future models)*: Institutional SaaS subscriptions, CSR-sponsored training cohorts, and usage-based licensing.
