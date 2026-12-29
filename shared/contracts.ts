export type LanguageCode = "ta" | "hi" | "en";
export type TargetTranslateLanguage = "hi" | "en";
export type Role = "teacher" | "learner";
export type ApprovalStatus = "DRAFT" | "APPROVED" | "PUBLISHED";
export type AssessmentPhase = "initial" | "followup";
export type OptionId = "A" | "B" | "C" | "D";
export type MaterialKind = "pdf" | "image" | "text";
export type TeacherAudioState = "idle" | "live" | "muted" | "stopped";

export interface LocalizedText {
  ta: string;
  hi: string;
  en: string;
}

export interface ProductModeCard {
  id:
    | "live-classroom"
    | "private-tutoring"
    | "professional-mentoring"
    | "learning-studio"
    | "live-language-bridge";
  title: string;
  subtitle: string;
  description: string;
  status: "AVAILABLE" | "COMING_SOON";
  audience: string;
}

export interface ClassroomLimits {
  maxActiveRooms: number;
  maxLearnersPerRoom: number;
  maxLiveDurationMinutes: number;
  maxHydrogenCallsPerRoom: number;
  maxUploadBytes: number;
  maxPdfPages: number;
  maxActivePagesPerOp: number;
  maxCostUsdTarget: number;
}

export interface AuthSession {
  uid: string;
  role: Role;
  displayName: string;
  email?: string;
  provider: "firebase" | "passphrase-contingency" | "invite-token" | "dev-local";
}

export interface ActivePointer {
  materialId: string | null;
  pageNumber: number;
  version: number;
  updatedAt: string;
}

export interface RoomMemberSummary {
  uid: string;
  displayName: string;
  role: Role;
  preferredLang: LanguageCode;
  captionsOnly: boolean;
  connected: boolean;
  joinedAt: string;
}

export interface LessonMaterialMeta {
  materialId: string;
  classroomId: string;
  kind: MaterialKind;
  title: string;
  mimeType: string;
  byteSize: number;
  pageCount: number;
  selectedPages: number[];
  previewText?: string;
  /** Safe inline snapshot URL for authenticated clients (image or text fallback). */
  snapshotUrl?: string;
  createdAt: string;
  expiresAt: string;
}

export interface LocalizedExplanation {
  explanationId: string;
  classroomId: string;
  materialId: string;
  pageReference: string;
  conceptTag: string;
  extractedConcepts: string[];
  sourceEvidence: string;
  text: LocalizedText;
  uncertaintyFlags: string[];
  status: ApprovalStatus;
  createdAt: string;
  updatedAt: string;
  approvedAt?: string;
  publishedAt?: string;
}

export interface AssessmentOption {
  optionId: OptionId;
  label: LocalizedText;
}

export interface PublicAssessment {
  assessmentId: string;
  classroomId: string;
  materialId: string;
  phase: AssessmentPhase;
  conceptTag: string;
  questionId: string;
  stem: LocalizedText;
  options: AssessmentOption[];
  status: ApprovalStatus;
  priorQuestionId?: string;
  createdAt: string;
  publishedAt?: string;
  closedAt?: string;
}

/** Server-only record — NEVER returned to learners before closure or directly via learner APIs. */
export interface ServerAnswerKey {
  assessmentId: string;
  questionId: string;
  correctOptionId: OptionId;
  rationale: LocalizedText;
  potentialMisconceptions: Record<OptionId, string>;
}

export interface LearnerAttempt {
  attemptId: string;
  assessmentId: string;
  classroomId: string;
  questionId: string;
  uid: string;
  displayName: string;
  preferredLang: LanguageCode;
  selectedOptionId: OptionId;
  isCorrect: boolean;
  submittedAt: string;
}

export interface AssessmentTally {
  assessmentId: string;
  questionId: string;
  phase: AssessmentPhase;
  conceptTag: string;
  totalSubmissions: number;
  correctCount: number;
  accuracyPercent: number;
  optionCounts: Record<OptionId, number>;
  mostCommonWrongOption: OptionId | null;
  mostCommonWrongCount: number;
  correctOptionId: OptionId;
}

export interface CorrectiveExplanation {
  correctionId: string;
  classroomId: string;
  assessmentId: string;
  conceptTag: string;
  observedWrongOption: OptionId | null;
  observedWrongCount: number;
  observedTotalCount: number;
  misconceptionSummary: string;
  sourceEvidence: string;
  text: LocalizedText;
  uncertaintyFlags: string[];
  status: ApprovalStatus;
  createdAt: string;
  updatedAt: string;
  approvedAt?: string;
  publishedAt?: string;
}

export interface MatchedVerificationReport {
  conceptTag: string;
  initialAssessmentId: string | null;
  followupAssessmentId: string | null;
  initialParticipants: number;
  followupParticipants: number;
  matchedParticipants: number;
  initialAccuracyPercent: number | null;
  followupAccuracyPercent: number | null;
  deltaPercentagePoints: number | null;
  mostCommonMisconception: string | null;
  mostCommonWrongOption: OptionId | null;
  approvedCorrection: CorrectiveExplanation | null;
  note: string;
}

export interface LiveMetricsSnapshot {
  classroomId: string;
  totalLearners: number;
  connectedLearners: number;
  countsByLanguage: Record<LanguageCode, number>;
  audioSubscribers: Record<LanguageCode, number>;
  captionSubscribers: Record<LanguageCode, number>;
  upstreamGeminiSessions: number;
  activeUpstreamLanguages: TargetTranslateLanguage[];
  teacherAudioState: TeacherAudioState;
  hydrogenCallsUsed: number;
  hydrogenCallsLimit: number;
  estimatedLiveCostUsd: number;
  estimatedHydrogenCostUsd: number;
  estimatedTotalCostUsd: number;
  firstTranslatedAudioLatencyMs: Record<TargetTranslateLanguage, number | null>;
  lastReconnectAt: string | null;
  liveStartedAt: string | null;
  updatedAt: string;
}

export interface ClassroomSummary {
  classroomId: string;
  title: string;
  subject: string;
  sourceLanguage: "ta";
  teacherUid: string;
  teacherName: string;
  status: "active" | "closed";
  createdAt: string;
  activePointer: ActivePointer;
  limits: ClassroomLimits;
}

export interface TeacherParticipationSummary {
  totalLearners: number;
  connectedLearners: number;
  disconnectedLearners: number;
  countsByLanguage: Record<LanguageCode, number>;
  activeAssessmentId: string | null;
  activeQuestionId: string | null;
  activePhase: AssessmentPhase | null;
  activeConceptTag: string | null;
  eligibleLearners: number;
  uniqueAnswered: number;
  yetToAnswer: number;
  completionPercent: number;
  correctCount: number;
  incorrectCount: number;
  matchedParticipants: number;
  classroomStatus: "active" | "closed";
  updatedAt: string;
}

export interface ClassroomStatePayload {
  classroom: ClassroomSummary;
  me: RoomMemberSummary;
  members: RoomMemberSummary[];
  materials: LessonMaterialMeta[];
  explanations: LocalizedExplanation[];
  assessments: PublicAssessment[];
  corrections: CorrectiveExplanation[];
  metrics: LiveMetricsSnapshot;
  /** Learner's own submitted answers keyed by assessmentId (never peers'). */
  myAttempts: Record<string, { selectedOptionId: OptionId; isCorrect?: boolean; submittedAt: string }>;
  /** Teacher-only diagnostics; omitted for learners. */
  tallies?: Record<string, AssessmentTally>;
  /** Teacher-only answer keys; strictly omitted for learners. */
  answerKeys?: Record<string, ServerAnswerKey>;
  /** Teacher-only live participation & response summary; strictly omitted for learners. */
  participation?: TeacherParticipationSummary;
  verificationReports: MatchedVerificationReport[];
}

export interface CaptionEventPayload {
  classroomId: string;
  lang: LanguageCode;
  source: "input" | "translated";
  text: string;
  isFinal: boolean;
  seq: number;
  timestamp: string;
  /** Semantics of `text`: cumulative buffer for the active turn, or incremental delta fragment. */
  mode?: "cumulative" | "incremental";
  /** Monotonic turn identifier per (source, lang) stream so completed turns never collide. */
  turnId?: number;
}

export interface InviteRecordView {
  inviteId: string;
  classroomId: string;
  expiresAt: string;
  maxUses: number;
  usedCount: number;
  revoked: boolean;
  createdAt: string;
}
