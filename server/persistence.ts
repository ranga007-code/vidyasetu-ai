import type {
  ClassroomSummary,
  CorrectiveExplanation,
  LearnerAttempt,
  LocalizedExplanation,
  MatchedVerificationReport,
  PublicAssessment,
  RoomMemberSummary,
  ServerAnswerKey,
} from "../shared/contracts.js";
import { config } from "./config.js";
import { getFirestoreDb } from "./firebase.js";

export interface PersistedInviteDoc {
  inviteId: string;
  classroomId: string;
  tokenHash: string;
  expiresAt: string;
  maxUses: number;
  usedCount: number;
  revoked: boolean;
  createdAt: string;
  redeemedBy: string[];
}

/**
 * Firestore Persistence Adapter (Native DB in asia-south1).
 * - Strictly control & assessment state ONLY (NO live raw audio, NO uploaded PDF/image buffers).
 * - Server-only answer keys isolated in top-level `assessmentAnswerKeys/{assessmentId}`.
 * - All direct client reads/writes denied via `firestore.rules` (`allow read, write: if false;`).
 */
export const firestoreRepo = {
  isEnabled: () => config.useFirestore,

  async saveClassroom(summary: ClassroomSummary): Promise<void> {
    if (!config.useFirestore) return;
    await getFirestoreDb().collection("classrooms").doc(summary.classroomId).set(summary, { merge: true });
  },

  async saveInvite(invite: PersistedInviteDoc): Promise<void> {
    if (!config.useFirestore) return;
    await getFirestoreDb()
      .collection("classrooms")
      .doc(invite.classroomId)
      .collection("invites")
      .doc(invite.inviteId)
      .set(invite, { merge: true });
  },

  async saveMember(classroomId: string, member: RoomMemberSummary): Promise<void> {
    if (!config.useFirestore) return;
    await getFirestoreDb()
      .collection("classrooms")
      .doc(classroomId)
      .collection("members")
      .doc(member.uid)
      .set(member, { merge: true });
  },

  async saveExplanation(exp: LocalizedExplanation): Promise<void> {
    if (!config.useFirestore) return;
    await getFirestoreDb()
      .collection("classrooms")
      .doc(exp.classroomId)
      .collection("explanations")
      .doc(exp.explanationId)
      .set(exp, { merge: true });
  },

  async saveAssessmentWithKey(assessment: PublicAssessment, key: ServerAnswerKey): Promise<void> {
    if (!config.useFirestore) return;
    const db = getFirestoreDb();
    const batch = db.batch();
    batch.set(
      db.collection("classrooms").doc(assessment.classroomId).collection("assessments").doc(assessment.assessmentId),
      assessment,
      { merge: true }
    );
    // Strict server-only top-level isolation for answer keys
    batch.set(db.collection("assessmentAnswerKeys").doc(assessment.assessmentId), key, { merge: true });
    await batch.commit();
  },

  /** Atomic Firestore create() prevents duplicate submissions across concurrent requests/restarts. */
  async saveAttemptAtomic(attempt: LearnerAttempt): Promise<void> {
    if (!config.useFirestore) return;
    const db = getFirestoreDb();
    const ref = db
      .collection("classrooms")
      .doc(attempt.classroomId)
      .collection("attempts")
      .doc(`${attempt.assessmentId}_${attempt.uid}`);
    await ref.create(attempt);
  },

  async saveCorrection(corr: CorrectiveExplanation): Promise<void> {
    if (!config.useFirestore) return;
    await getFirestoreDb()
      .collection("classrooms")
      .doc(corr.classroomId)
      .collection("corrections")
      .doc(corr.correctionId)
      .set(corr, { merge: true });
  },

  async saveVerificationReport(classroomId: string, report: MatchedVerificationReport): Promise<void> {
    if (!config.useFirestore) return;
    await getFirestoreDb()
      .collection("classrooms")
      .doc(classroomId)
      .collection("conceptVerifications")
      .doc(report.conceptTag)
      .set(report, { merge: true });
  },

  async saveRevokedToken(tokenHash: string, expUnixSec: number): Promise<void> {
    if (!config.useFirestore) return;
    await getFirestoreDb()
      .collection("revokedTokens")
      .doc(tokenHash)
      .set({ tokenHash, expUnixSec, revokedAt: new Date().toISOString() });
  },

  async loadRevokedTokens(): Promise<Array<{ tokenHash: string; expUnixSec: number }>> {
    if (!config.useFirestore) return [];
    const nowSec = Math.floor(Date.now() / 1000);
    const snap = await getFirestoreDb()
      .collection("revokedTokens")
      .where("expUnixSec", ">", nowSec)
      .limit(2000)
      .get();
    return snap.docs.map((d) => {
      const data = d.data() as { tokenHash: string; expUnixSec: number };
      return { tokenHash: data.tokenHash, expUnixSec: Number(data.expUnixSec) };
    });
  },

  async loadActiveClassrooms(): Promise<
    Array<{
      summary: ClassroomSummary;
      invites: PersistedInviteDoc[];
      members: RoomMemberSummary[];
      explanations: LocalizedExplanation[];
      assessments: PublicAssessment[];
      answerKeys: ServerAnswerKey[];
      attempts: LearnerAttempt[];
      corrections: CorrectiveExplanation[];
    }>
  > {
    if (!config.useFirestore) return [];
    const db = getFirestoreDb();
    const snap = await db.collection("classrooms").where("status", "==", "active").limit(5).get();
    const results = [];

    for (const doc of snap.docs) {
      const summary = doc.data() as ClassroomSummary;
      const [invites, members, explanations, assessments, attempts, corrections] = await Promise.all([
        doc.ref.collection("invites").get(),
        doc.ref.collection("members").get(),
        doc.ref.collection("explanations").get(),
        doc.ref.collection("assessments").get(),
        doc.ref.collection("attempts").get(),
        doc.ref.collection("corrections").get(),
      ]);

      const assessmentList = assessments.docs.map((d) => d.data() as PublicAssessment);
      const answerKeys: ServerAnswerKey[] = [];
      for (const a of assessmentList) {
        const kDoc = await db.collection("assessmentAnswerKeys").doc(a.assessmentId).get();
        if (kDoc.exists) answerKeys.push(kDoc.data() as ServerAnswerKey);
      }

      results.push({
        summary,
        invites: invites.docs.map((d) => d.data() as PersistedInviteDoc),
        members: members.docs.map((d) => d.data() as RoomMemberSummary),
        explanations: explanations.docs.map((d) => d.data() as LocalizedExplanation),
        assessments: assessmentList,
        answerKeys,
        attempts: attempts.docs.map((d) => d.data() as LearnerAttempt),
        corrections: corrections.docs.map((d) => d.data() as CorrectiveExplanation),
      });
    }
    return results;
  },
};
