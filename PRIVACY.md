# Privacy & Data Protection Notice (`PRIVACY.md`)

VidyaSetu AI applies privacy-by-design principles informed by **India's DPDP Act principles**, **GDPR Article 25**, and **ISO/IEC 27701**. **No formal DPDP, GDPR, or ISO certification/compliance audit is claimed.**

## 1. Current Scope: Adult-Only Pilot
This release is intended exclusively for **adult learners** (`18+`), educators, and evaluators. **Do not deploy to K–12 or minor cohorts** without implementing DPDP Section 9 verifiable parental/institutional consent, retention schedules, and legal review.

## 2. Data Inventory & Processing Flow

| Data Element | Purpose | Where Processed | Storage / Retention |
| :--- | :--- | :--- | :--- |
| Teacher email / UID | Educator authentication & allowlist | Backend Express + Firebase Admin | Firestore classroom metadata |
| Pseudonymous learner ID & display alias | Classroom roster & matched Q1/Q2 cohort | Backend + Socket.IO | Firestore (no legal ID/phone required) |
| Hashed invite tokens (`SHA-256`) | Expiring invite-gated join | Backend | Firestore (raw token never stored) |
| Live teacher PCM audio (`16 kHz` / `24 kHz`) | Real-time translation | RAM + Gemini Live Translate (`v1beta`) | **NEVER stored** to disk or Firestore |
| Live sandbox transcript | Grounded Q1/Q2 quiz generation | Server RAM only | `10 min` logical TTL; scheduled in-memory sweep every 5 seconds (event-loop delays possible); **zero Firestore writes** |
| Uploaded PDFs / images / typed notes | Source-grounded explanations & MCQs | Bounded server RAM + Gemini Hydrogen (`store: false`) | Cleared on room close or `2 hr` TTL |
| Assessment metadata, keys, attempts | Deterministic grading & delta reporting | Backend + Firestore (`assessmentAnswerKeys` server-only) | Retained until manual deletion (automated TTL pending) |

## 3. Consent & Transparency
- **Microphone consent:** Required explicitly before live capture on `/live-demo` (`consentAccepted: true`) and Teacher Studio.
- **Learner consent:** Explicit adult-pilot consent & captions-only option on `/learn`.
- **Recorded demos (`/demo`):** Operate locally with **zero live API calls** and **zero Firestore writes**.

## 4. Third-Party AI Data Processing
- Live translation audio streams to **Google Gemini 4 Live Translate** (`v1beta` `BidiGenerateContent`).
- Multimodal material analysis and quiz generation call **Google Gemini 4 Hydrogen** (`v1` Interactions API with **`store: false`**).
- Deployers are responsible for reviewing Google Cloud / Gemini API terms, billing tier data-handling policies, and regional residency requirements before onboarding real participants.

## 5. Known Privacy Gaps (Planned, Not Yet Built)
- **Automated Firestore TTL & self-service erasure API:** Not yet implemented — pilot operators must delete completed test documents manually.
- **Versioned consent audit log:** Current consent checks are session-level booleans rather than immutable timestamped records.
- **K–12 DPDP Section 9 parental/institutional consent:** Required prior to any non-adult deployment.

See [docs/compliance/PRIVACY_COMPLIANCE_MATRIX.md](./docs/compliance/PRIVACY_COMPLIANCE_MATRIX.md) for control-by-control alignment.

## Local publication hardening (not deployed)
New invite links use a URL fragment, with legacy query-link compatibility. The browser removes the invite value from its current history entry after capture and clears in-memory invite state after successful join. Legacy links can still expose their initial query to infrastructure logs; operators should redact query strings. API responses and join pages use no-store. Expired sandbox transcript and quiz records are removed by a scheduled sweep and during shutdown; this does not guarantee physical RAM zeroization or deletion of data already sent to the model provider.
