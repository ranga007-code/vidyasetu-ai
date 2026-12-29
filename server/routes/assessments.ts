import { Router } from "express";
import {
  ApprovalTransitionSchema,
  GenerateAssessmentSchema,
  SubmitAnswerSchema,
} from "../../shared/schemas.js";
import { createRateLimiter, requireAuth, requireRole } from "../auth.js";
import { store } from "../store.js";
import { firestoreRepo } from "../persistence.js";
import { generateAssessmentDraft, generateCorrectionDraft } from "../ai/hydrogen.js";
import type { ClassroomSocketHub } from "../socket.js";

export function createAssessmentsRouter(hub: ClassroomSocketHub): Router {
  const router = Router();
  const aiLimiter = createRateLimiter(12, 60_000);

  // Generate Q1 (initial) or Q2 (fresh followup) DRAFT assessment via Gemini 4 Hydrogen
  router.post(
    "/classrooms/:id/assessments/generate",
    requireAuth,
    requireRole("teacher"),
    aiLimiter,
    async (req, res) => {
      try {
        const classroomId = String(req.params.id);
        store.requireTeacherOwner(classroomId, req.auth!.uid, req.auth!.role);

        const parsed = GenerateAssessmentSchema.parse(req.body);
        const material = store.getMaterial(classroomId, parsed.materialId);
        if (!material) {
          res.status(404).json({ error: "Lesson material not found." });
          return;
        }
        store.reserveHydrogenBudget(classroomId, 0.04);

        const { assessment, answerKey } = await generateAssessmentDraft({
          classroomId,
          material,
          phase: parsed.phase,
          conceptTag: parsed.conceptTag,
          priorQuestionId: parsed.priorQuestionId,
          priorStemEn: parsed.priorStemEn,
          observedMisconception: parsed.observedMisconception,
        });

        store.saveAssessment(assessment, answerKey);
        hub.emitMetrics(classroomId);

        res.status(201).json({ assessment, answerKey });
      } catch (err: unknown) {
        const e = err as { status?: number; message?: string };
        res.status(e.status ?? 500).json({ error: e.message ?? "Assessment generation failed." });
      }
    }
  );

  // Teacher approves/publishes assessment (answer key stays strictly server-side for learners)
  router.post(
    "/classrooms/:id/assessments/:aid/status",
    requireAuth,
    requireRole("teacher"),
    (req, res) => {
      try {
        const classroomId = String(req.params.id);
        const parsed = ApprovalTransitionSchema.parse(req.body);
        const updated = store.transitionAssessment(
          classroomId,
          req.auth!.uid,
          String(req.params.aid),
          parsed.status
        );
        if (updated.status === "PUBLISHED") {
          // NEVER attach answerKey when broadcasting to learners
          hub.emitPublished(classroomId, "assessment", updated);
        }
        res.json({ assessment: updated });
      } catch (err: unknown) {
        const e = err as { status?: number; message?: string };
        res.status(e.status ?? 400).json({ error: e.message ?? "Status update failed." });
      }
    }
  );

  // Learner submits closed-set MCQ answer (canonical optionId A/B/C/D; deterministic server scoring)
  router.post(
    "/classrooms/:id/assessments/:aid/submit",
    requireAuth,
    requireRole("learner"),
    async (req, res) => {
      try {
        const classroomId = String(req.params.id);
        const parsed = SubmitAnswerSchema.parse(req.body);
        const { attempt, tally } = store.submitAnswer(
          {
            classroomId,
            assessmentId: String(req.params.aid),
            uid: req.auth!.uid,
            questionId: parsed.questionId,
            selectedOptionId: parsed.selectedOptionId,
          },
          { skipPersist: true }
        );

        // Await atomic Firestore write before returning 201 so crashes/failures cannot silently lose attempts
        try {
          await firestoreRepo.saveAttemptAtomic(attempt);
        } catch (persistErr: unknown) {
          const pe = persistErr as { code?: number | string; message?: string };
          if (pe.code === 6 || /ALREADY_EXISTS/i.test(pe.message ?? "")) {
            res.status(409).json({ error: "Duplicate submission rejected." });
            return;
          }
          store.rollbackAttempt(classroomId, String(req.params.aid), req.auth!.uid);
          throw Object.assign(new Error("Could not persist submission. Please retry."), { status: 503 });
        }

        // Push updated tally strictly to the teacher room
        hub.emitTallyToTeacher(classroomId, tally);

        // Return confirmation to learner (never expose peers' attempts or answer keys for other questions)
        res.status(201).json({
          attempt: {
            assessmentId: attempt.assessmentId,
            questionId: attempt.questionId,
            selectedOptionId: attempt.selectedOptionId,
            submittedAt: attempt.submittedAt,
          },
        });
      } catch (err: unknown) {
        const e = err as { status?: number; message?: string };
        res.status(e.status ?? 400).json({ error: e.message ?? "Submission rejected." });
      }
    }
  );

  // Teacher requests AI-drafted corrective explanation grounded in OBSERVED wrong responses
  router.post(
    "/classrooms/:id/assessments/:aid/correction",
    requireAuth,
    requireRole("teacher"),
    aiLimiter,
    async (req, res) => {
      try {
        const classroomId = String(req.params.id);
        const bucket = store.requireTeacherOwner(classroomId, req.auth!.uid, req.auth!.role);

        const assessmentId = String(req.params.aid);
        const assessment = bucket.assessments.get(assessmentId);
        const answerKey = bucket.answerKeys.get(assessmentId);
        if (!assessment || !answerKey) {
          res.status(404).json({ error: "Assessment not found." });
          return;
        }
        const material = store.getMaterial(classroomId, assessment.materialId);
        if (!material) {
          res.status(404).json({ error: "Source material no longer available in memory." });
          return;
        }
        const tally = store.getAssessmentTally(classroomId, assessmentId);
        if (!tally || tally.totalSubmissions === 0) {
          res.status(400).json({ error: "Wait for at least one learner submission before drafting a correction." });
          return;
        }
        store.reserveHydrogenBudget(classroomId, 0.04);

        const draft = await generateCorrectionDraft({
          classroomId,
          material,
          assessment,
          answerKey,
          tally,
        });
        store.saveCorrection(draft);
        hub.emitMetrics(classroomId);
        res.status(201).json({ correction: draft, tally });
      } catch (err: unknown) {
        const e = err as { status?: number; message?: string };
        res.status(e.status ?? 500).json({ error: e.message ?? "Correction draft failed." });
      }
    }
  );

  // Teacher approves/publishes corrective explanation (DRAFT → APPROVED → PUBLISHED)
  router.post(
    "/classrooms/:id/corrections/:cid/status",
    requireAuth,
    requireRole("teacher"),
    (req, res) => {
      try {
        const classroomId = String(req.params.id);
        const parsed = ApprovalTransitionSchema.parse(req.body);
        const updated = store.transitionCorrection(
          classroomId,
          req.auth!.uid,
          String(req.params.cid),
          parsed.status,
          parsed.editedText
        );
        if (updated.status === "PUBLISHED") {
          hub.emitPublished(classroomId, "correction", updated);
        }
        res.json({ correction: updated });
      } catch (err: unknown) {
        const e = err as { status?: number; message?: string };
        res.status(e.status ?? 400).json({ error: e.message ?? "Correction status update failed." });
      }
    }
  );

  // Matched-cohort verification report (strictly U_initial ∩ U_followup; learner view sanitized)
  router.get("/classrooms/:id/verification", requireAuth, (req, res) => {
    try {
      const classroomId = String(req.params.id);
      const { member } = store.requireMember(classroomId, req.auth!.uid);
      const isActiveTeacher = member.role === "teacher" && req.auth!.role === "teacher";
      res.json({ reports: store.computeVerificationReports(classroomId, !isActiveTeacher) });
    } catch (err: unknown) {
      const e = err as { status?: number; message?: string };
      res.status(e.status ?? 403).json({ error: e.message ?? "Forbidden." });
    }
  });

  return router;
}
