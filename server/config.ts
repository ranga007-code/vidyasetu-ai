import dotenv from "dotenv";
import path from "node:path";
import type { ClassroomLimits } from "../shared/contracts.js";

// Load .env.local without logging or printing any values
dotenv.config({ path: path.resolve(process.cwd(), ".env.local") });
dotenv.config();

function parsePositiveInt(val: string | undefined, fallback: number): number {
  const n = Number.parseInt(val ?? "", 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

function parsePositiveFloat(val: string | undefined, fallback: number): number {
  const n = Number.parseFloat(val ?? "");
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

export const isProduction = process.env.NODE_ENV === "production";

export const config = {
  port: parsePositiveInt(process.env.PORT, 8080),
  nodeEnv: process.env.NODE_ENV ?? "development",
  isProduction,
  geminiApiKey: process.env.GEMINI_API_KEY ?? "",
  gcpProject: process.env.GOOGLE_CLOUD_PROJECT ?? "",
  multimodalModel: process.env.GEMINI_MULTIMODAL_MODEL ?? "gemini-4-hydrogen",
  liveTranslateModel: process.env.GEMINI_LIVE_TRANSLATE_MODEL ?? "gemini-4-live-translate",
  /** Dev-local HMAC login route (/api/auth/dev-teacher) is strictly FORBIDDEN in production and OFF by default. */
  allowDevAuth: !isProduction && (process.env.ALLOW_DEV_AUTH ?? "false").toLowerCase() === "true",
  /** Reverse proxy hops to trust for req.ip rate limiting (1 on Cloud Run / prod behind LB, 0 in raw local dev). */
  trustProxy: parsePositiveInt(process.env.TRUST_PROXY, isProduction ? 1 : 0),
  /** Verify Firebase ID tokens via Admin SDK (auto-enabled in production or via USE_FIREBASE_AUTH=true). */
  useFirebaseAuth: isProduction || (process.env.USE_FIREBASE_AUTH ?? "false").toLowerCase() === "true",
  /** Persist control & assessment state to Cloud Firestore Native (auto-enabled in production or via USE_FIRESTORE=true). */
  useFirestore: isProduction || (process.env.USE_FIRESTORE ?? "false").toLowerCase() === "true",
  /**
   * Optional Secret Manager passphrase contingency ONLY when organizer Identity Platform config
   * cannot be initialized in the workshop project. Empty by default; NEVER bypasses auth.
   */
  teacherAccessPassphrase: process.env.TEACHER_ACCESS_PASSPHRASE ?? "",
  /** Signing secret for server-issued expiring session tokens (injected via Secret Manager in prod). */
  sessionSigningSecret: process.env.SESSION_SIGNING_SECRET ?? process.env.DEV_SESSION_SECRET ?? "",
  allowedTeacherEmails: (process.env.ALLOWED_TEACHER_EMAILS ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean),
  clientOrigin: process.env.CLIENT_ORIGIN ?? "http://localhost:5173",
  /** Temporary material memory TTL (default 2 hours). */
  materialTtlMs: parsePositiveInt(process.env.MATERIAL_TTL_MINUTES, 120) * 60_000,
  /** Maximum total retained in-memory lesson bytes across the server (default 50 MiB). */
  maxRetainedMemoryBytes: parsePositiveInt(process.env.MAX_RETAINED_MEMORY_MB, 50) * 1024 * 1024,
  limits: {
    maxActiveRooms: parsePositiveInt(process.env.MAX_ACTIVE_ROOMS, 1),
    maxLearnersPerRoom: parsePositiveInt(process.env.MAX_LEARNERS_PER_ROOM, 25),
    maxLiveDurationMinutes: parsePositiveInt(process.env.MAX_LIVE_DURATION_MINUTES, 20),
    maxHydrogenCallsPerRoom: parsePositiveInt(process.env.MAX_HYDROGEN_CALLS_PER_ROOM, 25),
    maxUploadBytes: parsePositiveInt(process.env.MAX_UPLOAD_BYTES, 10 * 1024 * 1024),
    maxPdfPages: parsePositiveInt(process.env.MAX_PDF_PAGES, 15),
    maxActivePagesPerOp: parsePositiveInt(process.env.MAX_ACTIVE_PAGES_PER_OP, 2),
    maxCostUsdTarget: parsePositiveFloat(process.env.MAX_COST_USD_TARGET, 5),
  } satisfies ClassroomLimits,
  /** Live Translate watchdogs (before Gemini's 120s WS 1008 abort). */
  silenceWatchdogMs: 90_000,
  zeroListenerIdleCloseMs: 60_000,
  maxAudioQueueChunks: 50,
  /** Isolated public Live AI Judge Sandbox caps (never grants classroom/educator privileges). */
  sandbox: {
    enabled: (process.env.SANDBOX_ENABLED ?? "true").toLowerCase() !== "false",
    maxDurationSec: parsePositiveInt(process.env.SANDBOX_MAX_DURATION_SEC, 60),
    dailySessionCap: parsePositiveInt(process.env.SANDBOX_DAILY_CAP, 40),
    perIpMaxPer15Min: parsePositiveInt(process.env.SANDBOX_PER_IP_LIMIT, 10),
    globalMaxPer15Min: parsePositiveInt(process.env.SANDBOX_GLOBAL_LIMIT, 20),
    ticketTtlMs: 60_000,
  },
  /** Isolated public Multimodal Learning Explorer caps (Gemini 4 Hydrogen, predefined samples only). */
  sandboxMultimodal: {
    enabled: (process.env.MULTIMODAL_SANDBOX_ENABLED ?? "true").toLowerCase() !== "false",
    dailyCap: parsePositiveInt(process.env.MULTIMODAL_SANDBOX_DAILY_CAP, 30),
    perIpMaxPer15Min: parsePositiveInt(process.env.MULTIMODAL_SANDBOX_PER_IP_LIMIT, 6),
    globalMaxPer15Min: parsePositiveInt(process.env.MULTIMODAL_SANDBOX_GLOBAL_LIMIT, 20),
    timeoutMs: 35_000,
    duplicateWindowMs: 5_000,
  },
  /** Isolated transcript-grounded Live Sandbox quiz caps (Gemini 4 Hydrogen). */
  sandboxQuiz: {
    enabled: (process.env.SANDBOX_QUIZ_ENABLED ?? "true").toLowerCase() !== "false",
    dailyCap: parsePositiveInt(process.env.SANDBOX_QUIZ_DAILY_CAP, 30),
    perIpMaxPer15Min: parsePositiveInt(process.env.SANDBOX_QUIZ_PER_IP_LIMIT, 6),
    globalMaxPer15Min: parsePositiveInt(process.env.SANDBOX_QUIZ_GLOBAL_LIMIT, 20),
    timeoutMs: 35_000,
  },
  version: "6.2.0",
};

export function hasGeminiApiKey(): boolean {
  return config.geminiApiKey.trim().length > 10;
}
