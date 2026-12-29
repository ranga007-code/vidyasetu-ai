import multer from "multer";
import { PDFDocument } from "pdf-lib";
import { Router } from "express";
import { ApprovalTransitionSchema, TypedNoteMaterialSchema } from "../../shared/schemas.js";
import { createRateLimiter, requireAuth, requireRole } from "../auth.js";
import { config } from "../config.js";
import { store } from "../store.js";
import { generateLocalizedExplanationDraft } from "../ai/hydrogen.js";
import type { ClassroomSocketHub } from "../socket.js";

const ALLOWED_IMAGE_MIMES = new Set(["image/png", "image/jpeg", "image/webp"]);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: config.limits.maxUploadBytes,
    files: 1,
  },
});

/** Magic-byte verification so spoofed MIME types are rejected immediately. */
function verifyMagicBytes(buf: Buffer, mimeType: string): boolean {
  if (buf.length < 12) return false;
  if (mimeType === "application/pdf") {
    return buf.subarray(0, 5).toString("ascii") === "%PDF-";
  }
  if (mimeType === "image/png") {
    return buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
  }
  if (mimeType === "image/jpeg") {
    return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  }
  if (mimeType === "image/webp") {
    return (
      buf.subarray(0, 4).toString("ascii") === "RIFF" &&
      buf.subarray(8, 12).toString("ascii") === "WEBP"
    );
  }
  return false;
}

/** Proper PDF parser supporting compressed object streams & rejecting malformed/encrypted PDFs. */
async function parsePdfPageCount(buf: Buffer): Promise<number> {
  try {
    const doc = await PDFDocument.load(buf, { ignoreEncryption: false });
    const count = doc.getPageCount();
    if (!Number.isFinite(count) || count < 1) {
      throw new Error("PDF contains no readable pages.");
    }
    return count;
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Invalid PDF";
    throw Object.assign(
      new Error(
        /encrypted/i.test(msg)
          ? "Encrypted/password-protected PDFs are not supported."
          : "Malformed or unreadable PDF document."
      ),
      { status: 400 }
    );
  }
}

export function createMaterialsRouter(hub: ClassroomSocketHub): Router {
  const router = Router();
  const aiLimiter = createRateLimiter(12, 60_000);

  // Pre-upload owner & active-room guard so unauthorized/closed requests never buffer 10 MB in RAM
  const requireActiveOwnerBeforeUpload = (
    req: import("express").Request,
    res: import("express").Response,
    next: import("express").NextFunction
  ) => {
    try {
      const classroomId = String(req.params.id);
      const bucket = store.requireTeacherOwner(classroomId, req.auth!.uid, req.auth!.role);
      if (bucket.summary.status !== "active") {
        res.status(409).json({ error: "Classroom is closed." });
        return;
      }
      next();
    } catch (err: unknown) {
      const e = err as { status?: number; message?: string };
      res.status(e.status ?? 403).json({ error: e.message ?? "Forbidden." });
    }
  };

  // Upload PDF or handwritten image (bounded temp server memory — no GCS)
  router.post(
    "/classrooms/:id/materials/upload",
    requireAuth,
    requireRole("teacher"),
    requireActiveOwnerBeforeUpload,
    upload.single("file"),
    async (req, res) => {
      try {
        const classroomId = String(req.params.id);
        store.requireTeacherOwner(classroomId, req.auth!.uid, req.auth!.role);

        const file = req.file;
        if (!file) {
          res.status(400).json({ error: "No file uploaded." });
          return;
        }
        const title = String(req.body?.title ?? file.originalname ?? "Lesson Material")
          .trim()
          .slice(0, 120);
        const mimeType = file.mimetype;

        if (mimeType !== "application/pdf" && !ALLOWED_IMAGE_MIMES.has(mimeType)) {
          res.status(400).json({ error: "Unsupported file type. Upload PDF, PNG, JPEG, or WebP." });
          return;
        }
        if (!verifyMagicBytes(file.buffer, mimeType)) {
          res.status(400).json({ error: "File signature does not match declared MIME type." });
          return;
        }

        const isPdf = mimeType === "application/pdf";
        const pageCount = isPdf ? await parsePdfPageCount(file.buffer) : 1;
        if (isPdf && pageCount > config.limits.maxPdfPages) {
          res.status(400).json({
            error: `PDF exceeds pilot limit of ${config.limits.maxPdfPages} pages (parsed ${pageCount}).`,
          });
          return;
        }

        // Parse, deduplicate & validate up to 2 selected active pages per Gemini operation
        let selectedPages = [1];
        if (isPdf) {
          const rawPages = String(req.body?.selectedPages ?? "1").trim();
          const parsedPages = rawPages
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean)
            .map((s) => Number(s));
          if (
            parsedPages.length === 0 ||
            parsedPages.some((n) => !Number.isInteger(n) || n < 1 || n > pageCount)
          ) {
            res.status(400).json({
              error: `Invalid selectedPages. Choose 1–${config.limits.maxActivePagesPerOp} page numbers between 1 and ${pageCount}.`,
            });
            return;
          }
          selectedPages = [...new Set(parsedPages)].slice(0, config.limits.maxActivePagesPerOp);
        }

        const stored = store.storeMaterial(classroomId, req.auth!.uid, {
          kind: isPdf ? "pdf" : "image",
          title,
          mimeType,
          byteSize: file.buffer.length,
          pageCount,
          selectedPages,
          buffer: file.buffer,
        });

        hub.emitPointer(classroomId, store.requireTeacherOwner(classroomId, req.auth!.uid, req.auth!.role).summary.activePointer);

        res.status(201).json({
          material: {
            materialId: stored.materialId,
            classroomId: stored.classroomId,
            kind: stored.kind,
            title: stored.title,
            mimeType: stored.mimeType,
            byteSize: stored.byteSize,
            pageCount: stored.pageCount,
            selectedPages: stored.selectedPages,
            snapshotUrl: stored.snapshotUrl,
            createdAt: stored.createdAt,
            expiresAt: stored.expiresAt,
          },
        });
      } catch (err: unknown) {
        const e = err as { status?: number; message?: string };
        res.status(e.status ?? 400).json({ error: e.message ?? "Upload failed." });
      }
    }
  );

  // Add typed lesson notes
  router.post("/classrooms/:id/materials/text", requireAuth, requireRole("teacher"), (req, res) => {
    try {
      const classroomId = String(req.params.id);
      const parsed = TypedNoteMaterialSchema.parse(req.body);
      const stored = store.storeMaterial(classroomId, req.auth!.uid, {
        kind: "text",
        title: parsed.title,
        mimeType: "text/plain",
        byteSize: Buffer.byteLength(parsed.content, "utf8"),
        pageCount: 1,
        selectedPages: [1],
        previewText: parsed.content.slice(0, 600),
        textContent: parsed.content,
      });

      hub.emitPointer(classroomId, store.requireTeacherOwner(classroomId, req.auth!.uid).summary.activePointer);
      res.status(201).json({
        material: {
          materialId: stored.materialId,
          classroomId: stored.classroomId,
          kind: stored.kind,
          title: stored.title,
          mimeType: stored.mimeType,
          byteSize: stored.byteSize,
          pageCount: stored.pageCount,
          selectedPages: stored.selectedPages,
          previewText: stored.previewText,
          createdAt: stored.createdAt,
          expiresAt: stored.expiresAt,
        },
      });
    } catch (err: unknown) {
      const e = err as { status?: number; message?: string };
      res.status(e.status ?? 400).json({ error: e.message ?? "Could not save typed notes." });
    }
  });

  // Authorized image snapshot proxy (never publicly exposed)
  router.get("/classrooms/:id/materials/:mid/snapshot", requireAuth, (req, res) => {
    try {
      const classroomId = String(req.params.id);
      store.requireMember(classroomId, req.auth!.uid);
      const mat = store.getMaterial(classroomId, String(req.params.mid));
      if (!mat || !mat.buffer || mat.kind !== "image") {
        res.status(404).json({ error: "Snapshot not found." });
        return;
      }
      res.setHeader("Content-Type", mat.mimeType);
      res.setHeader("Cache-Control", "no-store");
      res.send(mat.buffer);
    } catch (err: unknown) {
      const e = err as { status?: number; message?: string };
      res.status(e.status ?? 403).json({ error: e.message ?? "Forbidden." });
    }
  });

  // Generate DRAFT trilingual localized explanation via Gemini 4 Hydrogen
  router.post(
    "/classrooms/:id/materials/:mid/explain",
    requireAuth,
    requireRole("teacher"),
    aiLimiter,
    async (req, res) => {
      try {
        const classroomId = String(req.params.id);
        store.requireTeacherOwner(classroomId, req.auth!.uid, req.auth!.role);
        const material = store.getMaterial(classroomId, String(req.params.mid));
        if (!material) {
          res.status(404).json({ error: "Material not found." });
          return;
        }
        store.reserveHydrogenBudget(classroomId, 0.04);

        const draft = await generateLocalizedExplanationDraft(classroomId, material);
        store.saveExplanation(draft);
        hub.emitMetrics(classroomId);
        res.status(201).json({ explanation: draft });
      } catch (err: unknown) {
        const e = err as { status?: number; message?: string };
        res.status(e.status ?? 500).json({ error: e.message ?? "Explanation generation failed." });
      }
    }
  );

  // Teacher review & approval transition (DRAFT → APPROVED → PUBLISHED)
  router.post(
    "/classrooms/:id/explanations/:eid/status",
    requireAuth,
    requireRole("teacher"),
    (req, res) => {
      try {
        const classroomId = String(req.params.id);
        const parsed = ApprovalTransitionSchema.parse(req.body);
        const updated = store.transitionExplanation(
          classroomId,
          req.auth!.uid,
          String(req.params.eid),
          parsed.status,
          parsed.editedText
        );
        if (updated.status === "PUBLISHED") {
          hub.emitPublished(classroomId, "explanation", updated);
        }
        res.json({ explanation: updated });
      } catch (err: unknown) {
        const e = err as { status?: number; message?: string };
        res.status(e.status ?? 400).json({ error: e.message ?? "Approval update failed." });
      }
    }
  );

  return router;
}
