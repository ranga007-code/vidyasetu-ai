import crypto from "node:crypto";
import type {
  ActivePointer,
  ApprovalStatus,
  AssessmentTally,
  ClassroomStatePayload,
  ClassroomSummary,
  CorrectiveExplanation,
  InviteRecordView,
  LanguageCode,
  LearnerAttempt,
  LessonMaterialMeta,
  LiveMetricsSnapshot,
  LocalizedExplanation,
  MatchedVerificationReport,
  OptionId,
  PublicAssessment,
  Role,
  RoomMemberSummary,
  ServerAnswerKey,
  TargetTranslateLanguage,
  TeacherParticipationSummary,
} from "../shared/contracts.js";
import { config } from "./config.js";
import { generateInviteToken, hashInviteToken, timingSafeEqualStr } from "./auth.js";
import { firestoreRepo } from "./persistence.js";

export interface StoredMaterial extends LessonMaterialMeta {
  /** Transient raw bytes kept strictly in bounded server memory (no GCS). */
  buffer?: Buffer;
  /** Full text for typed notes. */
  textContent?: string;
}

interface StoredInvite {
  inviteId: string;
  classroomId: string;
  tokenHash: string;
  expiresAt: string;
  maxUses: number;
  usedCount: number;
  revoked: boolean;
  createdAt: string;
  /** Track redeemed UIDs to prevent duplicate abuse / replay counting. */
  redeemedBy: Set<string>;
}

interface ClassroomBucket {
  summary: ClassroomSummary;
  invites: Map<string, StoredInvite>;
  members: Map<string, RoomMemberSummary>;
  materials: Map<string, StoredMaterial>;
  explanations: Map<string, LocalizedExplanation>;
  assessments: Map<string, PublicAssessment>;
  /** Strictly server-only answer keys — never returned to learner payloads. */
  answerKeys: Map<string, ServerAnswerKey>;
  /** Idempotent key: `${assessmentId}:${uid}` */
  attempts: Map<string, LearnerAttempt>;
  corrections: Map<string, CorrectiveExplanation>;
  metrics: LiveMetricsSnapshot;
}

function nowIso(): string {
  return new Date().toISOString();
}

function emptyMetrics(classroomId: string): LiveMetricsSnapshot {
  return {
    classroomId,
    totalLearners: 0,
    connectedLearners: 0,
    countsByLanguage: { ta: 0, hi: 0, en: 0 },
    audioSubscribers: { ta: 0, hi: 0, en: 0 },
    captionSubscribers: { ta: 0, hi: 0, en: 0 },
    upstreamGeminiSessions: 0,
    activeUpstreamLanguages: [],
    teacherAudioState: "idle",
    hydrogenCallsUsed: 0,
    hydrogenCallsLimit: config.limits.maxHydrogenCallsPerRoom,
    estimatedLiveCostUsd: 0,
    estimatedHydrogenCostUsd: 0,
    estimatedTotalCostUsd: 0,
    firstTranslatedAudioLatencyMs: { hi: null, en: null },
    lastReconnectAt: null,
    liveStartedAt: null,
    updatedAt: nowIso(),
  };
}

const VALID_TRANSITIONS: Record<ApprovalStatus, ApprovalStatus[]> = {
  DRAFT: ["APPROVED", "PUBLISHED"],
  APPROVED: ["PUBLISHED"],
  PUBLISHED: [],
};

export function canTransitionApproval(from: ApprovalStatus, to: ApprovalStatus): boolean {
  return VALID_TRANSITIONS[from].includes(to);
}

/** Deterministic scoring & matched-cohort verification (pure function for unit testing). */
export function computeAssessmentTally(
  assessment: PublicAssessment,
  answerKey: ServerAnswerKey,
  attempts: LearnerAttempt[]
): AssessmentTally {
  const optionCounts: Record<OptionId, number> = { A: 0, B: 0, C: 0, D: 0 };
  let correctCount = 0;

  for (const a of attempts) {
    optionCounts[a.selectedOptionId]++;
    if (a.selectedOptionId === answerKey.correctOptionId) correctCount++;
  }

  let mostCommonWrongOption: OptionId | null = null;
  let mostCommonWrongCount = 0;
  for (const opt of ["A", "B", "C", "D"] as OptionId[]) {
    if (opt === answerKey.correctOptionId) continue;
    if (optionCounts[opt] > mostCommonWrongCount) {
      mostCommonWrongCount = optionCounts[opt];
      mostCommonWrongOption = opt;
    }
  }

  const totalSubmissions = attempts.length;
  return {
    assessmentId: assessment.assessmentId,
    questionId: assessment.questionId,
    phase: assessment.phase,
    conceptTag: assessment.conceptTag,
    totalSubmissions,
    correctCount,
    accuracyPercent:
      totalSubmissions === 0 ? 0 : Math.round((correctCount / totalSubmissions) * 1000) / 10,
    optionCounts,
    mostCommonWrongOption,
    mostCommonWrongCount,
    correctOptionId: answerKey.correctOptionId,
  };
}

/**
 * Pure matched-cohort pre/post computation:
 * STRICTLY uses U_initial ∩ U_followup — never fabricates or blends unmatched learners.
 */
export function computeMatchedVerification(
  conceptTag: string,
  initialAssessment: PublicAssessment | null,
  followupAssessment: PublicAssessment | null,
  initialAttempts: LearnerAttempt[],
  followupAttempts: LearnerAttempt[],
  initialTally: AssessmentTally | null,
  initialKey: ServerAnswerKey | null,
  approvedCorrection: CorrectiveExplanation | null
): MatchedVerificationReport {
  const initByUid = new Map<string, LearnerAttempt>();
  for (const a of initialAttempts) initByUid.set(a.uid, a);
  const followByUid = new Map<string, LearnerAttempt>();
  for (const a of followupAttempts) followByUid.set(a.uid, a);

  const matchedUids: string[] = [];
  for (const uid of initByUid.keys()) {
    if (followByUid.has(uid)) matchedUids.push(uid);
  }

  const matchedInitCorrect = matchedUids.filter((u) => initByUid.get(u)?.isCorrect).length;
  const matchedFollowCorrect = matchedUids.filter((u) => followByUid.get(u)?.isCorrect).length;

  const initialAccuracyPercent =
    matchedUids.length === 0
      ? null
      : Math.round((matchedInitCorrect / matchedUids.length) * 1000) / 10;
  const followupAccuracyPercent =
    matchedUids.length === 0
      ? null
      : Math.round((matchedFollowCorrect / matchedUids.length) * 1000) / 10;
  const deltaPercentagePoints =
    initialAccuracyPercent === null || followupAccuracyPercent === null
      ? null
      : Math.round((followupAccuracyPercent - initialAccuracyPercent) * 10) / 10;

  const wrongOpt = initialTally?.mostCommonWrongOption ?? null;
  const mostCommonMisconception =
    approvedCorrection?.misconceptionSummary ??
    (wrongOpt && initialKey ? initialKey.potentialMisconceptions[wrongOpt] : null);

  let note = "Matched cohort comparison strictly evaluates learners who completed both Q1 and Q2.";
  if (matchedUids.length === 0) {
    note = "No matched learners have completed both Q1 and Q2 yet.";
  }

  return {
    conceptTag,
    initialAssessmentId: initialAssessment?.assessmentId ?? null,
    followupAssessmentId: followupAssessment?.assessmentId ?? null,
    initialParticipants: initByUid.size,
    followupParticipants: followByUid.size,
    matchedParticipants: matchedUids.length,
    initialAccuracyPercent,
    followupAccuracyPercent,
    deltaPercentagePoints,
    mostCommonMisconception,
    mostCommonWrongOption: wrongOpt,
    approvedCorrection,
    note,
  };
}

/**
 * Strip internal billing/budget telemetry before sending classroom metrics to learner sockets/REST.
 * Prevents exposing hydrogenCallsUsed, estimated*CostUsd, or upstream latency counters to learners.
 */
export function toPublicLearnerMetrics(m: LiveMetricsSnapshot): LiveMetricsSnapshot {
  return {
    ...m,
    hydrogenCallsUsed: 0,
    hydrogenCallsLimit: 0,
    estimatedLiveCostUsd: 0,
    estimatedHydrogenCostUsd: 0,
    estimatedTotalCostUsd: 0,
    firstTranslatedAudioLatencyMs: { hi: null, en: null },
  };
}

/**
 * Pure authoritative teacher participation summary (unique learners only — never sockets/tabs).
 * Eligibility rule: all unique joined learners (role === "learner"), including late joins and
 * currently disconnected learners who may reconnect while the question is open.
 */
export function computeParticipationSummary(input: {
  classroomStatus: "active" | "closed";
  members: RoomMemberSummary[];
  assessments: PublicAssessment[];
  attempts: LearnerAttempt[];
  verificationReports: MatchedVerificationReport[];
}): TeacherParticipationSummary {
  const learners = input.members.filter((m) => m.role === "learner");
  const uniqueLearners = new Map<string, RoomMemberSummary>();
  for (const m of learners) uniqueLearners.set(m.uid, m);

  const countsByLanguage: Record<LanguageCode, number> = { ta: 0, hi: 0, en: 0 };
  let connectedLearners = 0;
  for (const m of uniqueLearners.values()) {
    countsByLanguage[m.preferredLang]++;
    if (m.connected) connectedLearners++;
  }
  const totalLearners = uniqueLearners.size;
  const disconnectedLearners = Math.max(0, totalLearners - connectedLearners);

  // Latest PUBLISHED assessment becomes the active question (Q2 cleanly resets counts from Q1)
  const published = input.assessments.filter((a) => a.status === "PUBLISHED");
  const active = published.length > 0 ? published[published.length - 1] : null;

  const answeredUids = new Set<string>();
  let correctCount = 0;
  if (active) {
    for (const a of input.attempts) {
      if (a.assessmentId !== active.assessmentId) continue;
      if (answeredUids.has(a.uid)) continue;
      answeredUids.add(a.uid);
      if (a.isCorrect) correctCount++;
    }
  }

  const eligibleLearners = totalLearners;
  const uniqueAnswered = answeredUids.size;
  const yetToAnswer = Math.max(0, eligibleLearners - uniqueAnswered);
  const completionPercent =
    eligibleLearners === 0
      ? 0
      : Math.min(100, Math.round((uniqueAnswered / eligibleLearners) * 1000) / 10);
  const incorrectCount = Math.max(0, uniqueAnswered - correctCount);

  const activeReport = active
    ? input.verificationReports.find(
        (r) => r.conceptTag.trim().toLowerCase() === active.conceptTag.trim().toLowerCase()
      )
    : input.verificationReports[input.verificationReports.length - 1];

  return {
    totalLearners,
    connectedLearners,
    disconnectedLearners,
    countsByLanguage,
    activeAssessmentId: active?.assessmentId ?? null,
    activeQuestionId: active?.questionId ?? null,
    activePhase: active?.phase ?? null,
    activeConceptTag: active?.conceptTag ?? null,
    eligibleLearners,
    uniqueAnswered,
    yetToAnswer,
    completionPercent,
    correctCount,
    incorrectCount,
    matchedParticipants: activeReport?.matchedParticipants ?? 0,
    classroomStatus: input.classroomStatus,
    updatedAt: nowIso(),
  };
}

class ClassroomStore {
  private classrooms = new Map<string, ClassroomBucket>();
  private totalRetainedBytes = 0;

  createClassroom(input: {
    teacherUid: string;
    teacherName: string;
    title: string;
    subject: string;
  }): ClassroomSummary {
    const activeCount = [...this.classrooms.values()].filter(
      (c) => c.summary.status === "active"
    ).length;
    if (activeCount >= config.limits.maxActiveRooms) {
      // Allow same teacher to close or replace only explicitly; reject exceeding pilot cap
      throw new Error(
        `Pilot limit reached: maximum ${config.limits.maxActiveRooms} active classroom(s). Close the existing room first.`
      );
    }

    const classroomId = `cls_${crypto.randomBytes(6).toString("hex")}`;
    const createdAt = nowIso();
    const summary: ClassroomSummary = {
      classroomId,
      title: input.title,
      subject: input.subject,
      sourceLanguage: "ta",
      teacherUid: input.teacherUid,
      teacherName: input.teacherName,
      status: "active",
      createdAt,
      activePointer: {
        materialId: null,
        pageNumber: 1,
        version: 1,
        updatedAt: createdAt,
      },
      limits: { ...config.limits },
    };

    const bucket: ClassroomBucket = {
      summary,
      invites: new Map(),
      members: new Map(),
      materials: new Map(),
      explanations: new Map(),
      assessments: new Map(),
      answerKeys: new Map(),
      attempts: new Map(),
      corrections: new Map(),
      metrics: emptyMetrics(classroomId),
    };

    bucket.members.set(input.teacherUid, {
      uid: input.teacherUid,
      displayName: input.teacherName,
      role: "teacher",
      preferredLang: "ta",
      captionsOnly: false,
      connected: false,
      joinedAt: createdAt,
    });

    this.classrooms.set(classroomId, bucket);
    void firestoreRepo.saveClassroom(summary).catch((e) => console.error("[firestore] saveClassroom:", e.message));
    void firestoreRepo
      .saveMember(classroomId, bucket.members.get(input.teacherUid)!)
      .catch((e) => console.error("[firestore] saveMember:", e.message));
    return summary;
  }

  listClassroomsForTeacher(teacherUid: string): ClassroomSummary[] {
    return [...this.classrooms.values()]
      .filter((c) => c.summary.teacherUid === teacherUid)
      .map((c) => c.summary)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  getActivePublicPreview(classroomId: string): { classroomId: string; title: string; subject: string; status: string } | null {
    const b = this.classrooms.get(classroomId);
    if (!b) return null;
    return {
      classroomId: b.summary.classroomId,
      title: b.summary.title,
      subject: b.summary.subject,
      status: b.summary.status,
    };
  }

  getBucket(classroomId: string): ClassroomBucket | undefined {
    return this.classrooms.get(classroomId);
  }

  requireMember(classroomId: string, uid: string): { bucket: ClassroomBucket; member: RoomMemberSummary } {
    const bucket = this.classrooms.get(classroomId);
    if (!bucket) throw Object.assign(new Error("Classroom not found."), { status: 404 });
    const member = bucket.members.get(uid);
    if (!member) throw Object.assign(new Error("Not authorized for this classroom."), { status: 403 });
    return { bucket, member };
  }

  requireTeacherOwner(classroomId: string, uid: string, authRole?: Role): ClassroomBucket {
    const bucket = this.classrooms.get(classroomId);
    if (!bucket) throw Object.assign(new Error("Classroom not found."), { status: 404 });
    // SEC-01: enforce BOTH current verified auth role AND stored classroom ownership
    if (authRole !== undefined && authRole !== "teacher") {
      throw Object.assign(new Error("Forbidden: active teacher role required."), { status: 403 });
    }
    if (bucket.summary.teacherUid !== uid) {
      throw Object.assign(new Error("Forbidden: teacher owner access required."), { status: 403 });
    }
    return bucket;
  }

  closeClassroom(classroomId: string, teacherUid: string): ClassroomSummary {
    const bucket = this.requireTeacherOwner(classroomId, teacherUid);
    bucket.summary.status = "closed";
    // Purge transient uploaded material buffers & typed text immediately
    for (const mat of bucket.materials.values()) {
      const freed = mat.buffer?.length ?? Buffer.byteLength(mat.textContent ?? "", "utf8");
      this.totalRetainedBytes = Math.max(0, this.totalRetainedBytes - freed);
      mat.buffer = undefined;
      mat.textContent = undefined;
      mat.previewText = "";
    }
    bucket.materials.clear();
    void firestoreRepo.saveClassroom(bucket.summary).catch((e) => console.error("[firestore] closeClassroom:", e.message));
    return bucket.summary;
  }

  createInvite(
    classroomId: string,
    teacherUid: string,
    expiresInMinutes: number,
    maxUses: number
  ): { invite: InviteRecordView; rawToken: string } {
    const bucket = this.requireTeacherOwner(classroomId, teacherUid);
    if (bucket.summary.status !== "active") {
      throw Object.assign(new Error("Classroom is closed."), { status: 409 });
    }
    const rawToken = generateInviteToken();
    const inviteId = `inv_${crypto.randomBytes(5).toString("hex")}`;
    const createdAt = nowIso();
    const expiresAt = new Date(Date.now() + expiresInMinutes * 60_000).toISOString();

    const stored: StoredInvite = {
      inviteId,
      classroomId,
      tokenHash: hashInviteToken(rawToken),
      expiresAt,
      maxUses,
      usedCount: 0,
      revoked: false,
      createdAt,
      redeemedBy: new Set(),
    };
    bucket.invites.set(inviteId, stored);
    void firestoreRepo
      .saveInvite({
        inviteId: stored.inviteId,
        classroomId: stored.classroomId,
        tokenHash: stored.tokenHash,
        expiresAt: stored.expiresAt,
        maxUses: stored.maxUses,
        usedCount: stored.usedCount,
        revoked: stored.revoked,
        createdAt: stored.createdAt,
        redeemedBy: [...stored.redeemedBy],
      })
      .catch((e) => console.error("[firestore] saveInvite:", e.message));

    return {
      rawToken,
      invite: {
        inviteId,
        classroomId,
        expiresAt,
        maxUses,
        usedCount: 0,
        revoked: false,
        createdAt,
      },
    };
  }

  listInvites(classroomId: string, teacherUid: string): InviteRecordView[] {
    const bucket = this.requireTeacherOwner(classroomId, teacherUid);
    return [...bucket.invites.values()].map((i) => ({
      inviteId: i.inviteId,
      classroomId: i.classroomId,
      expiresAt: i.expiresAt,
      maxUses: i.maxUses,
      usedCount: i.usedCount,
      revoked: i.revoked,
      createdAt: i.createdAt,
    }));
  }

  revokeInvite(classroomId: string, teacherUid: string, inviteId: string): InviteRecordView {
    const bucket = this.requireTeacherOwner(classroomId, teacherUid);
    const inv = bucket.invites.get(inviteId);
    if (!inv) throw Object.assign(new Error("Invite not found."), { status: 404 });
    inv.revoked = true;
    void firestoreRepo
      .saveInvite({
        inviteId: inv.inviteId,
        classroomId: inv.classroomId,
        tokenHash: inv.tokenHash,
        expiresAt: inv.expiresAt,
        maxUses: inv.maxUses,
        usedCount: inv.usedCount,
        revoked: inv.revoked,
        createdAt: inv.createdAt,
        redeemedBy: [...inv.redeemedBy],
      })
      .catch((e) => console.error("[firestore] revokeInvite:", e.message));
    return {
      inviteId: inv.inviteId,
      classroomId: inv.classroomId,
      expiresAt: inv.expiresAt,
      maxUses: inv.maxUses,
      usedCount: inv.usedCount,
      revoked: inv.revoked,
      createdAt: inv.createdAt,
    };
  }

  redeemInvite(input: {
    classroomId: string;
    rawToken: string;
    uid: string;
    displayName: string;
    preferredLang: LanguageCode;
    captionsOnly: boolean;
  }): RoomMemberSummary {
    const bucket = this.classrooms.get(input.classroomId);
    if (!bucket) throw Object.assign(new Error("Classroom not found."), { status: 404 });
    if (bucket.summary.status !== "active") {
      throw Object.assign(new Error("Classroom is closed."), { status: 410 });
    }

    const tokenHash = hashInviteToken(input.rawToken);
    const matched = [...bucket.invites.values()].find((i) => timingSafeEqualStr(i.tokenHash, tokenHash));
    if (!matched) throw Object.assign(new Error("Invalid invitation token."), { status: 403 });
    if (matched.revoked) throw Object.assign(new Error("Invitation has been revoked."), { status: 403 });
    if (Date.now() > Date.parse(matched.expiresAt)) {
      throw Object.assign(new Error("Invitation has expired."), { status: 403 });
    }

    const existing = bucket.members.get(input.uid);
    if (!existing) {
      const learnerCount = [...bucket.members.values()].filter((m) => m.role === "learner").length;
      if (learnerCount >= config.limits.maxLearnersPerRoom) {
        throw Object.assign(new Error("Classroom capacity reached."), { status: 429 });
      }
      if (matched.usedCount >= matched.maxUses) {
        throw Object.assign(new Error("Invitation use limit reached."), { status: 403 });
      }
      matched.usedCount++;
      matched.redeemedBy.add(input.uid);
    }

    const member: RoomMemberSummary = {
      uid: input.uid,
      displayName: input.displayName,
      role: existing?.role ?? ("learner" satisfies Role),
      preferredLang: input.preferredLang,
      captionsOnly: input.captionsOnly,
      connected: existing?.connected ?? false,
      joinedAt: existing?.joinedAt ?? nowIso(),
    };
    bucket.members.set(input.uid, member);
    this.recomputeMemberMetrics(bucket);
    void firestoreRepo
      .saveMember(input.classroomId, member)
      .catch((e) => console.error("[firestore] saveMember:", e.message));
    void firestoreRepo
      .saveInvite({
        inviteId: matched.inviteId,
        classroomId: matched.classroomId,
        tokenHash: matched.tokenHash,
        expiresAt: matched.expiresAt,
        maxUses: matched.maxUses,
        usedCount: matched.usedCount,
        revoked: matched.revoked,
        createdAt: matched.createdAt,
        redeemedBy: [...matched.redeemedBy],
      })
      .catch((e) => console.error("[firestore] updateInvite:", e.message));
    return member;
  }

  updateMemberPreference(
    classroomId: string,
    uid: string,
    preferredLang: LanguageCode,
    captionsOnly: boolean
  ): RoomMemberSummary {
    const { bucket, member } = this.requireMember(classroomId, uid);
    member.preferredLang = preferredLang;
    member.captionsOnly = captionsOnly;
    this.recomputeMemberMetrics(bucket);
    return member;
  }

  setMemberConnected(classroomId: string, uid: string, connected: boolean): void {
    const bucket = this.classrooms.get(classroomId);
    if (!bucket) return;
    const member = bucket.members.get(uid);
    if (!member) return;
    member.connected = connected;
    this.recomputeMemberMetrics(bucket);
  }

  updatePointer(classroomId: string, teacherUid: string, materialId: string | null, pageNumber: number): ActivePointer {
    const bucket = this.requireTeacherOwner(classroomId, teacherUid);
    if (bucket.summary.status !== "active") {
      throw Object.assign(new Error("Classroom is closed."), { status: 409 });
    }
    if (materialId && !bucket.materials.has(materialId)) {
      throw Object.assign(new Error("Referenced material not found."), { status: 404 });
    }
    bucket.summary.activePointer = {
      materialId,
      pageNumber,
      version: bucket.summary.activePointer.version + 1,
      updatedAt: nowIso(),
    };
    return bucket.summary.activePointer;
  }

  storeMaterial(
    classroomId: string,
    teacherUid: string,
    material: Omit<StoredMaterial, "materialId" | "classroomId" | "createdAt" | "expiresAt">
  ): StoredMaterial {
    const bucket = this.requireTeacherOwner(classroomId, teacherUid);
    if (bucket.summary.status !== "active") {
      throw Object.assign(new Error("Classroom is closed."), { status: 409 });
    }
    this.purgeExpiredMaterials();

    const incomingBytes = material.buffer?.length ?? Buffer.byteLength(material.textContent ?? "", "utf8");
    if (this.totalRetainedBytes + incomingBytes > config.maxRetainedMemoryBytes) {
      throw Object.assign(
        new Error("Temporary server memory ceiling reached. Close old rooms or wait for expiry."),
        { status: 507 }
      );
    }

    const materialId = `mat_${crypto.randomBytes(5).toString("hex")}`;
    const createdAt = nowIso();
    const expiresAt = new Date(Date.now() + config.materialTtlMs).toISOString();
    const stored: StoredMaterial = {
      ...material,
      materialId,
      classroomId,
      createdAt,
      expiresAt,
      snapshotUrl:
        material.kind === "image" ? `/api/classrooms/${classroomId}/materials/${materialId}/snapshot` : undefined,
    };

    bucket.materials.set(materialId, stored);
    this.totalRetainedBytes += incomingBytes;

    // Auto-point active canvas if nothing selected yet
    if (!bucket.summary.activePointer.materialId) {
      bucket.summary.activePointer = {
        materialId,
        pageNumber: material.selectedPages[0] ?? 1,
        version: bucket.summary.activePointer.version + 1,
        updatedAt: nowIso(),
      };
    }

    return stored;
  }

  getMaterial(classroomId: string, materialId: string): StoredMaterial | undefined {
    const mat = this.classrooms.get(classroomId)?.materials.get(materialId);
    if (!mat) return undefined;
    if (Date.now() > Date.parse(mat.expiresAt)) {
      this.purgeExpiredMaterials();
      return undefined;
    }
    return mat;
  }

  saveExplanation(exp: LocalizedExplanation): LocalizedExplanation {
    const bucket = this.classrooms.get(exp.classroomId);
    if (!bucket) throw new Error("Classroom not found.");
    if (bucket.summary.status !== "active") {
      throw Object.assign(new Error("Classroom is closed."), { status: 409 });
    }
    bucket.explanations.set(exp.explanationId, exp);
    void firestoreRepo.saveExplanation(exp).catch((e) => console.error("[firestore] saveExplanation:", e.message));
    return exp;
  }

  transitionExplanation(
    classroomId: string,
    teacherUid: string,
    explanationId: string,
    target: "APPROVED" | "PUBLISHED",
    editedText?: { en: string; ta: string; hi: string }
  ): LocalizedExplanation {
    const bucket = this.requireTeacherOwner(classroomId, teacherUid);
    if (bucket.summary.status !== "active") {
      throw Object.assign(new Error("Classroom is closed."), { status: 409 });
    }
    const exp = bucket.explanations.get(explanationId);
    if (!exp) throw Object.assign(new Error("Explanation not found."), { status: 404 });
    if (!canTransitionApproval(exp.status, target)) {
      throw Object.assign(new Error(`Invalid state transition ${exp.status} → ${target}`), { status: 409 });
    }
    if (editedText) exp.text = editedText;
    exp.status = target;
    exp.updatedAt = nowIso();
    if (target === "APPROVED") exp.approvedAt = exp.updatedAt;
    if (target === "PUBLISHED") {
      exp.approvedAt = exp.approvedAt ?? exp.updatedAt;
      exp.publishedAt = exp.updatedAt;
    }
    void firestoreRepo.saveExplanation(exp).catch((e) => console.error("[firestore] transitionExplanation:", e.message));
    return exp;
  }

  saveAssessment(assessment: PublicAssessment, answerKey: ServerAnswerKey): PublicAssessment {
    const bucket = this.classrooms.get(assessment.classroomId);
    if (!bucket) throw new Error("Classroom not found.");
    if (bucket.summary.status !== "active") {
      throw Object.assign(new Error("Classroom is closed."), { status: 409 });
    }
    bucket.assessments.set(assessment.assessmentId, assessment);
    bucket.answerKeys.set(assessment.assessmentId, answerKey);
    void firestoreRepo
      .saveAssessmentWithKey(assessment, answerKey)
      .catch((e) => console.error("[firestore] saveAssessmentWithKey:", e.message));
    return assessment;
  }

  transitionAssessment(
    classroomId: string,
    teacherUid: string,
    assessmentId: string,
    target: "APPROVED" | "PUBLISHED"
  ): PublicAssessment {
    const bucket = this.requireTeacherOwner(classroomId, teacherUid);
    if (bucket.summary.status !== "active") {
      throw Object.assign(new Error("Classroom is closed."), { status: 409 });
    }
    const asmt = bucket.assessments.get(assessmentId);
    if (!asmt) throw Object.assign(new Error("Assessment not found."), { status: 404 });
    if (!canTransitionApproval(asmt.status, target)) {
      throw Object.assign(new Error(`Invalid state transition ${asmt.status} → ${target}`), { status: 409 });
    }
    asmt.status = target;
    if (target === "PUBLISHED") asmt.publishedAt = nowIso();
    const key = bucket.answerKeys.get(assessmentId);
    if (key) {
      void firestoreRepo
        .saveAssessmentWithKey(asmt, key)
        .catch((e) => console.error("[firestore] transitionAssessment:", e.message));
    }
    return asmt;
  }

  submitAnswer(input: {
    classroomId: string;
    assessmentId: string;
    uid: string;
    questionId: string;
    selectedOptionId: OptionId;
  }, opts?: { skipPersist?: boolean }): { attempt: LearnerAttempt; tally: AssessmentTally } {
    const { bucket, member } = this.requireMember(input.classroomId, input.uid);
    if (bucket.summary.status !== "active") {
      throw Object.assign(new Error("Classroom is closed."), { status: 409 });
    }
    if (member.role !== "learner") {
      throw Object.assign(new Error("Only learners can submit assessment answers."), { status: 403 });
    }
    const asmt = bucket.assessments.get(input.assessmentId);
    if (!asmt) throw Object.assign(new Error("Assessment not found."), { status: 404 });
    if (asmt.status !== "PUBLISHED") {
      throw Object.assign(new Error("Assessment is not published."), { status: 403 });
    }
    if (asmt.questionId !== input.questionId) {
      throw Object.assign(new Error("Canonical questionId mismatch."), { status: 400 });
    }

    const keyId = `${input.assessmentId}:${input.uid}`;
    if (bucket.attempts.has(keyId)) {
      throw Object.assign(new Error("Duplicate submission rejected."), { status: 409 });
    }

    const answerKey = bucket.answerKeys.get(input.assessmentId);
    if (!answerKey) throw new Error("Missing server answer key.");

    const attempt: LearnerAttempt = {
      attemptId: `att_${crypto.randomBytes(5).toString("hex")}`,
      assessmentId: input.assessmentId,
      classroomId: input.classroomId,
      questionId: input.questionId,
      uid: input.uid,
      displayName: member.displayName,
      preferredLang: member.preferredLang,
      selectedOptionId: input.selectedOptionId,
      isCorrect: input.selectedOptionId === answerKey.correctOptionId,
      submittedAt: nowIso(),
    };
    bucket.attempts.set(keyId, attempt);
    if (!opts?.skipPersist) {
      void firestoreRepo.saveAttemptAtomic(attempt).catch((e) => console.error("[firestore] saveAttempt:", e.message));
    }

    return {
      attempt,
      tally: this.getTallyForAssessment(bucket, asmt, answerKey),
    };
  }

  /** Roll back an in-memory attempt if awaiting durable Firestore persistence fails transiently. */
  rollbackAttempt(classroomId: string, assessmentId: string, uid: string): void {
    const bucket = this.classrooms.get(classroomId);
    if (!bucket) return;
    bucket.attempts.delete(`${assessmentId}:${uid}`);
  }

  private getTallyForAssessment(
    bucket: ClassroomBucket,
    asmt: PublicAssessment,
    key: ServerAnswerKey
  ): AssessmentTally {
    const attempts = [...bucket.attempts.values()].filter((a) => a.assessmentId === asmt.assessmentId);
    return computeAssessmentTally(asmt, key, attempts);
  }

  getAssessmentTally(classroomId: string, assessmentId: string): AssessmentTally | null {
    const bucket = this.classrooms.get(classroomId);
    if (!bucket) return null;
    const asmt = bucket.assessments.get(assessmentId);
    const key = bucket.answerKeys.get(assessmentId);
    if (!asmt || !key) return null;
    return this.getTallyForAssessment(bucket, asmt, key);
  }

  saveCorrection(corr: CorrectiveExplanation): CorrectiveExplanation {
    const bucket = this.classrooms.get(corr.classroomId);
    if (!bucket) throw new Error("Classroom not found.");
    if (bucket.summary.status !== "active") {
      throw Object.assign(new Error("Classroom is closed."), { status: 409 });
    }
    bucket.corrections.set(corr.correctionId, corr);
    void firestoreRepo.saveCorrection(corr).catch((e) => console.error("[firestore] saveCorrection:", e.message));
    return corr;
  }

  transitionCorrection(
    classroomId: string,
    teacherUid: string,
    correctionId: string,
    target: "APPROVED" | "PUBLISHED",
    editedText?: { en: string; ta: string; hi: string }
  ): CorrectiveExplanation {
    const bucket = this.requireTeacherOwner(classroomId, teacherUid);
    if (bucket.summary.status !== "active") {
      throw Object.assign(new Error("Classroom is closed."), { status: 409 });
    }
    const corr = bucket.corrections.get(correctionId);
    if (!corr) throw Object.assign(new Error("Correction not found."), { status: 404 });
    if (!canTransitionApproval(corr.status, target)) {
      throw Object.assign(new Error(`Invalid state transition ${corr.status} → ${target}`), { status: 409 });
    }
    if (editedText) corr.text = editedText;
    corr.status = target;
    corr.updatedAt = nowIso();
    if (target === "APPROVED") corr.approvedAt = corr.updatedAt;
    if (target === "PUBLISHED") {
      corr.approvedAt = corr.approvedAt ?? corr.updatedAt;
      corr.publishedAt = corr.updatedAt;
    }
    void firestoreRepo.saveCorrection(corr).catch((e) => console.error("[firestore] transitionCorrection:", e.message));
    return corr;
  }

  recordHydrogenCall(classroomId: string, estimatedUsd = 0.04): void {
    const bucket = this.classrooms.get(classroomId);
    if (!bucket) return;
    bucket.metrics.hydrogenCallsUsed++;
    bucket.metrics.estimatedHydrogenCostUsd =
      Math.round((bucket.metrics.estimatedHydrogenCostUsd + estimatedUsd) * 10000) / 10000;
    bucket.metrics.estimatedTotalCostUsd =
      Math.round((bucket.metrics.estimatedLiveCostUsd + bucket.metrics.estimatedHydrogenCostUsd) * 10000) / 10000;
    bucket.metrics.updatedAt = nowIso();
  }

  assertHydrogenBudget(classroomId: string): void {
    const bucket = this.classrooms.get(classroomId);
    if (!bucket) throw Object.assign(new Error("Classroom not found."), { status: 404 });
    if (bucket.summary.status !== "active") {
      throw Object.assign(new Error("Classroom is closed."), { status: 409 });
    }
    if (bucket.metrics.hydrogenCallsUsed >= bucket.summary.limits.maxHydrogenCallsPerRoom) {
      throw Object.assign(new Error("Classroom AI generation budget reached."), { status: 429 });
    }
  }

  /** Atomically reserves 1 Hydrogen budget slot BEFORE async API call to eliminate TOCTOU races. */
  reserveHydrogenBudget(classroomId: string, estimatedUsd = 0.04): void {
    this.assertHydrogenBudget(classroomId);
    this.recordHydrogenCall(classroomId, estimatedUsd);
  }

  updateLiveMetrics(
    classroomId: string,
    patch: Partial<
      Pick<
        LiveMetricsSnapshot,
        | "upstreamGeminiSessions"
        | "activeUpstreamLanguages"
        | "teacherAudioState"
        | "audioSubscribers"
        | "captionSubscribers"
        | "liveStartedAt"
        | "lastReconnectAt"
      >
    > & { latencyMs?: { lang: TargetTranslateLanguage; ms: number }; addLiveCostUsd?: number }
  ): LiveMetricsSnapshot | null {
    const bucket = this.classrooms.get(classroomId);
    if (!bucket) return null;
    if (patch.upstreamGeminiSessions !== undefined) bucket.metrics.upstreamGeminiSessions = patch.upstreamGeminiSessions;
    if (patch.activeUpstreamLanguages !== undefined) bucket.metrics.activeUpstreamLanguages = patch.activeUpstreamLanguages;
    if (patch.teacherAudioState !== undefined) bucket.metrics.teacherAudioState = patch.teacherAudioState;
    if (patch.audioSubscribers !== undefined) bucket.metrics.audioSubscribers = patch.audioSubscribers;
    if (patch.captionSubscribers !== undefined) bucket.metrics.captionSubscribers = patch.captionSubscribers;
    if (patch.liveStartedAt !== undefined) bucket.metrics.liveStartedAt = patch.liveStartedAt;
    if (patch.lastReconnectAt !== undefined) bucket.metrics.lastReconnectAt = patch.lastReconnectAt;
    if (patch.latencyMs && bucket.metrics.firstTranslatedAudioLatencyMs[patch.latencyMs.lang] === null) {
      bucket.metrics.firstTranslatedAudioLatencyMs[patch.latencyMs.lang] = patch.latencyMs.ms;
    }
    if (patch.addLiveCostUsd) {
      bucket.metrics.estimatedLiveCostUsd =
        Math.round((bucket.metrics.estimatedLiveCostUsd + patch.addLiveCostUsd) * 10000) / 10000;
      bucket.metrics.estimatedTotalCostUsd =
        Math.round((bucket.metrics.estimatedLiveCostUsd + bucket.metrics.estimatedHydrogenCostUsd) * 10000) / 10000;
    }
    bucket.metrics.updatedAt = nowIso();
    return bucket.metrics;
  }

  private recomputeMemberMetrics(bucket: ClassroomBucket): void {
    const learners = [...bucket.members.values()].filter((m) => m.role === "learner");
    const counts: Record<LanguageCode, number> = { ta: 0, hi: 0, en: 0 };
    let connected = 0;
    for (const l of learners) {
      counts[l.preferredLang]++;
      if (l.connected) connected++;
    }
    bucket.metrics.totalLearners = learners.length;
    bucket.metrics.connectedLearners = connected;
    bucket.metrics.countsByLanguage = counts;
    bucket.metrics.updatedAt = nowIso();
  }

  computeVerificationReports(classroomId: string, forLearner = false): MatchedVerificationReport[] {
    const bucket = this.classrooms.get(classroomId);
    if (!bucket) return [];
    const concepts = new Set<string>();
    for (const a of bucket.assessments.values()) {
      if (forLearner && a.status !== "PUBLISHED") continue;
      concepts.add(a.conceptTag.trim().toLowerCase());
    }

    const reports: MatchedVerificationReport[] = [];
    for (const normTag of concepts) {
      const list = [...bucket.assessments.values()].filter(
        (a) => a.conceptTag.trim().toLowerCase() === normTag
      );
      // Prefer latest PUBLISHED assessment per phase so discarded DRAFTs never break verification reports
      const pickLatest = (phase: "initial" | "followup") => {
        const published = list.filter((a) => a.phase === phase && a.status === "PUBLISHED");
        if (published.length > 0) return published[published.length - 1];
        if (forLearner) return null;
        const anyPhase = list.filter((a) => a.phase === phase);
        return anyPhase.length > 0 ? anyPhase[anyPhase.length - 1] : null;
      };
      const initial = pickLatest("initial");
      const followup = pickLatest("followup");
      const conceptTag = initial?.conceptTag ?? followup?.conceptTag ?? normTag;

      const initAttempts = initial
        ? [...bucket.attempts.values()].filter((x) => x.assessmentId === initial.assessmentId)
        : [];
      const followAttempts = followup
        ? [...bucket.attempts.values()].filter((x) => x.assessmentId === followup.assessmentId)
        : [];
      const initKey = initial ? bucket.answerKeys.get(initial.assessmentId) ?? null : null;
      const initTally = initial && initKey ? computeAssessmentTally(initial, initKey, initAttempts) : null;
      const approvedCorrection =
        [...bucket.corrections.values()].find(
          (c) => c.conceptTag.trim().toLowerCase() === normTag && c.status === "PUBLISHED"
        ) ?? null;

      // P0 SECURITY BOUNDARY: Never leak server-only answer-key misconceptions or live wrong options to learners
      if (forLearner && (!approvedCorrection || !followup)) {
        continue;
      }

      const rawReport = computeMatchedVerification(
        conceptTag,
        initial,
        followup,
        initAttempts,
        followAttempts,
        initTally,
        forLearner ? null : initKey,
        approvedCorrection
      );

      reports.push(
        forLearner
          ? {
              ...rawReport,
              mostCommonWrongOption: approvedCorrection?.observedWrongOption ?? null,
              mostCommonMisconception: approvedCorrection?.misconceptionSummary ?? null,
            }
          : rawReport
      );
    }
    return reports;
  }

  buildStatePayload(classroomId: string, uid: string, authRole?: Role): ClassroomStatePayload {
    const { bucket, member } = this.requireMember(classroomId, uid);
    // SEC-01: downgrade immediately if current verified auth role is no longer teacher
    const isTeacher = member.role === "teacher" && (authRole === undefined || authRole === "teacher");

    const materials: LessonMaterialMeta[] = [...bucket.materials.values()].map((m) => ({
      materialId: m.materialId,
      classroomId: m.classroomId,
      kind: m.kind,
      title: m.title,
      mimeType: m.mimeType,
      byteSize: m.byteSize,
      pageCount: m.pageCount,
      selectedPages: m.selectedPages,
      previewText: m.previewText,
      snapshotUrl: m.snapshotUrl,
      createdAt: m.createdAt,
      expiresAt: m.expiresAt,
    }));

    const explanations = [...bucket.explanations.values()].filter((e) =>
      isTeacher ? true : e.status === "PUBLISHED"
    );
    const assessments = [...bucket.assessments.values()].filter((a) =>
      isTeacher ? true : a.status === "PUBLISHED"
    );
    const corrections = [...bucket.corrections.values()].filter((c) =>
      isTeacher ? true : c.status === "PUBLISHED"
    );

    const myAttempts: ClassroomStatePayload["myAttempts"] = {};
    for (const a of bucket.attempts.values()) {
      if (a.uid === uid) {
        // P0/P1 SECURITY: Never leak isCorrect to learners during live assessment
        myAttempts[a.assessmentId] = isTeacher
          ? {
              selectedOptionId: a.selectedOptionId,
              isCorrect: a.isCorrect,
              submittedAt: a.submittedAt,
            }
          : {
              selectedOptionId: a.selectedOptionId,
              submittedAt: a.submittedAt,
            };
      }
    }

    const payload: ClassroomStatePayload = {
      classroom: bucket.summary,
      me: member,
      members: isTeacher ? [...bucket.members.values()] : [member],
      materials,
      explanations,
      assessments,
      corrections,
      metrics: isTeacher ? bucket.metrics : toPublicLearnerMetrics(bucket.metrics),
      myAttempts,
      verificationReports: this.computeVerificationReports(classroomId, !isTeacher),
    };

    if (isTeacher) {
      const tallies: Record<string, AssessmentTally> = {};
      const answerKeys: Record<string, ServerAnswerKey> = {};
      for (const asmt of bucket.assessments.values()) {
        const key = bucket.answerKeys.get(asmt.assessmentId);
        if (key) {
          tallies[asmt.assessmentId] = this.getTallyForAssessment(bucket, asmt, key);
          answerKeys[asmt.assessmentId] = key;
        }
      }
      payload.tallies = tallies;
      payload.answerKeys = answerKeys;
      payload.participation = computeParticipationSummary({
        classroomStatus: bucket.summary.status,
        members: [...bucket.members.values()],
        assessments: [...bucket.assessments.values()],
        attempts: [...bucket.attempts.values()],
        verificationReports: payload.verificationReports,
      });
    }

    return payload;
  }

  async hydrateFromFirestore(): Promise<number> {
    if (!firestoreRepo.isEnabled()) return 0;
    const rows = await firestoreRepo.loadActiveClassrooms();
    for (const row of rows) {
      const bucket: ClassroomBucket = {
        summary: row.summary,
        invites: new Map(
          row.invites.map((i) => [
            i.inviteId,
            {
              ...i,
              redeemedBy: new Set(i.redeemedBy ?? []),
            },
          ])
        ),
        members: new Map(row.members.map((m) => [m.uid, { ...m, connected: false }])),
        // Ephemeral uploaded media stays strictly in memory and is NOT persisted to Firestore
        materials: new Map(),
        explanations: new Map(row.explanations.map((e) => [e.explanationId, e])),
        assessments: new Map(row.assessments.map((a) => [a.assessmentId, a])),
        answerKeys: new Map(row.answerKeys.map((k) => [k.assessmentId, k])),
        attempts: new Map(row.attempts.map((a) => [`${a.assessmentId}:${a.uid}`, a])),
        corrections: new Map(row.corrections.map((c) => [c.correctionId, c])),
        metrics: emptyMetrics(row.summary.classroomId),
      };
      this.recomputeMemberMetrics(bucket);
      this.classrooms.set(row.summary.classroomId, bucket);
    }
    return rows.length;
  }

  purgeExpiredMaterials(): number {
    const now = Date.now();
    let purged = 0;
    for (const bucket of this.classrooms.values()) {
      for (const [id, mat] of bucket.materials.entries()) {
        if (now > Date.parse(mat.expiresAt)) {
          const freed = mat.buffer?.length ?? Buffer.byteLength(mat.textContent ?? "", "utf8");
          this.totalRetainedBytes = Math.max(0, this.totalRetainedBytes - freed);
          mat.buffer = undefined;
          mat.textContent = undefined;
          bucket.materials.delete(id);
          purged++;
        }
      }
    }
    return purged;
  }
}

export const store = new ClassroomStore();
