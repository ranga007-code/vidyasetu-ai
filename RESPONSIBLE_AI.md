# Responsible AI Policy (`RESPONSIBLE_AI.md`)

VidyaSetu AI's AI governance practices are informed by **NIST AI Risk Management Framework (AI RMF)** and **ISO/IEC 42001** principles. **No formal certification or external audit approval is claimed.**

## 1. Human-in-the-Loop Oversight
- **Mandatory Teacher Approval Gate:** AI-drafted localized explanations and corrective explanations follow `DRAFT → APPROVED → PUBLISHED`. Learners never receive `DRAFT` outputs in live classrooms.
- **Deterministic Grading Only:** LLMs **never** grade learners, assign scores, or calculate pre/post comprehension deltas. TypeScript computes scores from canonical option IDs (`"A" | "B" | "C" | "D"`).

## 2. Anti-Hallucination & Honesty Safeguards
- **Silence Refusal (`HTTP 422 insufficient_content`):** On `/live-demo`, if no educational speech was captured, the server refuses to invent a quiz rather than falling back to hardcoded content.
- **Uncertainty Disclosures:** Multimodal outputs surface `uncertaintyFlags` honestly (e.g., labeling synthetic handwriting/whiteboard fixtures). Live quizzes surface `incompleteTranscript: true` when upstream captions end mid-clause.
- **Matched Cohort Honesty:** Improvement deltas strictly compute `U_initial ∩ U_followup` — never blending unmatched learners or extrapolating outcomes.

## 3. Clear Labeling of Synthetic & Simulated Evidence
- Recorded homepage audio previews are labeled **"Recorded Gemini translation example"**.
- `/demo` outputs are labeled **recorded / simulated** (zero live API calls).
- Synthetic Ohm's Law PDF, handwriting, and whiteboard fixtures are explicitly labeled synthetic test materials — **not real classroom photos**.
- Simulated comprehension gains (`25% → 100%`) and 25-learner Socket.IO fan-out benchmarks are **engineering validations**, not human learning studies.

## 4. Prompt Injection & Misuse Defenses
- Uploaded documents and typed notes are treated as **untrusted data**, HTML/XML-escaped (`<`, `>`, `&`), and delimited clearly inside prompts.
- Learner assessment inputs are closed-set MCQ IDs only — no untrusted learner free-text is injected into remediation prompts.
- Public Multimodal Explorer accepts **predefined server-side sample IDs only** (zero arbitrary uploads, URLs, or custom prompts).

## 5. Known AI Limitations
- Occasional intermittent upstream Gemini caption stalls (e.g., missing TA source or EN caption turn while audio streams normally) can occur; `incompleteTranscript` surfaces this transparently.
- Translation accuracy for technical jargon across dialects requires **human listening verification** before real-world educational deployment.
- Live translation currently supports **Tamil → Hindi / English** only.
