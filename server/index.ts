import http from "node:http";
import path from "node:path";
import fs from "node:fs";
import express from "express";
import { config, hasGeminiApiKey } from "./config.js";
import { hydrateRevokedTokens } from "./auth.js";
import { firestoreRepo } from "./persistence.js";
import { attachSocketHub } from "./socket.js";
import { createClassroomRouter } from "./routes/classrooms.js";
import { createMaterialsRouter } from "./routes/materials.js";
import { createAssessmentsRouter } from "./routes/assessments.js";
import { attachSandboxHub } from "./sandbox.js";
import { createMultimodalSandboxRouter } from "./sandboxMultimodal.js";
import { createSandboxQuizRouter } from "./sandboxQuiz.js";
import { store } from "./store.js";

const app = express();
const server = http.createServer(app);

// Trust configured reverse proxy hops (1 behind Cloud Run LB in prod; 0 in raw direct dev unless TRUST_PROXY set)
app.set("trust proxy", config.trustProxy);

// Security & origin hygiene headers
app.disable("x-powered-by");
app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  const inviteRoute = req.path.startsWith("/join/");
  res.setHeader("Referrer-Policy", inviteRoute ? "no-referrer" : "strict-origin-when-cross-origin");
  if (inviteRoute || req.path.startsWith("/api/")) res.setHeader("Cache-Control", "no-store");
  res.setHeader("Permissions-Policy", "microphone=(self), camera=(), geolocation=()");
  if (config.isProduction) {
    res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  }
  res.setHeader(
    "Content-Security-Policy",
    [
      "default-src 'self'",
      "script-src 'self'",
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "font-src 'self' https://fonts.gstatic.com data:",
      "img-src 'self' data: blob:",
      "media-src 'self' blob:",
      "worker-src 'self' blob:",
      "connect-src 'self' wss: ws: https://identitytoolkit.googleapis.com https://securetoken.googleapis.com https://fonts.googleapis.com https://fonts.gstatic.com",
      "frame-ancestors 'none'",
      "base-uri 'self'",
      "form-action 'self'",
    ].join("; ")
  );
  next();
});

// Bound JSON body size before Zod validation (defense-in-depth mitigating GHSA-mrhx-c7xc-m3w5)
app.use(express.json({ limit: "256kb" }));

// Minimal public liveness probe (zero AI calls; avoids disclosing internal limits/uptime details)
app.get("/api/healthz", (_req, res) => {
  res.status(200).json({
    status: "ok",
    service: "vidyasetu-ai",
    version: config.version,
    geminiConfigured: hasGeminiApiKey(),
    firestoreEnabled: config.useFirestore,
    firebaseAuthEnabled: config.useFirebaseAuth,
    passphraseContingencyEnabled: Boolean(config.teacherAccessPassphrase),
    devAuthEnabled: config.allowDevAuth,
  });
});

// Attach Socket.IO + Gemini Live Translate fan-out hub
const hub = attachSocketHub(server);
// Isolated public Live AI Judge Sandbox (never shares classroom state/privileges)
const sandboxHub = attachSandboxHub(hub.io);
const sandboxQuiz = createSandboxQuizRouter(sandboxHub.quizController);
const multimodalSandbox = createMultimodalSandboxRouter();

// Authenticated REST APIs + isolated public sandbox routes
app.use("/api", sandboxHub.router);
app.use("/api", sandboxQuiz.router);
app.use("/api", multimodalSandbox.router);
app.use("/api", createClassroomRouter(hub));
app.use("/api", createMaterialsRouter(hub));
app.use("/api", createAssessmentsRouter(hub));

// Periodic transient memory TTL cleanup (every 10 min)
const cleanupTimer = setInterval(() => {
  store.purgeExpiredMaterials();
}, 10 * 60_000);
cleanupTimer.unref();

// Serve compiled Vite SPA from single origin (production & built preview)
const clientDist = path.resolve(process.cwd(), "dist/client");
if (fs.existsSync(clientDist)) {
  app.use(express.static(clientDist));
  app.get(/.*/, (req, res) => {
    if (req.path.startsWith("/api/")) {
      res.status(404).json({ error: "API route not found." });
      return;
    }
    res.sendFile(path.join(clientDist, "index.html"));
  });
}

// Graceful error handler (maps multer file-size errors to 413; never leaks stack traces or secrets)
app.use((err: Error & { code?: string }, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  if (err.code === "LIMIT_FILE_SIZE") {
    res.status(413).json({
      error: `File exceeds maximum upload limit (${Math.round(config.limits.maxUploadBytes / (1024 * 1024))} MB).`,
    });
    return;
  }
  if (err.code === "LIMIT_FILE_COUNT") {
    res.status(400).json({ error: "Upload only one file at a time." });
    return;
  }
  console.error("[server] unhandled error:", err.message);
  res.status(500).json({ error: "Internal server error." });
});

// Graceful SIGTERM shutdown for Cloud Run
const shutdown = async (signal: string) => {
  console.log(`[server] ${signal} received, draining connections...`);
  clearInterval(cleanupTimer);
  await sandboxHub.shutdown();
  await hub.shutdown();
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(1), 10_000).unref();
};

process.on("SIGTERM", () => void shutdown("SIGTERM"));
process.on("SIGINT", () => void shutdown("SIGINT"));

// Hydrate active classroom metadata from Firestore on startup (production / USE_FIRESTORE=true)
async function start() {
  if (config.useFirestore) {
    try {
      const hydrated = await store.hydrateFromFirestore();
      console.log(`[firestore] hydrated ${hydrated} active classroom(s)`);
      const revoked = await firestoreRepo.loadRevokedTokens();
      const loadedRevoked = hydrateRevokedTokens(revoked);
      console.log(`[firestore] hydrated ${loadedRevoked} active revoked session token(s)`);
    } catch (err) {
      console.error("[firestore] startup hydration warning:", err instanceof Error ? err.message : err);
    }
  }
  server.listen(config.port, () => {
    console.log(`[server] VidyaSetu AI v${config.version} listening on http://localhost:${config.port}`);
    console.log(`[server] Models: live=${config.liveTranslateModel}, multimodal=${config.multimodalModel}`);
    console.log(`[server] Gemini API key configured: ${hasGeminiApiKey() ? "YES" : "NO"}`);
    console.log(`[server] Firestore: ${config.useFirestore ? "ENABLED" : "MEMORY-ONLY (local)"}`);
    console.log(`[server] Firebase Auth verify: ${config.useFirebaseAuth ? "ENABLED" : "LOCAL-DEV"}`);
    console.log(`[server] Dev-local auth: ${config.allowDevAuth ? "ENABLED (non-production)" : "DISABLED"}`);
  });
}

void start();
