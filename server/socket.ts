import type { Server as HttpServer } from "node:http";
import { Server as SocketIOServer, type Socket } from "socket.io";
import type {
  AuthSession,
  LanguageCode,
  TargetTranslateLanguage,
  TeacherAudioState,
} from "../shared/contracts.js";
import { UpdatePointerSchema, UpdatePreferenceSchema } from "../shared/schemas.js";
import { verifyAuthTokenAsync, verifySignedTokenSync } from "./auth.js";
import { config } from "./config.js";
import { store, toPublicLearnerMetrics } from "./store.js";
import { LiveTranslateManager } from "./ai/liveTranslate.js";

interface AuthedSocket extends Socket {
  data: {
    auth?: AuthSession;
    rawToken?: string;
    classroomId?: string;
    preferredLang?: LanguageCode;
    captionsOnly?: boolean;
  };
}

export interface ClassroomSocketHub {
  io: SocketIOServer;
  liveManager: LiveTranslateManager;
  emitMetrics: (classroomId: string) => void;
  emitPublished: (classroomId: string, kind: "explanation" | "assessment" | "correction", payload: unknown) => void;
  emitTallyToTeacher: (classroomId: string, tally: unknown) => void;
  emitPointer: (classroomId: string, pointer: unknown) => void;
  clearRoomTimers: (classroomId: string) => void;
  shutdown: () => Promise<void>;
}

function audioRoom(classroomId: string, lang: LanguageCode): string {
  return `room:${classroomId}:audio:${lang}`;
}

function captionRoom(classroomId: string, lang: LanguageCode): string {
  return `room:${classroomId}:captions:${lang}`;
}

function teacherRoom(classroomId: string): string {
  return `room:${classroomId}:teacher`;
}

function memberRoom(classroomId: string): string {
  return `room:${classroomId}:all`;
}

function learnerRoom(classroomId: string): string {
  return `room:${classroomId}:learners`;
}

export function attachSocketHub(httpServer: HttpServer): ClassroomSocketHub {
  const io = new SocketIOServer(httpServer, {
    perMessageDeflate: false,
    pingInterval: 20_000,
    pingTimeout: 15_000,
    maxHttpBufferSize: 128 * 1024, // 128 KiB ceiling for audio chunks
    cors: config.isProduction
      ? undefined
      : {
          origin: [config.clientOrigin, "http://localhost:5173", "http://127.0.0.1:5173"],
          credentials: true,
        },
  });

  // Track room live-session timers to enforce maxLiveDurationMinutes
  const maxDurationTimers = new Map<string, NodeJS.Timeout>();

  const countSubscribers = (classroomId: string) => {
    const audio: Record<LanguageCode, number> = { ta: 0, hi: 0, en: 0 };
    const captions: Record<LanguageCode, number> = { ta: 0, hi: 0, en: 0 };
    for (const lang of ["ta", "hi", "en"] as LanguageCode[]) {
      audio[lang] = io.sockets.adapter.rooms.get(audioRoom(classroomId, lang))?.size ?? 0;
      captions[lang] = io.sockets.adapter.rooms.get(captionRoom(classroomId, lang))?.size ?? 0;
    }
    return { audio, captions };
  };

  const emitMetrics = (classroomId: string) => {
    const subs = countSubscribers(classroomId);
    const activeUpstream = liveManager.getActiveLanguages(classroomId);
    const metrics = store.updateLiveMetrics(classroomId, {
      audioSubscribers: subs.audio,
      captionSubscribers: subs.captions,
      upstreamGeminiSessions: activeUpstream.length,
      activeUpstreamLanguages: activeUpstream,
    });
    if (metrics) {
      // Teachers receive full operational/cost telemetry; learners receive sanitized metrics only
      io.to(teacherRoom(classroomId)).emit("metrics:update", metrics);
      io.to(learnerRoom(classroomId)).emit("metrics:update", toPublicLearnerMetrics(metrics));
    }
  };

  const syncUpstreamForRoom = async (classroomId: string) => {
    const bucket = store.getBucket(classroomId);
    if (!bucket || bucket.summary.status !== "active") return;
    if (bucket.metrics.teacherAudioState !== "live") return;

    const subs = countSubscribers(classroomId);
    for (const lang of ["hi", "en"] as TargetTranslateLanguage[]) {
      const latest = store.getBucket(classroomId);
      if (!latest || latest.summary.status !== "active" || latest.metrics.teacherAudioState !== "live") {
        break;
      }
      const needed = subs.audio[lang] + subs.captions[lang] > 0;
      if (needed) {
        try {
          await liveManager.ensureStream(classroomId, lang);
        } catch (err) {
          const msg = err instanceof Error ? err.message : "unknown";
          console.error(`[socket] failed to open ${lang.toUpperCase()} stream for ${classroomId}:`, msg);
          io.to(teacherRoom(classroomId)).emit("system:notice", {
            message: `Could not open ${lang.toUpperCase()} translation stream: ${msg}`,
          });
        }
      } else {
        liveManager.scheduleIdleClose(classroomId, lang);
      }
    }
    emitMetrics(classroomId);
  };

  const liveManager = new LiveTranslateManager({
    onAudio: (classroomId, lang, pcm24k) => {
      // Only emit translated audio bytes to learners who actually want audio (not captions-only)
      const roomName = audioRoom(classroomId, lang);
      if ((io.sockets.adapter.rooms.get(roomName)?.size ?? 0) > 0) {
        io.to(roomName).emit("audio:pcm", { lang, sampleRate: 24000, pcm: pcm24k });
      }
    },
    onCaption: (event) => {
      io.to(captionRoom(event.classroomId, event.lang)).emit("caption:update", event);
    },
    onLatency: (classroomId, lang, ms) => {
      store.updateLiveMetrics(classroomId, { latencyMs: { lang, ms } });
      emitMetrics(classroomId);
    },
    onMetricsChange: (classroomId) => emitMetrics(classroomId),
    onNotice: (classroomId, message) => {
      io.to(memberRoom(classroomId)).emit("system:notice", { message, timestamp: new Date().toISOString() });
    },
    onSilenceClose: (classroomId) => {
      const prev = maxDurationTimers.get(classroomId);
      if (prev) {
        clearTimeout(prev);
        maxDurationTimers.delete(classroomId);
      }
      store.updateLiveMetrics(classroomId, { teacherAudioState: "stopped" });
      emitMetrics(classroomId);
    },
  });

  // Authenticate every Socket.IO handshake server-side (zero client trust)
  io.use((socket: AuthedSocket, next) => {
    const token =
      typeof socket.handshake.auth?.token === "string"
        ? socket.handshake.auth.token
        : typeof socket.handshake.headers.authorization === "string"
          ? socket.handshake.headers.authorization
          : undefined;
    void verifyAuthTokenAsync(token)
      .then((session) => {
        if (!session) return next(new Error("Unauthorized: valid auth token required."));
        socket.data.auth = session;
        // Retain raw token strictly in server memory for continuous expiry/revocation checks (SEC-07)
        socket.data.rawToken = token;
        return next();
      })
      .catch(() => next(new Error("Unauthorized: token verification failed.")));
  });

  // Track per-socket teacher audio upload rate (max 25 chunks / 128 KB per second)
  const teacherAudioWindows = new Map<string, { windowStartMs: number; chunks: number; bytes: number }>();
  const checkTeacherAudioRate = (socketId: string, byteLen: number): boolean => {
    const now = Date.now();
    const entry = teacherAudioWindows.get(socketId);
    if (!entry || now - entry.windowStartMs >= 1000) {
      teacherAudioWindows.set(socketId, { windowStartMs: now, chunks: 1, bytes: byteLen });
      return true;
    }
    if (entry.chunks >= 25 || entry.bytes + byteLen > 128_000) return false;
    entry.chunks += 1;
    entry.bytes += byteLen;
    return true;
  };

  io.on("connection", (socket: AuthedSocket) => {
    const auth = socket.data.auth!;

    /** SEC-07: continuously ensure long-lived sockets cannot act after logout, expiry, or revocation. */
    const ensureStillAuthorized = async (requireTeacher = false): Promise<AuthSession | null> => {
      const fresh = await verifyAuthTokenAsync(socket.data.rawToken);
      if (!fresh || (requireTeacher && fresh.role !== "teacher")) {
        socket.emit("system:notice", {
          message: "Session expired or revoked. Please sign in again.",
          timestamp: new Date().toISOString(),
        });
        socket.disconnect(true);
        return null;
      }
      socket.data.auth = fresh;
      return fresh;
    };

    const leavePreviousSubscriptions = (classroomId: string) => {
      for (const lang of ["ta", "hi", "en"] as LanguageCode[]) {
        socket.leave(audioRoom(classroomId, lang));
        socket.leave(captionRoom(classroomId, lang));
      }
    };

    const joinLangRooms = (classroomId: string, lang: LanguageCode, captionsOnly: boolean) => {
      leavePreviousSubscriptions(classroomId);
      socket.join(captionRoom(classroomId, lang));
      if (!captionsOnly) {
        socket.join(audioRoom(classroomId, lang));
      }
      socket.data.preferredLang = lang;
      socket.data.captionsOnly = captionsOnly;
    };

    socket.on("room:join", (payload: { classroomId?: string }, ack?: (res: unknown) => void) => {
      try {
        const classroomId = String(payload?.classroomId ?? "").trim();
        if (!classroomId) throw new Error("classroomId is required.");

        const { bucket, member } = store.requireMember(classroomId, auth.uid);
        // Leave any previously joined classroom rooms to prevent cross-room subscription leaks
        const prevRoom = socket.data.classroomId;
        if (prevRoom && prevRoom !== classroomId) {
          leavePreviousSubscriptions(prevRoom);
          socket.leave(memberRoom(prevRoom));
          socket.leave(teacherRoom(prevRoom));
          socket.leave(learnerRoom(prevRoom));
          store.setMemberConnected(prevRoom, auth.uid, false);
          emitMetrics(prevRoom);
        }
        socket.data.classroomId = classroomId;
        socket.join(memberRoom(classroomId));
        // SEC-01: require BOTH stored classroom role AND current verified auth role for teacher room
        if (member.role === "teacher" && auth.role === "teacher") {
          socket.join(teacherRoom(classroomId));
        } else {
          socket.join(learnerRoom(classroomId));
          joinLangRooms(classroomId, member.preferredLang, member.captionsOnly);
        }

        store.setMemberConnected(classroomId, auth.uid, true);
        store.updateLiveMetrics(classroomId, { lastReconnectAt: new Date().toISOString() });
        emitMetrics(classroomId);

        // Resync active pointer immediately on join/reconnect
        socket.emit("pointer:update", bucket.summary.activePointer);
        void syncUpstreamForRoom(classroomId);

        ack?.({ ok: true, pointer: bucket.summary.activePointer });
      } catch (err) {
        ack?.({ ok: false, error: err instanceof Error ? err.message : "Join denied." });
      }
    });

    socket.on("room:preference", (payload: unknown, ack?: (res: unknown) => void) => {
      try {
        const classroomId = socket.data.classroomId;
        if (!classroomId) throw new Error("Join a classroom first.");
        const parsed = UpdatePreferenceSchema.parse(payload);
        const member = store.updateMemberPreference(
          classroomId,
          auth.uid,
          parsed.preferredLang,
          parsed.captionsOnly
        );
        if (member.role === "learner") {
          joinLangRooms(classroomId, member.preferredLang, member.captionsOnly);
        }
        emitMetrics(classroomId);
        void syncUpstreamForRoom(classroomId);
        ack?.({ ok: true, member });
      } catch (err) {
        ack?.({ ok: false, error: err instanceof Error ? err.message : "Invalid preference." });
      }
    });

    socket.on("teacher:audio:state", async (payload: { state?: TeacherAudioState }, ack?: (res: unknown) => void) => {
      try {
        const classroomId = socket.data.classroomId;
        if (!classroomId) throw new Error("Not in a classroom.");
        const currentAuth = await ensureStillAuthorized(true);
        if (!currentAuth) return;
        store.requireTeacherOwner(classroomId, currentAuth.uid, currentAuth.role);
        const state = payload?.state;
        if (state !== "live" && state !== "muted" && state !== "stopped") {
          throw new Error("Invalid audio state.");
        }

        if (state === "live") {
          const startedAt = new Date().toISOString();
          store.updateLiveMetrics(classroomId, { teacherAudioState: "live", liveStartedAt: startedAt });
          // Hard duration cap timer
          const prev = maxDurationTimers.get(classroomId);
          if (prev) clearTimeout(prev);
          const timer = setTimeout(() => {
            store.updateLiveMetrics(classroomId, { teacherAudioState: "stopped" });
            void liveManager.closeAllForRoom(classroomId);
            io.to(memberRoom(classroomId)).emit("system:notice", {
              message: `Maximum live teaching duration (${config.limits.maxLiveDurationMinutes} min) reached; streams stopped.`,
            });
            emitMetrics(classroomId);
          }, config.limits.maxLiveDurationMinutes * 60_000);
          maxDurationTimers.set(classroomId, timer);

          await syncUpstreamForRoom(classroomId);
        } else {
          const prev = maxDurationTimers.get(classroomId);
          if (prev) {
            clearTimeout(prev);
            maxDurationTimers.delete(classroomId);
          }
          store.updateLiveMetrics(classroomId, { teacherAudioState: state });
          // Immediately close upstream Gemini streams on mute/stop to protect billing & prevent 120s timeout
          await liveManager.closeAllForRoom(classroomId);
        }

        emitMetrics(classroomId);
        ack?.({ ok: true, state });
      } catch (err) {
        ack?.({ ok: false, error: err instanceof Error ? err.message : "Audio state change rejected." });
      }
    });

    socket.on("teacher:audio:chunk", (chunk: unknown) => {
      const classroomId = socket.data.classroomId;
      if (!classroomId) return;
      const rawTok = socket.data.rawToken;
      if (rawTok && (rawTok.startsWith("vsp_") || rawTok.startsWith("vsl_"))) {
        const fresh = verifySignedTokenSync(rawTok);
        if (!fresh || fresh.role !== "teacher") {
          socket.disconnect(true);
          return;
        }
      }
      try {
        store.requireTeacherOwner(classroomId, auth.uid, socket.data.auth?.role);
      } catch {
        return;
      }

      const buf = Buffer.isBuffer(chunk)
        ? chunk
        : chunk instanceof ArrayBuffer
          ? Buffer.from(chunk)
          : null;
      if (!buf || buf.length === 0 || buf.length > 64_000) return;
      if (!checkTeacherAudioRate(socket.id, buf.length)) return;

      const bucket = store.getBucket(classroomId);
      if (!bucket || bucket.metrics.teacherAudioState !== "live") return;

      // 1. Direct Tamil original audio passthrough (0ms AI round-trip)
      const taAudioRoom = audioRoom(classroomId, "ta");
      if ((io.sockets.adapter.rooms.get(taAudioRoom)?.size ?? 0) > 0) {
        io.to(taAudioRoom).emit("audio:pcm", { lang: "ta", sampleRate: 16000, pcm: buf });
      }

      // 2. Forward to single-per-language upstream Gemini Live Translate sessions (hi / en)
      liveManager.forwardTeacherPcm(classroomId, buf);
    });

    socket.on("teacher:pointer", async (payload: unknown, ack?: (res: unknown) => void) => {
      try {
        const classroomId = socket.data.classroomId;
        if (!classroomId) throw new Error("Not in a classroom.");
        const currentAuth = await ensureStillAuthorized(true);
        if (!currentAuth) return;
        store.requireTeacherOwner(classroomId, currentAuth.uid, currentAuth.role);
        const parsed = UpdatePointerSchema.parse(payload);
        const pointer = store.updatePointer(classroomId, currentAuth.uid, parsed.materialId, parsed.pageNumber);
        io.to(memberRoom(classroomId)).emit("pointer:update", pointer);
        ack?.({ ok: true, pointer });
      } catch (err) {
        ack?.({ ok: false, error: err instanceof Error ? err.message : "Pointer update rejected." });
      }
    });

    socket.on("disconnect", () => {
      teacherAudioWindows.delete(socket.id);
      const classroomId = socket.data.classroomId;
      if (!classroomId) return;
      // Only mark member disconnected if NO other socket/tab for the same UID remains in the room
      const roomSocketIds = io.sockets.adapter.rooms.get(memberRoom(classroomId));
      let hasOtherTab = false;
      if (roomSocketIds) {
        for (const sid of roomSocketIds) {
          if (sid === socket.id) continue;
          const peer = io.sockets.sockets.get(sid) as AuthedSocket | undefined;
          if (peer?.data?.auth?.uid === auth.uid) {
            hasOtherTab = true;
            break;
          }
        }
      }
      if (!hasOtherTab) {
        store.setMemberConnected(classroomId, auth.uid, false);
      }
      // Stop billed upstream Gemini streams if the teacher disconnects abruptly and no teacher socket remains
      if (auth.role === "teacher") {
        const remainingTeachers = io.sockets.adapter.rooms.get(teacherRoom(classroomId))?.size ?? 0;
        if (remainingTeachers === 0) {
          const prev = maxDurationTimers.get(classroomId);
          if (prev) {
            clearTimeout(prev);
            maxDurationTimers.delete(classroomId);
          }
          store.updateLiveMetrics(classroomId, { teacherAudioState: "stopped" });
          void liveManager.closeAllForRoom(classroomId);
        }
      }
      emitMetrics(classroomId);
      void syncUpstreamForRoom(classroomId);
    });
  });

  return {
    io,
    liveManager,
    emitMetrics,
    emitPublished: (classroomId, kind, payload) => {
      io.to(memberRoom(classroomId)).emit("content:published", { kind, payload });
    },
    emitTallyToTeacher: (classroomId, tally) => {
      io.to(teacherRoom(classroomId)).emit("assessment:tally", tally);
    },
    emitPointer: (classroomId, pointer) => {
      io.to(memberRoom(classroomId)).emit("pointer:update", pointer);
    },
    clearRoomTimers: (classroomId) => {
      const prev = maxDurationTimers.get(classroomId);
      if (prev) {
        clearTimeout(prev);
        maxDurationTimers.delete(classroomId);
      }
    },
    shutdown: async () => {
      for (const t of maxDurationTimers.values()) clearTimeout(t);
      maxDurationTimers.clear();
      await liveManager.shutdownAll();
      await new Promise<void>((resolve) => io.close(() => resolve()));
    },
  };
}
