import crypto from "node:crypto";
import { Router } from "express";
import {
  CreateClassroomSchema,
  CreateInviteSchema,
  JoinClassroomSchema,
  UpdatePointerSchema,
  UpdatePreferenceSchema,
} from "../../shared/schemas.js";
import {
  createRateLimiter,
  isAllowedTeacherEmail,
  issueLocalSessionToken,
  issueSignedSessionToken,
  requireAuth,
  requireRole,
  revokeSignedToken,
  timingSafeEqualStr,
  verifyAuthTokenAsync,
} from "../auth.js";
import { config } from "../config.js";
import { store } from "../store.js";
import type { ClassroomSocketHub } from "../socket.js";

export function createClassroomRouter(hub: ClassroomSocketHub): Router {
  const router = Router();

  // Strictly non-production dev auth bootstrap (disabled when NODE_ENV=production)
  router.post("/auth/dev-teacher", (req, res) => {
    if (!config.allowDevAuth) {
      res.status(403).json({ error: "Dev auth is disabled in production." });
      return;
    }
    const email = String(req.body?.email ?? "").trim().toLowerCase();
    const displayName = String(req.body?.displayName ?? "Educator").trim().slice(0, 60);
    if (!email || !isAllowedTeacherEmail(email)) {
      res.status(403).json({ error: "Teacher email is not on the allowlist." });
      return;
    }
    const uid = `t_${crypto.createHash("sha256").update(email).digest("hex").slice(0, 12)}`;
    const token = issueLocalSessionToken({ uid, role: "teacher", displayName, email });
    res.json({ token, session: { uid, role: "teacher", displayName, email, provider: "dev-local" } });
  });

  // Production Firebase Google Sign-In verification (Admin SDK + teacher allowlist)
  router.post("/auth/firebase-teacher", async (req, res) => {
    const idToken = String(req.body?.idToken ?? "").trim();
    if (!idToken) {
      res.status(400).json({ error: "Firebase idToken is required." });
      return;
    }
    const session = await verifyAuthTokenAsync(idToken);
    if (!session || session.provider !== "firebase") {
      res.status(401).json({ error: "Invalid or expired Firebase ID token." });
      return;
    }
    if (session.role !== "teacher") {
      res.status(403).json({ error: "Google account is not on the allowlisted teacher emails." });
      return;
    }
    res.json({ token: idToken, session });
  });

  // Secure production teacher contingency ONLY when Secret Manager TEACHER_ACCESS_PASSPHRASE is set
  // (used solely if organizer workshop project cannot initialize Firebase Auth Console providers).
  const authLimiter = createRateLimiter(10, 15 * 60_000);
  router.post("/auth/teacher-passphrase", authLimiter, (req, res) => {
    if (!config.teacherAccessPassphrase) {
      res.status(404).json({ error: "Passphrase authentication is not enabled." });
      return;
    }
    const email = String(req.body?.email ?? "").trim().toLowerCase();
    const displayName = String(req.body?.displayName ?? "Educator").trim().slice(0, 60);
    const passphrase = String(req.body?.passphrase ?? "");
    if (!email || !isAllowedTeacherEmail(email)) {
      res.status(403).json({ error: "Teacher email is not on the allowlist." });
      return;
    }
    if (!passphrase || !timingSafeEqualStr(passphrase, config.teacherAccessPassphrase)) {
      res.status(401).json({ error: "Invalid educator access passphrase." });
      return;
    }
    const uid = `t_${crypto.createHash("sha256").update(email).digest("hex").slice(0, 12)}`;
    const token = issueSignedSessionToken(
      { uid, role: "teacher", displayName, email },
      "passphrase-contingency",
      4 * 3600
    );
    res.json({
      token,
      session: { uid, role: "teacher", displayName, email, provider: "passphrase-contingency" },
    });
  });

  // Immediate server-side revocation for signed session tokens (vsp_ / vsl_)
  router.post("/auth/logout", requireAuth, (req, res) => {
    const revoked = revokeSignedToken(req.headers.authorization);
    res.json({ ok: true, revoked });
  });

  // Public preview of a classroom title for invite join screen (zero private data; rate-limited)
  const previewLimiter = createRateLimiter(30, 60_000);
  const joinLimiter = createRateLimiter(20, 60_000);
  router.get("/classrooms/:id/preview", previewLimiter, (req, res) => {
    const preview = store.getActivePublicPreview(String(req.params.id));
    if (!preview) {
      res.status(404).json({ error: "Classroom not found." });
      return;
    }
    res.json(preview);
  });

  // Create classroom (teacher only)
  router.post("/classrooms", requireAuth, requireRole("teacher"), (req, res) => {
    try {
      const parsed = CreateClassroomSchema.parse(req.body);
      const summary = store.createClassroom({
        teacherUid: req.auth!.uid,
        teacherName: req.auth!.displayName,
        title: parsed.title,
        subject: parsed.subject,
      });
      res.status(201).json(summary);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "Could not create classroom." });
    }
  });

  // List teacher's classrooms
  router.get("/classrooms", requireAuth, requireRole("teacher"), (req, res) => {
    res.json({ classrooms: store.listClassroomsForTeacher(req.auth!.uid) });
  });

  // Close classroom, clear room timers & purge transient materials
  router.post("/classrooms/:id/close", requireAuth, requireRole("teacher"), async (req, res) => {
    try {
      const summary = store.closeClassroom(String(req.params.id), req.auth!.uid);
      hub.clearRoomTimers(summary.classroomId);
      await hub.liveManager.closeAllForRoom(summary.classroomId);
      res.json(summary);
    } catch (err: unknown) {
      const e = err as { status?: number; message?: string };
      res.status(e.status ?? 400).json({ error: e.message ?? "Could not close classroom." });
    }
  });

  // Generate expiring invite link/token (raw token returned ONCE)
  router.post("/classrooms/:id/invites", requireAuth, requireRole("teacher"), (req, res) => {
    try {
      const parsed = CreateInviteSchema.parse(req.body ?? {});
      const { invite, rawToken } = store.createInvite(
        String(req.params.id),
        req.auth!.uid,
        parsed.expiresInMinutes,
        parsed.maxUses
      );
      res.status(201).json({ invite, rawToken });
    } catch (err: unknown) {
      const e = err as { status?: number; message?: string };
      res.status(e.status ?? 400).json({ error: e.message ?? "Could not create invite." });
    }
  });

  router.get("/classrooms/:id/invites", requireAuth, requireRole("teacher"), (req, res) => {
    try {
      const invites = store.listInvites(String(req.params.id), req.auth!.uid);
      res.json({ invites });
    } catch (err: unknown) {
      const e = err as { status?: number; message?: string };
      res.status(e.status ?? 403).json({ error: e.message ?? "Forbidden." });
    }
  });

  router.post("/classrooms/:id/invites/:inviteId/revoke", requireAuth, requireRole("teacher"), (req, res) => {
    try {
      const invite = store.revokeInvite(
        String(req.params.id),
        req.auth!.uid,
        String(req.params.inviteId)
      );
      res.json({ invite });
    } catch (err: unknown) {
      const e = err as { status?: number; message?: string };
      res.status(e.status ?? 400).json({ error: e.message ?? "Could not revoke invite." });
    }
  });

  // Learner joins using valid expiring invite token.
  // Production: prefers verified Firebase ID token if provided; otherwise issues a signed expiring
  // invite-gated learner session token (vsp_) ONLY after SHA-256 invite validation succeeds.
  router.post("/classrooms/:id/join", joinLimiter, async (req, res) => {
    try {
      const parsed = JoinClassroomSchema.parse(req.body);
      const authHeader = req.headers.authorization;
      const existingSession = authHeader ? await verifyAuthTokenAsync(authHeader) : null;
      const uid = existingSession?.uid ?? `l_${crypto.randomBytes(6).toString("hex")}`;

      const member = store.redeemInvite({
        classroomId: String(req.params.id),
        rawToken: parsed.inviteToken,
        uid,
        displayName: parsed.displayName,
        preferredLang: parsed.preferredLang,
        captionsOnly: parsed.captionsOnly,
      });

      const sessionToken =
        existingSession && authHeader
          ? authHeader.replace(/^Bearer\s+/i, "").trim()
          : config.allowDevAuth
            ? issueLocalSessionToken({ uid, role: "learner", displayName: member.displayName })
            : issueSignedSessionToken({ uid, role: "learner", displayName: member.displayName }, "invite-token", 2 * 3600);

      const provider = existingSession?.provider ?? (config.allowDevAuth ? "dev-local" : "invite-token");
      hub.emitMetrics(String(req.params.id));
      res.status(201).json({
        token: sessionToken,
        session: { uid, role: "learner", displayName: member.displayName, provider },
        member,
      });
    } catch (err: unknown) {
      const e = err as { status?: number; message?: string };
      res.status(e.status ?? 400).json({ error: e.message ?? "Could not join classroom." });
    }
  });

  // Full state hydration (strictly scoped by role — zero DRAFT or answerKeys for learners)
  router.get("/classrooms/:id/state", requireAuth, (req, res) => {
    try {
      const state = store.buildStatePayload(String(req.params.id), req.auth!.uid, req.auth!.role);
      res.json(state);
    } catch (err: unknown) {
      const e = err as { status?: number; message?: string };
      res.status(e.status ?? 403).json({ error: e.message ?? "Forbidden." });
    }
  });

  // Learner language / captions-only preference update
  router.post("/classrooms/:id/preference", requireAuth, (req, res) => {
    try {
      const parsed = UpdatePreferenceSchema.parse(req.body);
      const member = store.updateMemberPreference(
        String(req.params.id),
        req.auth!.uid,
        parsed.preferredLang,
        parsed.captionsOnly
      );
      hub.emitMetrics(String(req.params.id));
      res.json({ member });
    } catch (err: unknown) {
      const e = err as { status?: number; message?: string };
      res.status(e.status ?? 400).json({ error: e.message ?? "Could not update preference." });
    }
  });

  // Synchronized lesson canvas pointer (teacher only)
  router.post("/classrooms/:id/pointer", requireAuth, requireRole("teacher"), (req, res) => {
    try {
      const parsed = UpdatePointerSchema.parse(req.body);
      const pointer = store.updatePointer(
        String(req.params.id),
        req.auth!.uid,
        parsed.materialId,
        parsed.pageNumber
      );
      hub.emitPointer(String(req.params.id), pointer);
      res.json({ pointer });
    } catch (err: unknown) {
      const e = err as { status?: number; message?: string };
      res.status(e.status ?? 400).json({ error: e.message ?? "Could not update pointer." });
    }
  });

  return router;
}
