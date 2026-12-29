import crypto from "node:crypto";
import { Router } from "express";
import type { Server as SocketIOServer, Socket } from "socket.io";
import { z } from "zod";
import type { CaptionEventPayload, TargetTranslateLanguage } from "../shared/contracts.js";
import { config, hasGeminiApiKey } from "./config.js";
import { timingSafeEqualStr } from "./auth.js";
import { LiveTranslateManager } from "./ai/liveTranslate.js";
import { SandboxQuizController } from "./sandboxQuiz.js";

/**
 * Isolated Public Live AI Judge Sandbox (/api/sandbox/* + Socket.IO /sandbox namespace).
 *
 * Security invariants:
 * - Zero access to real classrooms, Firestore, educator allowlist, or auth tokens.
 * - Sandbox tickets use `sbx_` prefix stored ONLY as SHA-256 hashes (60s TTL, single-use).
 * - Rejected by normal REST requireAuth and main classroom Socket.IO namespace.
 * - Hard caps: 1 concurrent session globally, 60s max live duration, max 2 upstream streams,
 * Hard caps: 1 concurrent session globally, 60s max live duration, max 2 upstream streams,
 * per-IP & global sliding-window rate limits, daily UTC cap, emergency kill switch.
 * NOTE: Daily usage and rate-limit counters are stored in process memory and reset on instance
 * restart/redeploy; they are operational abuse controls, NOT a guaranteed cloud spending cap.
 */

const SANDBOX_ROOM_ID = "__sandbox_isolated__";
const WINDOW_15M = 15 * 60_000;

const CreateSandboxSchema = z.object({
  targetLang: z.enum(["hi", "en"]).default("hi"),
  consentAccepted: z.literal(true, {
    errorMap: () => ({ message: "Audio processing consent is required." }),
  }),
});

interface SandboxTicket {
  sessionId: string;
  tokenHash: string;
  targetLang: TargetTranslateLanguage;
  expiresAtMs: number;
  consumed: boolean;
  ip: string;
}

interface ActiveSandbox {
  sessionId: string;
  socketId: string | null;
  startedAtMs: number;
  endsAtMs: number;
  targetLang: TargetTranslateLanguage;
  timer: NodeJS.Timeout | null;
}

export interface SandboxConfigOverrides {
  enabled?: boolean;
  maxDurationSec?: number;
  dailySessionCap?: number;
  perIpMaxPer15Min?: number;
  globalMaxPer15Min?: number;
  ticketTtlMs?: number;
  geminiReady?: () => boolean;
}

function sha256Hex(raw: string): string {
  return crypto.createHash("sha256").update(raw, "utf8").digest("hex");
}

function utcDayKey(): string {
  return new Date().toISOString().slice(0, 10);
}

export class SandboxController {
  private pendingTicket: SandboxTicket | null = null;
  private activeSession: ActiveSandbox | null = null;
  private dailyDate = utcDayKey();
  private dailyCount = 0;
  private ipHits = new Map<string, number[]>();
  private globalHits: number[] = [];
  private overrides: SandboxConfigOverrides;
  private onForceClose?: (sessionId: string, reason: string) => void;

  constructor(overrides: SandboxConfigOverrides = {}) {
    this.overrides = overrides;
  }

  setForceCloseHandler(fn: (sessionId: string, reason: string) => void): void {
    this.onForceClose = fn;
  }

  private get cfg() {
    return {
      enabled: this.overrides.enabled ?? config.sandbox.enabled,
      maxDurationSec: Math.min(60, this.overrides.maxDurationSec ?? config.sandbox.maxDurationSec),
      dailySessionCap: this.overrides.dailySessionCap ?? config.sandbox.dailySessionCap,
      perIpMaxPer15Min: this.overrides.perIpMaxPer15Min ?? config.sandbox.perIpMaxPer15Min,
      globalMaxPer15Min: this.overrides.globalMaxPer15Min ?? config.sandbox.globalMaxPer15Min,
      ticketTtlMs: this.overrides.ticketTtlMs ?? config.sandbox.ticketTtlMs,
      geminiReady: this.overrides.geminiReady ? this.overrides.geminiReady() : hasGeminiApiKey(),
    };
  }

  private rollDailyIfNeeded(): void {
    const today = utcDayKey();
    if (today !== this.dailyDate) {
      this.dailyDate = today;
      this.dailyCount = 0;
    }
  }

  private pruneExpired(): void {
    const now = Date.now();
    if (this.pendingTicket && !this.pendingTicket.consumed && now > this.pendingTicket.expiresAtMs) {
      this.pendingTicket = null;
    }
    this.globalHits = this.globalHits.filter((t) => now - t < WINDOW_15M);
    for (const [ip, ts] of this.ipHits.entries()) {
      const fresh = ts.filter((t) => now - t < WINDOW_15M);
      if (fresh.length === 0) this.ipHits.delete(ip);
      else this.ipHits.set(ip, fresh);
    }
  }

  getStatus() {
    this.rollDailyIfNeeded();
    this.pruneExpired();
    const now = Date.now();
    const busy = Boolean(this.activeSession) || Boolean(this.pendingTicket && !this.pendingTicket.consumed);
    const retryAfterSec = this.activeSession
      ? Math.max(1, Math.ceil((this.activeSession.endsAtMs - now) / 1000))
      : this.pendingTicket
        ? Math.max(1, Math.ceil((this.pendingTicket.expiresAtMs - now) / 1000))
        : 0;
    return {
      enabled: this.cfg.enabled,
      geminiReady: this.cfg.geminiReady,
      busy,
      retryAfterSec,
      maxDurationSec: this.cfg.maxDurationSec,
      dailyRemaining: Math.max(0, this.cfg.dailySessionCap - this.dailyCount),
    };
  }

  issueSession(ip: string, targetLang: TargetTranslateLanguage): {
    status: number;
    body: Record<string, unknown>;
  } {
    this.rollDailyIfNeeded();
    this.pruneExpired();
    const c = this.cfg;

    if (!c.enabled) {
      return { status: 503, body: { error: "Live AI Sandbox is temporarily disabled by the administrator." } };
    }
    if (!c.geminiReady) {
      return { status: 503, body: { error: "Live AI Sandbox is unavailable (Gemini API not configured)." } };
    }
    if (this.dailyCount >= c.dailySessionCap) {
      return { status: 429, body: { error: "Daily Live AI Sandbox cap reached. Please use the interactive recorded demo (/demo)." } };
    }

    const now = Date.now();
    const ipList = (this.ipHits.get(ip) ?? []).filter((t) => now - t < WINDOW_15M);
    if (ipList.length >= c.perIpMaxPer15Min) {
      return {
        status: 429,
        body: { error: `Per-IP sandbox limit reached (${c.perIpMaxPer15Min} sessions / 15 min). Try /demo meanwhile.` },
      };
    }
    if (this.globalHits.length >= c.globalMaxPer15Min) {
      return { status: 429, body: { error: "Global sandbox rate limit reached. Please retry shortly or try /demo." } };
    }

    if (this.activeSession || (this.pendingTicket && !this.pendingTicket.consumed)) {
      const wait = this.getStatus().retryAfterSec;
      return {
        status: 429,
        body: {
          error: `Sandbox is currently in use (max 1 concurrent session). Please retry in ~${wait}s.`,
          retryAfterSec: wait,
        },
      };
    }

    const sessionId = `sbxs_${crypto.randomBytes(5).toString("hex")}`;
    const ticket = `sbx_${crypto.randomBytes(24).toString("base64url")}`;
    // Short 15s join window prevents abandoned HTTP calls from locking the single global slot for 60s.
    const joinTtlMs = Math.min(c.ticketTtlMs, 15_000);
    this.pendingTicket = {
      sessionId,
      tokenHash: sha256Hex(ticket),
      targetLang,
      expiresAtMs: now + joinTtlMs,
      consumed: false,
      ip,
    };

    ipList.push(now);
    this.ipHits.set(ip, ipList);
    this.globalHits.push(now);
    // Count daily Gemini quota ONLY when the WebSocket actually connects (abandoned tickets don't burn dailyCap).

    return {
      status: 201,
      body: {
        sessionId,
        ticket,
        targetLang,
        maxDurationSec: c.maxDurationSec,
        joinExpiresInSec: Math.round(joinTtlMs / 1000),
      },
    };
  }

  /**
   * Refunds quota counters when a sandbox session fails upstream initialization before delivering
   * any translation — prevents failed reservations from burning judge capacity.
   */
  refundReservation(ip: string): void {
    this.rollDailyIfNeeded();
    if (this.dailyCount > 0) this.dailyCount -= 1;
    if (this.globalHits.length > 0) this.globalHits.pop();
    const ipList = this.ipHits.get(ip);
    if (ipList && ipList.length > 0) {
      ipList.pop();
      if (ipList.length === 0) this.ipHits.delete(ip);
    }
  }

  /** Atomically validates & consumes a single-use WS ticket (prevents replay). */
  consumeTicket(rawTicket: string, socketId: string): { ok: true; session: ActiveSandbox } | { ok: false; error: string } {
    this.pruneExpired();
    if (!rawTicket.startsWith("sbx_") || !this.pendingTicket) {
      return { ok: false, error: "Invalid or expired sandbox ticket." };
    }
    if (this.pendingTicket.consumed) {
      return { ok: false, error: "Sandbox ticket has already been used (replay rejected)." };
    }
    const providedHash = sha256Hex(rawTicket);
    if (!timingSafeEqualStr(providedHash, this.pendingTicket.tokenHash)) {
      return { ok: false, error: "Invalid sandbox ticket." };
    }
    if (Date.now() > this.pendingTicket.expiresAtMs) {
      this.pendingTicket = null;
      return { ok: false, error: "Sandbox ticket expired." };
    }
    if (this.activeSession) {
      return { ok: false, error: "Another sandbox session is already active." };
    }

    const t = this.pendingTicket;
    t.consumed = true;
    this.rollDailyIfNeeded();
    this.dailyCount++;
    const now = Date.now();
    const endsAtMs = now + this.cfg.maxDurationSec * 1000;
    const sessionId = t.sessionId;
    const timer = setTimeout(() => {
      this.onForceClose?.(sessionId, "Maximum 60-second sandbox session reached.");
    }, this.cfg.maxDurationSec * 1000);
    timer.unref();

    this.activeSession = {
      sessionId,
      socketId,
      startedAtMs: now,
      endsAtMs,
      targetLang: t.targetLang,
      timer,
    };
    this.pendingTicket = null;
    return { ok: true, session: this.activeSession };
  }

  getActive(): ActiveSandbox | null {
    return this.activeSession;
  }

  isActiveOwner(socketId: string): boolean {
    return Boolean(this.activeSession && this.activeSession.socketId === socketId);
  }

  setTargetLang(socketId: string, nextLang: TargetTranslateLanguage): boolean {
    if (!this.activeSession || this.activeSession.socketId !== socketId) return false;
    this.activeSession.targetLang = nextLang;
    return true;
  }

  releaseSession(sessionId?: string): void {
    if (!this.activeSession) return;
    if (sessionId && this.activeSession.sessionId !== sessionId) return;
    if (this.activeSession.timer) {
      clearTimeout(this.activeSession.timer);
      this.activeSession.timer = null;
    }
    this.activeSession = null;
  }
}

export interface SandboxHub {
  router: Router;
  controller: SandboxController;
  quizController: SandboxQuizController;
  shutdown: () => Promise<void>;
}

export function attachSandboxHub(io: SocketIOServer): SandboxHub {
  const controller = new SandboxController();
  const quizController = new SandboxQuizController();
  quizController.startCleanup();
  const router = Router();
  const nsp = io.of("/sandbox");

  const sessionIps = new Map<string, string>();
  const deliveredAudio = new Set<string>();
  const activeSockets = new Map<string, Socket>();
  const audioWindows = new Map<string, { windowStartMs: number; chunks: number; bytes: number }>();

  const checkAudioRate = (socketId: string, byteLen: number): boolean => {
    const now = Date.now();
    const entry = audioWindows.get(socketId);
    if (!entry || now - entry.windowStartMs >= 1000) {
      audioWindows.set(socketId, { windowStartMs: now, chunks: 1, bytes: byteLen });
      return true;
    }
    if (entry.chunks >= 25 || entry.bytes + byteLen > 128_000) {
      return false;
    }
    entry.chunks += 1;
    entry.bytes += byteLen;
    return true;
  };

  const sandboxManager = new LiveTranslateManager({
    onAudio: (_roomId, lang, pcm24k) => {
      const act = controller.getActive();
      if (!act?.socketId || lang !== act.targetLang) return;
      deliveredAudio.add(act.sessionId);
      const sock = activeSockets.get(act.socketId);
      sock?.emit("sandbox:audio", { lang, sampleRate: 24000, pcm: pcm24k });
    },
    onCaption: (evt: CaptionEventPayload) => {
      const act = controller.getActive();
      if (!act?.socketId) return;
      if (evt.source === "translated" && evt.lang !== act.targetLang) return;
      // Record server-side transcript for grounded post-session quiz (in-memory only)
      quizController.recordCaption(act.sessionId, evt.source, evt.text, evt.isFinal);
      const sock = activeSockets.get(act.socketId);
      sock?.emit("sandbox:caption", {
        lang: evt.lang,
        source: evt.source,
        text: evt.text,
        isFinal: evt.isFinal,
        seq: evt.seq,
        mode: evt.mode ?? "cumulative",
        turnId: evt.turnId ?? 1,
      });
    },
    onLatency: (_roomId, lang, ms) => {
      const act = controller.getActive();
      if (!act?.socketId || lang !== act.targetLang) return;
      const sock = activeSockets.get(act.socketId);
      sock?.emit("sandbox:latency", { lang, ms });
    },
    onMetricsChange: () => {
      // No shared classroom metrics emitted
    },
    onNotice: (_roomId, message) => {
      const act = controller.getActive();
      if (!act?.socketId) return;
      const sock = activeSockets.get(act.socketId);
      sock?.emit("sandbox:notice", { message: message.slice(0, 180) });
    },
    onSilenceClose: () => {
      const act = controller.getActive();
      if (act) {
        void terminateSession(act.sessionId, "Closed after inactivity timeout.");
      }
    },
  });

  const terminateSession = async (sessionId: string, reason: string) => {
    const act = controller.getActive();
    if (!act || act.sessionId !== sessionId) return;
    const sock = act.socketId ? activeSockets.get(act.socketId) : undefined;
    if (act.socketId) audioWindows.delete(act.socketId);
    sessionIps.delete(sessionId);
    deliveredAudio.delete(sessionId);
    controller.releaseSession(sessionId);
    await sandboxManager.closeAllForRoom(SANDBOX_ROOM_ID);
    if (sock) {
      sock.emit("sandbox:ended", { reason });
      sock.disconnect(true);
      activeSockets.delete(sock.id);
    }
  };

  controller.setForceCloseHandler((sessionId, reason) => {
    void terminateSession(sessionId, reason);
  });

  router.get("/sandbox/status", (_req, res) => {
    res.json(controller.getStatus());
  });

  router.post("/sandbox/session", (req, res) => {
    const parsed = CreateSandboxSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Invalid sandbox request." });
      return;
    }
    const ip = req.ip ?? "anon";
    const result = controller.issueSession(ip, parsed.data.targetLang);
    if (result.status === 201 && typeof result.body.sessionId === "string") {
      sessionIps.set(result.body.sessionId, ip);
      const quizToken = quizController.registerSession(result.body.sessionId, parsed.data.targetLang);
      result.body.quizToken = quizToken;
    }
    res.status(result.status).json(result.body);
  });

  // Authenticate strictly via single-use `sbx_` ticket on isolated /sandbox namespace
  nsp.use((socket, next) => {
    const rawTicket = typeof socket.handshake.auth?.ticket === "string" ? socket.handshake.auth.ticket : "";
    const consumed = controller.consumeTicket(rawTicket, socket.id);
    if (!consumed.ok) {
      return next(new Error(consumed.error));
    }
    socket.data.sessionId = consumed.session.sessionId;
    socket.data.targetLang = consumed.session.targetLang;
    socket.data.endsAtMs = consumed.session.endsAtMs;
    return next();
  });

  nsp.on("connection", (socket) => {
    const sessionId = String(socket.data.sessionId);
    const initialLang = socket.data.targetLang as TargetTranslateLanguage;
    const endsAtMs = Number(socket.data.endsAtMs);
    activeSockets.set(socket.id, socket);

    socket.emit("sandbox:ready", {
      sessionId,
      targetLang: initialLang,
      endsAtMs,
      maxDurationSec: Math.round((endsAtMs - Date.now()) / 1000),
    });

    // Open ONLY the requested target language stream initially (max 2 globally across hi/en)
    void sandboxManager.ensureStream(SANDBOX_ROOM_ID, initialLang).catch((err) => {
      if (!deliveredAudio.has(sessionId)) {
        const ip = sessionIps.get(sessionId);
        if (ip) controller.refundReservation(ip);
      }
      const msg = err instanceof Error ? err.message : "Could not connect to Gemini Live Translate.";
      socket.emit("sandbox:notice", { message: msg.slice(0, 180) });
      void terminateSession(sessionId, "Upstream translation unavailable. Reservation refunded.");
    });

    socket.on("sandbox:lang", (payload: { targetLang?: unknown }) => {
      if (!controller.isActiveOwner(socket.id)) return;
      const nextLang = payload?.targetLang;
      if (nextLang !== "hi" && nextLang !== "en") return;
      controller.setTargetLang(socket.id, nextLang);
      socket.data.targetLang = nextLang;
      // Ensure max 2 streams (hi/en) — never open per-call sessions
      void sandboxManager.ensureStream(SANDBOX_ROOM_ID, nextLang).catch((err) => {
        socket.emit("sandbox:notice", {
          message: err instanceof Error ? err.message.slice(0, 180) : "Language switch failed.",
        });
      });
    });

    socket.on("sandbox:audio:chunk", (chunk: unknown) => {
      if (!controller.isActiveOwner(socket.id)) return;
      const buf = Buffer.isBuffer(chunk)
        ? chunk
        : chunk instanceof ArrayBuffer
          ? Buffer.from(chunk)
          : null;
      // Enforce PCM16 even-byte alignment, max 16 KB frame (~500 ms @ 16 kHz), and 25 chunks / 128 KB per second
      if (!buf || buf.length === 0 || buf.length > 16_000 || buf.length % 2 !== 0) return;
      if (!checkAudioRate(socket.id, buf.length)) return;
      sandboxManager.forwardTeacherPcm(SANDBOX_ROOM_ID, buf);
    });

    socket.on("sandbox:stop", () => {
      if (!controller.isActiveOwner(socket.id)) return;
      void terminateSession(sessionId, "Sandbox session stopped by user.");
    });

    socket.on("disconnect", () => {
      activeSockets.delete(socket.id);
      audioWindows.delete(socket.id);
      if (controller.isActiveOwner(socket.id)) {
        void terminateSession(sessionId, "Disconnected.");
      }
    });
  });

  return {
    router,
    controller,
    quizController,
    shutdown: async () => {
      quizController.dispose();
      const act = controller.getActive();
      if (act) {
        await terminateSession(act.sessionId, "Server shutting down.");
      } else {
        await sandboxManager.shutdownAll();
      }
    },
  };
}
