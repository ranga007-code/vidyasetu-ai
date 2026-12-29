import { Modality, type LiveServerMessage, type Session } from "@google/genai";
import type { CaptionEventPayload, LanguageCode, TargetTranslateLanguage } from "../../shared/contracts.js";
import { config } from "../config.js";
import { getLiveTranslateClient } from "./clients.js";

interface UpstreamStream {
  lang: TargetTranslateLanguage;
  session: Session;
  inputTxEnabled: boolean;
  outputBuffer: string;
  inputBuffer: string;
  inputTurnId: number;
  outputTurnId: number;
  lastAudioOutAt: number | null;
  startedAt: number;
  idleTimer: NodeJS.Timeout | null;
  closed: boolean;
}

export interface LiveTranslateCallbacks {
  onAudio: (classroomId: string, lang: TargetTranslateLanguage, pcm24k: Buffer) => void;
  onCaption: (event: CaptionEventPayload) => void;
  onLatency: (classroomId: string, lang: TargetTranslateLanguage, ms: number) => void;
  onMetricsChange: (classroomId: string) => void;
  onNotice: (classroomId: string, message: string) => void;
  onSilenceClose?: (classroomId: string) => void;
}

/**
 * Enforces the core VidyaSetu fan-out rule (DEC-002):
 * AT MOST ONE upstream gemini-4-live-translate WebSocket per active target language (hi, en)
 * per classroom — NEVER one upstream session per learner.
 */
export class LiveTranslateManager {
  private rooms = new Map<string, Map<TargetTranslateLanguage, UpstreamStream>>();
  private opening = new Map<string, Promise<void>>();
  private roomEpochs = new Map<string, number>();
  private seqByRoom = new Map<string, number>();
  private lastTeacherAudioAt = new Map<string, number>();
  private silenceTimers = new Map<string, NodeJS.Timeout>();
  private lastSpeechSentAt = new Map<string, number>();
  private callbacks: LiveTranslateCallbacks;

  constructor(callbacks: LiveTranslateCallbacks) {
    this.callbacks = callbacks;
  }

  getActiveLanguages(classroomId: string): TargetTranslateLanguage[] {
    const map = this.rooms.get(classroomId);
    if (!map) return [];
    return [...map.keys()];
  }

  getUpstreamCount(classroomId: string): number {
    return this.rooms.get(classroomId)?.size ?? 0;
  }

  async ensureStream(
    classroomId: string,
    lang: TargetTranslateLanguage,
    forceReplace = false
  ): Promise<void> {
    const inflightKey = `${classroomId}:${lang}`;
    if (!forceReplace) {
      const existingOpening = this.opening.get(inflightKey);
      if (existingOpening) return existingOpening;
    }

    let roomMap = this.rooms.get(classroomId);
    if (!roomMap) {
      roomMap = new Map();
      this.rooms.set(classroomId, roomMap);
    }
    const existing = roomMap.get(lang);
    if (!forceReplace && existing && !existing.closed) {
      if (existing.idleTimer) {
        clearTimeout(existing.idleTimer);
        existing.idleTimer = null;
      }
      return;
    }

    const openPromise = this.openStreamInternal(classroomId, lang, forceReplace ? existing : undefined)
      .finally(() => {
        if (this.opening.get(inflightKey) === openPromise) {
          this.opening.delete(inflightKey);
        }
      });
    this.opening.set(inflightKey, openPromise);
    return openPromise;
  }

  private async openStreamInternal(
    classroomId: string,
    lang: TargetTranslateLanguage,
    replacing?: UpstreamStream
  ): Promise<void> {
    let roomMap = this.rooms.get(classroomId);
    if (!roomMap) {
      roomMap = new Map();
      this.rooms.set(classroomId, roomMap);
    }

    // Enable inputAudioTranscription on ONLY ONE active upstream stream to prevent duplicate Tamil captions
    const alreadyHasInputTx = [...roomMap.values()].some(
      (s) => s !== replacing && !s.closed && s.inputTxEnabled
    );
    const enableInputTx = replacing?.inputTxEnabled ?? !alreadyHasInputTx;

    const ai = getLiveTranslateClient();
    const startedAt = Date.now();
    const openEpoch = this.roomEpochs.get(classroomId) ?? 0;
    let streamRef!: UpstreamStream;

    const session = await ai.live.connect({
      model: config.liveTranslateModel,
      config: {
        responseModalities: [Modality.AUDIO],
        ...(enableInputTx ? { inputAudioTranscription: {} } : {}),
        outputAudioTranscription: {},
        translationConfig: {
          targetLanguageCode: lang,
          // Keep English STEM terms audible during Tanglish code-switching on English stream
          echoTargetLanguage: lang === "en",
        },
      },
      callbacks: {
        onopen: () => {
          this.callbacks.onNotice(
            classroomId,
            `Translation stream (${lang.toUpperCase()}) connected.`
          );
        },
        onmessage: (msg: LiveServerMessage) => {
          this.handleServerMessage(classroomId, streamRef, msg);
        },
        onerror: (e: { message?: string }) => {
          this.callbacks.onNotice(
            classroomId,
            `Translation stream (${lang.toUpperCase()}) error: ${e?.message ?? "unknown"}`
          );
        },
        onclose: () => {
          if (streamRef) {
            streamRef.closed = true;
            if (streamRef.idleTimer) {
              clearTimeout(streamRef.idleTimer);
              streamRef.idleTimer = null;
            }
            // Fence deletion so a delayed close from an old stream never removes a replacement stream
            const currentMap = this.rooms.get(classroomId);
            if (currentMap?.get(lang) === streamRef) {
              currentMap.delete(lang);
            }
            this.callbacks.onMetricsChange(classroomId);
          }
        },
      },
    });

    streamRef = {
      lang,
      session,
      inputTxEnabled: enableInputTx,
      outputBuffer: "",
      inputBuffer: "",
      inputTurnId: 1,
      outputTurnId: 1,
      lastAudioOutAt: null,
      startedAt,
      idleTimer: null,
      closed: false,
    };

    // Cancel immediately if closeAllForRoom() fired while ai.live.connect() was in flight
    if ((this.roomEpochs.get(classroomId) ?? 0) !== openEpoch) {
      streamRef.closed = true;
      try {
        session.close();
      } catch {
        // ignore close errors on canceled WS
      }
      return;
    }

    const currentMap = this.rooms.get(classroomId) ?? new Map();
    this.rooms.set(classroomId, currentMap);
    currentMap.set(lang, streamRef);

    // Make-before-break: close replaced session ONLY after new session is live
    if (replacing && replacing !== streamRef) {
      if (replacing.idleTimer) clearTimeout(replacing.idleTimer);
      replacing.closed = true;
      try {
        replacing.session.close();
      } catch {
        // ignore close errors on replaced WS
      }
    }

    // Arm silence watchdog immediately so silent-mic live sessions don't hang past 90s
    this.resetSilenceWatchdog(classroomId);
    this.callbacks.onMetricsChange(classroomId);
  }

  private nextSeq(classroomId: string): number {
    const n = (this.seqByRoom.get(classroomId) ?? 0) + 1;
    this.seqByRoom.set(classroomId, n);
    return n;
  }

  private handleServerMessage(
    classroomId: string,
    stream: UpstreamStream | undefined,
    message: LiveServerMessage
  ): void {
    if (!stream || stream.closed) return;

    // Handle goAway warning (~50s left before 60m cutoff) with make-before-break replacement
    if (message.goAway) {
      this.callbacks.onNotice(
        classroomId,
        `Upstream ${stream.lang.toUpperCase()} session approaching limit; reconnecting cleanly.`
      );
      void this.ensureStream(classroomId, stream.lang, true).catch((err) => {
        console.error(
          `[liveTranslate] goAway handoff failed (${stream.lang}):`,
          err instanceof Error ? err.message : String(err)
        );
      });
      return;
    }

    const content = message.serverContent;
    if (!content) return;

    if (stream.inputTxEnabled && content.inputTranscription?.text) {
      stream.inputBuffer += content.inputTranscription.text;
      this.callbacks.onCaption({
        classroomId,
        lang: "ta" as LanguageCode,
        source: "input",
        text: stream.inputBuffer,
        isFinal: Boolean(content.turnComplete),
        seq: this.nextSeq(classroomId),
        timestamp: new Date().toISOString(),
        mode: "cumulative",
        turnId: stream.inputTurnId,
      });
    }

    if (content.outputTranscription?.text) {
      stream.outputBuffer += content.outputTranscription.text;
      this.callbacks.onCaption({
        classroomId,
        lang: stream.lang,
        source: "translated",
        text: stream.outputBuffer,
        isFinal: Boolean(content.turnComplete),
        seq: this.nextSeq(classroomId),
        timestamp: new Date().toISOString(),
        mode: "cumulative",
        turnId: stream.outputTurnId,
      });
    }

    if (content.modelTurn?.parts) {
      for (const part of content.modelTurn.parts) {
        const b64 = part.inlineData?.data;
        if (!b64) continue;
        const buf = Buffer.from(b64, "base64");
        // Filter empty/4-byte zero padding chunks per documented Live Translate guidance
        if (buf.length <= 4) continue;
        if (stream.lastAudioOutAt === null) {
          const refStart = this.lastSpeechSentAt.get(classroomId) ?? stream.startedAt;
          this.callbacks.onLatency(classroomId, stream.lang, Date.now() - refStart);
        }
        stream.lastAudioOutAt = Date.now();
        this.callbacks.onAudio(classroomId, stream.lang, buf);
      }
    }

    if (content.turnComplete) {
      if (stream.inputBuffer.trim()) stream.inputTurnId += 1;
      if (stream.outputBuffer.trim()) stream.outputTurnId += 1;
      stream.outputBuffer = "";
      stream.inputBuffer = "";
    }
  }

  /** Forward one 16 kHz 16-bit LE mono PCM frame (~3,200 bytes) to all active upstream language sessions. */
  forwardTeacherPcm(classroomId: string, pcm16k: Buffer): void {
    const now = Date.now();
    this.lastTeacherAudioAt.set(classroomId, now);
    if (!this.lastSpeechSentAt.has(classroomId)) {
      this.lastSpeechSentAt.set(classroomId, now);
    }
    this.resetSilenceWatchdog(classroomId);

    const roomMap = this.rooms.get(classroomId);
    if (!roomMap || roomMap.size === 0) return;

    const b64 = pcm16k.toString("base64");
    for (const [lang, stream] of [...roomMap.entries()]) {
      if (stream.closed) continue;
      try {
        stream.session.sendRealtimeInput({
          audio: { data: b64, mimeType: "audio/pcm;rate=16000" },
        });
      } catch {
        stream.closed = true;
        if (stream.idleTimer) clearTimeout(stream.idleTimer);
        if (roomMap.get(lang) === stream) {
          roomMap.delete(lang);
        }
        this.callbacks.onMetricsChange(classroomId);
      }
    }
  }

  private resetSilenceWatchdog(classroomId: string): void {
    const prev = this.silenceTimers.get(classroomId);
    if (prev) clearTimeout(prev);
    const timer = setTimeout(() => {
      this.callbacks.onNotice(
        classroomId,
        "Teacher audio idle for 90s — closing translation streams to avoid inactivity timeout."
      );
      this.callbacks.onSilenceClose?.(classroomId);
      void this.closeAllForRoom(classroomId);
    }, config.silenceWatchdogMs);
    timer.unref();
    this.silenceTimers.set(classroomId, timer);
  }

  scheduleIdleClose(classroomId: string, lang: TargetTranslateLanguage): void {
    const stream = this.rooms.get(classroomId)?.get(lang);
    if (!stream || stream.closed || stream.idleTimer) return;
    stream.idleTimer = setTimeout(() => {
      void this.closeStream(classroomId, lang);
    }, config.zeroListenerIdleCloseMs);
  }

  async closeStream(classroomId: string, lang: TargetTranslateLanguage): Promise<void> {
    const roomMap = this.rooms.get(classroomId);
    const stream = roomMap?.get(lang);
    if (!stream) return;
    if (stream.idleTimer) clearTimeout(stream.idleTimer);
    stream.closed = true;
    roomMap?.delete(lang);
    try {
      stream.session.close();
    } catch {
      // ignore close errors on already-terminated WS
    }
    this.callbacks.onMetricsChange(classroomId);
  }

  async closeAllForRoom(classroomId: string): Promise<void> {
    // Advance epoch first so any in-flight openStreamInternal cancels cleanly on completion
    this.roomEpochs.set(classroomId, (this.roomEpochs.get(classroomId) ?? 0) + 1);
    const timer = this.silenceTimers.get(classroomId);
    if (timer) {
      clearTimeout(timer);
      this.silenceTimers.delete(classroomId);
    }
    this.lastSpeechSentAt.delete(classroomId);
    this.seqByRoom.delete(classroomId);
    this.lastTeacherAudioAt.delete(classroomId);
    const roomMap = this.rooms.get(classroomId);
    if (!roomMap) return;
    for (const lang of [...roomMap.keys()]) {
      await this.closeStream(classroomId, lang);
    }
    this.rooms.delete(classroomId);
    this.callbacks.onMetricsChange(classroomId);
  }

  async shutdownAll(): Promise<void> {
    for (const classroomId of [...this.rooms.keys()]) {
      await this.closeAllForRoom(classroomId);
    }
  }
}
