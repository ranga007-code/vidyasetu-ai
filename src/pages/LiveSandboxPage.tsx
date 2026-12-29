import { useCallback, useEffect, useRef, useState } from "react";
import { io, type Socket } from "socket.io-client";
import {
  ArrowLeft,
  Clock,
  Headphones,
  Loader2,
  Mic,
  Play,
  Radio,
  ShieldCheck,
  Sparkles,
  Square,
  Volume2,
  VolumeX,
} from "lucide-react";
import { MultimodalExplorer } from "../components/MultimodalExplorer";
import { SandboxQuizCard } from "../components/SandboxQuizCard";
import {
  applyCaptionEvent,
  clearAllCaptions,
  clearCaptionChannel,
  createCaptionStore,
  getChannelEntries,
  type CaptionStore,
} from "@shared/captions";
import { AppHeader, Badge, Button, Card, ErrorState, LoadingState } from "../components/ui";
import {
  PcmPlaybackQueue,
  startTeacherMicCapture,
  type MicCaptureController,
} from "../lib/audio";

type SandboxMode = "voice" | "multimodal";
type SandboxTargetLang = "hi" | "en";
type InputSource = "mic" | "sample";
type Phase = "idle" | "starting" | "live" | "ended";

interface SandboxStatus {
  enabled: boolean;
  geminiReady: boolean;
  busy: boolean;
  retryAfterSec: number;
  maxDurationSec: number;
  dailyRemaining: number;
}

const SAMPLE_AUDIO_URL = "/audio/preview-ta.m4a";
const CHUNK_SAMPLES = 1600; // 100 ms @ 16 kHz mono PCM16 = 3,200 bytes
/** 4.5s of trailing 16 kHz silence lets Gemini Live Translate flush the final clause ("3 amperes") in both HI & EN. */
const TAIL_SILENCE_CHUNKS = 45;

async function decodeSampleToPcm16k(url: string): Promise<ArrayBuffer[]> {
  const res = await fetch(url);
  if (!res.ok) throw new Error("Could not load synthetic Tamil lesson sample.");
  const raw = await res.arrayBuffer();

  const decodeCtx = new AudioContext();
  let decoded: AudioBuffer;
  try {
    decoded = await decodeCtx.decodeAudioData(raw.slice(0));
  } finally {
    await decodeCtx.close();
  }

  const targetFrames = Math.ceil(decoded.duration * 16000);
  const offline = new OfflineAudioContext(1, targetFrames, 16000);
  const src = offline.createBufferSource();
  src.buffer = decoded;
  src.connect(offline.destination);
  src.start(0);
  const resampled = await offline.startRendering();
  const floats = resampled.getChannelData(0);

  const chunks: ArrayBuffer[] = [];
  for (let offset = 0; offset < floats.length; offset += CHUNK_SAMPLES) {
    const end = Math.min(offset + CHUNK_SAMPLES, floats.length);
    const frameCount = end - offset;
    const pcm = new Int16Array(frameCount);
    for (let i = 0; i < frameCount; i++) {
      const s = Math.max(-1, Math.min(1, floats[offset + i]));
      pcm[i] = s < 0 ? Math.round(s * 32768) : Math.round(s * 32767);
    }
    chunks.push(pcm.buffer);
  }
  return chunks;
}

export function LiveSandboxPage({ onNavigate }: { onNavigate: (path: string) => void }) {
  const [sandboxMode, setSandboxMode] = useState<SandboxMode>("voice");
  const [status, setStatus] = useState<SandboxStatus | null>(null);
  const [statusLoading, setStatusLoading] = useState(true);
  const [statusError, setStatusError] = useState<string | null>(null);

  const [targetLang, setTargetLang] = useState<SandboxTargetLang>("hi");
  const [inputSource, setInputSource] = useState<InputSource>("mic");
  const [consent, setConsent] = useState(false);

  const [phase, setPhase] = useState<Phase>("idle");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [endReason, setEndReason] = useState<string | null>(null);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [quizToken, setQuizToken] = useState<string | null>(null);
  const [remainingSec, setRemainingSec] = useState<number>(60);
  const [micLevel, setMicLevel] = useState<number>(0);
  const [sampleProgress, setSampleProgress] = useState<number>(0);
  const [latencyMs, setLatencyMs] = useState<number | null>(null);
  const [audioMuted, setAudioMuted] = useState(false);
  const [captionStore, setCaptionStore] = useState<CaptionStore>(() => createCaptionStore(30));
  const [samplePlaying, setSamplePlaying] = useState(false);

  const socketRef = useRef<Socket | null>(null);
  const micRef = useRef<MicCaptureController | null>(null);
  const playbackRef = useRef<PcmPlaybackQueue | null>(null);
  const sampleTimerRef = useRef<number | null>(null);
  const countdownTimerRef = useRef<number | null>(null);
  const endsAtMsRef = useRef<number>(0);
  const captionScrollRef = useRef<HTMLDivElement | null>(null);
  const stickToBottomRef = useRef<boolean>(true);
  const targetLangRef = useRef<SandboxTargetLang>(targetLang);
  targetLangRef.current = targetLang;
  const mountedRef = useRef(true);

  useEffect(() => {
    const el = captionScrollRef.current;
    if (!el || !stickToBottomRef.current) return;
    el.scrollTop = el.scrollHeight;
  }, [captionStore]);

  const fetchStatus = useCallback(async () => {
    try {
      setStatusError(null);
      const res = await fetch("/api/sandbox/status");
      if (!res.ok) throw new Error("Could not check sandbox availability.");
      const data = (await res.json()) as SandboxStatus;
      if (mountedRef.current) setStatus(data);
    } catch (err) {
      if (mountedRef.current) {
        setStatusError(err instanceof Error ? err.message : "Sandbox status unavailable.");
      }
    } finally {
      if (mountedRef.current) setStatusLoading(false);
    }
  }, []);

  const cleanupResources = useCallback(() => {
    if (sampleTimerRef.current !== null) {
      window.clearInterval(sampleTimerRef.current);
      sampleTimerRef.current = null;
    }
    if (countdownTimerRef.current !== null) {
      window.clearInterval(countdownTimerRef.current);
      countdownTimerRef.current = null;
    }
    if (micRef.current) {
      try {
        micRef.current.stop();
      } catch {
        // ignore double-stop
      }
      micRef.current = null;
    }
    if (socketRef.current) {
      socketRef.current.removeAllListeners();
      socketRef.current.disconnect();
      socketRef.current = null;
    }
    if (playbackRef.current) {
      playbackRef.current.close();
      playbackRef.current = null;
    }
    setMicLevel(0);
    setSamplePlaying(false);
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    void fetchStatus();
    return () => {
      mountedRef.current = false;
      cleanupResources();
    };
  }, [fetchStatus, cleanupResources]);

  const stopSession = useCallback(
    (reason = "Session ended.") => {
      const sock = socketRef.current;
      if (sock?.connected) {
        sock.emit("sandbox:stop");
      }
      cleanupResources();
      if (mountedRef.current) {
        setPhase("ended");
        setEndReason(reason);
        void fetchStatus();
      }
    },
    [cleanupResources, fetchStatus]
  );

  const handleLangChange = (nextLang: SandboxTargetLang) => {
    setTargetLang(nextLang);
    targetLangRef.current = nextLang;
    // Clear stale translated captions from the previous language while keeping Tamil source history
    setCaptionStore((prev) => clearCaptionChannel(prev, "translated"));
    if (phase === "live" && socketRef.current?.connected) {
      socketRef.current.emit("sandbox:lang", { targetLang: nextLang });
      setLatencyMs(null);
    }
  };

  const toggleMute = () => {
    const next = !audioMuted;
    setAudioMuted(next);
    playbackRef.current?.setMuted(next);
  };

  const startSession = async () => {
    if (!consent) {
      setError("Please confirm audio processing consent before starting the sandbox.");
      return;
    }
    setError(null);
    setNotice(null);
    setEndReason(null);
    setQuizToken(null);
    setCaptionStore(createCaptionStore(30));
    setLatencyMs(null);
    setSampleProgress(0);
    setPhase("starting");

    // Pre-unlock playback AudioContext on user gesture so translated audio plays automatically
    const playback = new PcmPlaybackQueue();
    playback.setMuted(audioMuted);
    try {
      await playback.unlock();
    } catch {
      // captions remain visible even if browser blocks audio output
    }
    playbackRef.current = playback;

    let sampleChunks: ArrayBuffer[] | null = null;
    if (inputSource === "sample") {
      try {
        sampleChunks = await decodeSampleToPcm16k(SAMPLE_AUDIO_URL);
      } catch (err) {
        cleanupResources();
        setPhase("idle");
        setError(err instanceof Error ? err.message : "Could not load Tamil sample audio.");
        return;
      }
    }

    let ticket: string;
    let maxDurationSec = 60;
    try {
      const res = await fetch("/api/sandbox/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ targetLang, consentAccepted: true }),
      });
      const data = (await res.json()) as {
        error?: string;
        sessionId?: string;
        ticket?: string;
        quizToken?: string;
        maxDurationSec?: number;
      };
      if (!res.ok || !data.ticket) {
        throw new Error(data.error ?? "Could not start sandbox session.");
      }
      ticket = data.ticket;
      maxDurationSec = data.maxDurationSec ?? 60;
      setSessionId(data.sessionId ?? null);
      setQuizToken(data.quizToken ?? null);
      setRemainingSec(maxDurationSec);
    } catch (err) {
      cleanupResources();
      setPhase("idle");
      setError(err instanceof Error ? err.message : "Could not start sandbox session.");
      void fetchStatus();
      return;
    }

    const socket = io(`${window.location.origin}/sandbox`, {
      auth: { ticket },
      transports: ["websocket", "polling"],
      reconnection: false,
    });
    socketRef.current = socket;

    const beginAudioStreaming = async () => {
      if (inputSource === "mic") {
        try {
          const mic = await startTeacherMicCapture(
            (pcm16k, level) => {
              if (!socket.connected) return;
              socket.emit("sandbox:audio:chunk", pcm16k);
              setMicLevel(level);
            },
            (msg) => {
              setError(`Microphone error: ${msg}`);
              stopSession("Microphone access unavailable.");
            }
          );
          micRef.current = mic;
        } catch (err) {
          const msg = err instanceof Error ? err.message : "Microphone permission denied.";
          setError(`Microphone access denied or unavailable: ${msg}`);
          stopSession("Microphone permission denied.");
        }
      } else if (sampleChunks && sampleChunks.length > 0) {
        setSamplePlaying(true);
        const silenceChunk = new ArrayBuffer(CHUNK_SAMPLES * 2);
        const totalSpeech = sampleChunks.length;
        const totalWithTail = totalSpeech + TAIL_SILENCE_CHUNKS;
        let idx = 0;
        sampleTimerRef.current = window.setInterval(() => {
          if (!socket.connected) {
            if (sampleTimerRef.current !== null) {
              window.clearInterval(sampleTimerRef.current);
              sampleTimerRef.current = null;
            }
            return;
          }
          if (idx >= totalWithTail) {
            if (sampleTimerRef.current !== null) {
              window.clearInterval(sampleTimerRef.current);
              sampleTimerRef.current = null;
            }
            setSamplePlaying(false);
            setSampleProgress(100);
            setNotice("Sample finished streaming (with tail flush).");
            return;
          }
          if (idx < totalSpeech) {
            socket.emit("sandbox:audio:chunk", sampleChunks[idx]);
            setSampleProgress(Math.round(((idx + 1) / totalSpeech) * 100));
          } else {
            if (idx === totalSpeech) {
              setNotice("Flushing final sentence with brief silence…");
            }
            socket.emit("sandbox:audio:chunk", silenceChunk);
          }
          idx += 1;
        }, 100);
      }
    };

    socket.on("sandbox:ready", (payload: { endsAtMs: number; maxDurationSec: number }) => {
      if (!mountedRef.current) return;
      endsAtMsRef.current = payload.endsAtMs;
      setRemainingSec(Math.max(0, Math.ceil((payload.endsAtMs - Date.now()) / 1000)));
      setPhase("live");

      countdownTimerRef.current = window.setInterval(() => {
        const left = Math.max(0, Math.ceil((endsAtMsRef.current - Date.now()) / 1000));
        setRemainingSec(left);
      }, 250);

      void beginAudioStreaming();
    });

    socket.on(
      "sandbox:audio",
      (payload: { lang: string; sampleRate: number; pcm: ArrayBuffer | Uint8Array }) => {
        playbackRef.current?.enqueue(payload.pcm, payload.sampleRate || 24000);
      }
    );

    socket.on(
      "sandbox:caption",
      (payload: {
        lang: "ta" | "hi" | "en";
        source: "input" | "translated";
        text: string;
        isFinal: boolean;
        seq?: number;
        mode?: "cumulative" | "incremental";
        turnId?: number;
      }) => {
        if (!mountedRef.current || !payload.text?.trim()) return;
        // Ignore stale translated captions arriving from a previously selected target language
        if (payload.source === "translated" && payload.lang !== targetLangRef.current) return;
        setCaptionStore((prev) =>
          applyCaptionEvent(prev, {
            source: payload.source,
            lang: payload.lang,
            text: payload.text,
            isFinal: Boolean(payload.isFinal),
            seq: payload.seq ?? 0,
            mode: payload.mode ?? "cumulative",
            turnId: payload.turnId ?? 1,
          })
        );
      }
    );

    socket.on("sandbox:latency", (payload: { lang: string; ms: number }) => {
      if (mountedRef.current) setLatencyMs(payload.ms);
    });

    socket.on("sandbox:notice", (payload: { message: string }) => {
      if (mountedRef.current && payload.message) setNotice(payload.message);
    });

    socket.on("sandbox:ended", (payload: { reason?: string }) => {
      cleanupResources();
      if (mountedRef.current) {
        setPhase("ended");
        setEndReason(payload?.reason ?? "Sandbox session ended.");
        void fetchStatus();
      }
    });

    socket.on("connect_error", (err) => {
      cleanupResources();
      if (mountedRef.current) {
        setPhase("idle");
        setError(err.message || "Could not connect to live sandbox stream.");
        void fetchStatus();
      }
    });
  };

  const resetSandbox = () => {
    cleanupResources();
    setPhase("idle");
    setError(null);
    setNotice(null);
    setEndReason(null);
    setQuizToken(null);
    setCaptionStore((prev) => clearAllCaptions(prev));
    setLatencyMs(null);
    setSampleProgress(0);
    setSessionId(null);
    void fetchStatus();
  };

  const unavailable = status && (!status.enabled || !status.geminiReady || status.dailyRemaining <= 0);
  const busyNow = Boolean(status?.busy) && phase === "idle";
  const sourceEntries = getChannelEntries(captionStore, "input", "ta");
  const translatedEntries = getChannelEntries(captionStore, "translated", targetLang);
  const hasAnyCaptions = sourceEntries.length > 0 || translatedEntries.length > 0;

  return (
    <div className="min-h-screen bg-[#f8f9f7] text-slate-900">
      <AppHeader
        onHome={() => onNavigate("/")}
        subtitle="Live AI Judge Sandbox"
        right={
          <>
            <Button variant="ghost" size="sm" onClick={() => onNavigate("/demo")}>
              Recorded Demo
            </Button>
            <Button variant="secondary" size="sm" onClick={() => onNavigate("/")}>
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              Home
            </Button>
          </>
        }
      />

      <main id="main-content" className="mx-auto max-w-4xl px-4 py-6 sm:px-6 sm:py-8">
        {/* Honest disclosure banner */}
        <section className="mb-5 rounded-2xl border border-[#0f6b6b]/25 bg-[#0d2b2b] p-5 text-[#e6f4f4] shadow-md">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="max-w-2xl">
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone="emerald">
                  {sandboxMode === "voice"
                    ? "Real Gemini 4 Live Translate"
                    : "Real Gemini 4 Hydrogen"}
                </Badge>
                <span className="text-[11px] font-medium text-[#9fd2cf]">
                  Isolated judge sandbox · No login required
                </span>
              </div>
              <h1 className="mt-2.5 text-xl font-bold tracking-tight text-white sm:text-2xl">
                {sandboxMode === "voice"
                  ? "Try Live AI Translation"
                  : "Multimodal Learning Explorer (Live)"}
              </h1>
              <p className="mt-1.5 text-sm leading-relaxed text-[#cce4e3]">
                {sandboxMode === "voice"
                  ? "Speak Tamil into your microphone or stream the synthetic Ohm's Law sample to experience real-time Hindi or English voice translation and captions."
                  : "Select one of four approved educational samples and run real Gemini 4 Hydrogen multimodal analysis — concepts, formulas, verified math, trilingual explanations, and a check question."}
              </p>
            </div>
            <div className="flex shrink-0 flex-col items-start gap-1 rounded-xl border border-[#2a5c5c] bg-[#133939] px-3.5 py-2.5 text-xs text-[#d6eceb] sm:items-end">
              <span className="inline-flex items-center gap-1.5 font-semibold text-white">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-300" aria-hidden="true" />
                Strict Sandbox Limits
              </span>
              {sandboxMode === "voice" ? (
                <>
                  <span>Max {status?.maxDurationSec ?? 60}s per session</span>
                  <span>1 global active session</span>
                  <span>No classroom data saved</span>
                </>
              ) : (
                <>
                  <span>Predefined samples only</span>
                  <span>No uploads or custom prompts</span>
                  <span>No classroom data saved</span>
                </>
              )}
            </div>
          </div>
        </section>

        {/* Contextual two-mode switcher */}
        <div
          role="tablist"
          aria-label="Live AI Sandbox mode"
          onKeyDown={(e) => {
            if (e.key === "ArrowLeft" || e.key === "ArrowRight" || e.key === "Home" || e.key === "End") {
              e.preventDefault();
              const next =
                e.key === "Home"
                  ? "voice"
                  : e.key === "End"
                    ? "multimodal"
                    : sandboxMode === "voice"
                      ? "multimodal"
                      : "voice";
              setSandboxMode(next);
              document.getElementById(next === "voice" ? "sandbox-tab-voice" : "sandbox-tab-multimodal")?.focus();
            }
          }}
          className="mb-6 grid grid-cols-1 gap-2 rounded-2xl border border-slate-200 bg-white p-1.5 sm:grid-cols-2"
        >
          <button
            id="sandbox-tab-voice"
            type="button"
            role="tab"
            aria-selected={sandboxMode === "voice"}
            aria-controls="sandbox-tabpanel"
            tabIndex={sandboxMode === "voice" ? 0 : -1}
            onClick={() => setSandboxMode("voice")}
            className={`flex min-h-[48px] items-center justify-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0f6b6b] sm:text-sm ${
              sandboxMode === "voice"
                ? "bg-[#0b4f4f] text-white shadow-xs"
                : "text-slate-700 hover:bg-slate-100"
            }`}
          >
            <Radio className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Live Voice Translation</span>
            <span className="hidden text-[11px] font-medium opacity-80 sm:inline">
              · Live Translate
            </span>
          </button>
          <button
            id="sandbox-tab-multimodal"
            type="button"
            role="tab"
            aria-selected={sandboxMode === "multimodal"}
            aria-controls="sandbox-tabpanel"
            tabIndex={sandboxMode === "multimodal" ? 0 : -1}
            onClick={() => setSandboxMode("multimodal")}
            className={`flex min-h-[48px] items-center justify-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0f6b6b] sm:text-sm ${
              sandboxMode === "multimodal"
                ? "bg-[#0b4f4f] text-white shadow-xs"
                : "text-slate-700 hover:bg-slate-100"
            }`}
          >
            <Sparkles className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Multimodal Learning</span>
            <span className="hidden text-[11px] font-medium opacity-80 sm:inline">
              · Hydrogen
            </span>
          </button>
        </div>

        <div
          id="sandbox-tabpanel"
          role="tabpanel"
          aria-labelledby={sandboxMode === "voice" ? "sandbox-tab-voice" : "sandbox-tab-multimodal"}
        >
        {sandboxMode === "multimodal" ? (
          <MultimodalExplorer mode="live" onNavigate={onNavigate} />
        ) : (
        <>

        {statusLoading && <LoadingState message="Checking Live AI Sandbox availability…" />}
        {statusError && <ErrorState message={statusError} />}

        {unavailable && (
          <Card className="mb-6 border-amber-200 bg-amber-50/70 p-5">
            <p className="text-sm font-semibold text-amber-950">
              {!status.enabled
                ? "Live AI Sandbox is temporarily paused."
                : !status.geminiReady
                  ? "Live translation service is currently unconfigured."
                  : "Daily sandbox usage cap reached for today (UTC)."}
            </p>
            <p className="mt-1 text-xs text-amber-900">
              You can still explore the complete interactive workflow with prerecorded Gemini audio
              in our public demo.
            </p>
            <div className="mt-3">
              <Button variant="primary" size="sm" onClick={() => onNavigate("/demo")}>
                Open interactive recorded demo
              </Button>
            </div>
          </Card>
        )}

        {busyNow && !unavailable && (
          <Card className="mb-6 border-amber-200 bg-amber-50/70 p-5">
            <p className="text-sm font-semibold text-amber-950">
              Sandbox is currently in use by another visitor.
            </p>
            <p className="mt-1 text-xs text-amber-900">
              Only 1 live Gemini session runs globally at a time. Estimated wait:{" "}
              <strong>{status?.retryAfterSec ?? 60}s</strong>.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button variant="secondary" size="sm" onClick={() => void fetchStatus()}>
                Refresh availability
              </Button>
              <Button variant="ghost" size="sm" onClick={() => onNavigate("/demo")}>
                Try recorded demo meanwhile
              </Button>
            </div>
          </Card>
        )}

        {error && (
          <div className="mb-5">
            <ErrorState message={error} />
          </div>
        )}

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* Controls panel */}
          <Card className="p-5 lg:col-span-5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-slate-900">Session Setup</h2>
              {status && (
                <Badge tone="teal">
                  {status.dailyRemaining} left today
                </Badge>
              )}
            </div>

            {/* Target language */}
            <fieldset className="mt-4">
              <legend className="mb-2 text-xs font-semibold text-slate-800">
                Translate Tamil speech into
              </legend>
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    { code: "hi", native: "हिन्दी", sub: "Hindi" },
                    { code: "en", native: "English", sub: "English" },
                  ] as const
                ).map((item) => {
                  const active = targetLang === item.code;
                  return (
                    <button
                      key={item.code}
                      type="button"
                      aria-pressed={active}
                      onClick={() => handleLangChange(item.code)}
                      className={`min-h-[54px] rounded-xl border-2 px-3 py-2 text-center transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0f6b6b] ${
                        active
                          ? "border-[#0b4f4f] bg-[#eef7f6] text-[#0b4f4f]"
                          : "border-slate-200 bg-white text-slate-700 hover:border-slate-300"
                      }`}
                    >
                      <span lang={item.code} className={`block text-base font-bold lang-${item.code}`}>
                        {item.native}
                      </span>
                      <span className="block text-[11px] font-medium text-slate-500">
                        {item.sub}
                      </span>
                    </button>
                  );
                })}
              </div>
              <p className="mt-1.5 text-[11px] leading-relaxed text-slate-600">
                Tip: Switch languages <strong>between sentences</strong> so Gemini keeps full
                sentence context. At most 2 upstream streams are ever opened.
              </p>
            </fieldset>

            {/* Input source */}
            <fieldset className="mt-5" disabled={phase === "live" || phase === "starting"}>
              <legend className="mb-2 text-xs font-semibold text-slate-800">
                Tamil audio input
              </legend>
              <div className="space-y-2">
                <button
                  type="button"
                  aria-pressed={inputSource === "mic"}
                  onClick={() => setInputSource("mic")}
                  className={`flex min-h-[52px] w-full items-center gap-3 rounded-xl border-2 px-3.5 py-2.5 text-left transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0f6b6b] disabled:opacity-60 ${
                    inputSource === "mic"
                      ? "border-[#0b4f4f] bg-[#eef7f6] text-[#0b4f4f]"
                      : "border-slate-200 bg-white text-slate-700 hover:border-slate-300"
                  }`}
                >
                  <Mic className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <div className="min-w-0">
                    <span className="block text-xs font-bold">Live Tamil Microphone</span>
                    <span className="block text-[11px] text-slate-600">
                      Real-time browser microphone capture
                    </span>
                  </div>
                </button>
                <button
                  type="button"
                  aria-pressed={inputSource === "sample"}
                  onClick={() => setInputSource("sample")}
                  className={`flex min-h-[52px] w-full items-center gap-3 rounded-xl border-2 px-3.5 py-2.5 text-left transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0f6b6b] disabled:opacity-60 ${
                    inputSource === "sample"
                      ? "border-[#0b4f4f] bg-[#eef7f6] text-[#0b4f4f]"
                      : "border-slate-200 bg-white text-slate-700 hover:border-slate-300"
                  }`}
                >
                  <Play className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <div className="min-w-0">
                    <span className="block text-xs font-bold">Synthetic Tamil Lesson Sample</span>
                    <span className="block text-[11px] text-slate-500">
                      No mic needed — streams Ohm&apos;s Law clip (~15.6s)
                    </span>
                  </div>
                </button>
              </div>
            </fieldset>

            {/* Consent */}
            {phase === "idle" && (
              <label className="mt-5 flex cursor-pointer items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs leading-relaxed text-slate-700">
                <input
                  type="checkbox"
                  checked={consent}
                  onChange={(e) => setConsent(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-slate-300 accent-[#0b4f4f]"
                />
                <span>
                  I consent to sending live {inputSource === "mic" ? "microphone" : "sample"} audio
                  to Google Gemini 4 Live Translate for up to{" "}
                  {status?.maxDurationSec ?? 60} seconds. Audio is not stored by VidyaSetu AI.
                </span>
              </label>
            )}

            {/* Primary actions */}
            <div className="mt-5 space-y-2.5">
              {phase === "idle" && (
                <Button
                  size="lg"
                  className="w-full"
                  disabled={Boolean(unavailable) || busyNow || !consent}
                  onClick={() => void startSession()}
                >
                  <Radio className="h-4 w-4" aria-hidden="true" />
                  Start Live Sandbox
                </Button>
              )}

              {phase === "starting" && (
                <Button size="lg" className="w-full" disabled>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  Connecting to Gemini…
                </Button>
              )}

              {phase === "live" && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5">
                    <span className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-900">
                      <Clock className="h-4 w-4" aria-hidden="true" />
                      Time remaining
                    </span>
                    <span
                      className="font-mono text-base font-bold text-emerald-900 tabular-nums"
                      aria-live="off"
                    >
                      {remainingSec}s
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <Button variant="secondary" onClick={toggleMute}>
                      {audioMuted ? (
                        <VolumeX className="h-4 w-4" aria-hidden="true" />
                      ) : (
                        <Volume2 className="h-4 w-4" aria-hidden="true" />
                      )}
                      {audioMuted ? "Unmute" : "Mute audio"}
                    </Button>
                    <Button variant="danger" onClick={() => stopSession("Stopped by user.")}>
                      <Square className="h-3.5 w-3.5" aria-hidden="true" />
                      Stop &amp; close
                    </Button>
                  </div>
                </div>
              )}

              {phase === "ended" && (
                <div className="space-y-2.5">
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700">
                    <p className="font-semibold text-slate-900">Session closed cleanly</p>
                    <p className="mt-0.5">{endReason ?? "All streams were released."}</p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button className="flex-1" onClick={resetSandbox}>
                      Run another session
                    </Button>
                    <Button variant="secondary" onClick={() => onNavigate("/demo")}>
                      Full Q1 → Q2 demo
                    </Button>
                  </div>
                </div>
              )}
            </div>

            {phase === "live" && (
              <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-3">
                <div className="flex items-center justify-between text-[11px] font-semibold text-slate-600">
                  <span>{inputSource === "mic" ? "Microphone level" : "Sample stream progress"}</span>
                  <span className="tabular-nums">
                    {inputSource === "mic"
                      ? `${Math.min(100, Math.round(micLevel * 180))}%`
                      : samplePlaying
                        ? `${sampleProgress}%`
                        : `${sampleProgress}% (done)`}
                  </span>
                </div>
                <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-slate-200">
                  <div
                    className="h-full rounded-full bg-[#0f6b6b] transition-all duration-100"
                    style={{
                      width: `${
                        inputSource === "mic"
                          ? Math.min(100, Math.round(micLevel * 180))
                          : sampleProgress
                      }%`,
                    }}
                  />
                </div>
                {(latencyMs !== null || sessionId) && (
                  <details className="mt-2.5 text-[11px] text-slate-600">
                    <summary className="cursor-pointer font-semibold text-[#0b4f4f] hover:underline">
                      Technical diagnostics
                    </summary>
                    <div className="mt-1.5 space-y-0.5 rounded-lg border border-slate-200 bg-white px-2.5 py-2">
                      {latencyMs !== null && (
                        <p>
                          First output latency: <strong>{latencyMs} ms</strong>
                        </p>
                      )}
                      {sessionId && (
                        <p className="font-mono text-[10px] text-slate-600">
                          Isolated session: {sessionId}
                        </p>
                      )}
                    </div>
                  </details>
                )}
              </div>
            )}
          </Card>

          {/* Live transcript & audio output */}
          <Card className="flex min-h-[340px] flex-col p-5 lg:col-span-7">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <Headphones className="h-4 w-4 text-[#0b4f4f]" aria-hidden="true" />
                <h2 className="text-sm font-bold text-slate-900">
                  Live Translated Captions &amp; Audio
                </h2>
              </div>
              <Badge tone={phase === "live" ? "emerald" : phase === "starting" ? "teal" : "slate"}>
                {phase === "live"
                  ? `Translating → ${targetLang === "hi" ? "हिन्दी" : "English"}`
                  : phase === "starting"
                    ? "Connecting…"
                    : phase === "ended"
                      ? "Completed"
                      : "Idle"}
              </Badge>
            </div>

            {notice && (() => {
              const isSuccessNotice = /connected|finished streaming/i.test(notice);
              return (
                <p
                  role="status"
                  className={`mt-3 rounded-xl border px-3 py-2 text-xs font-medium ${
                    isSuccessNotice
                      ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                      : "border-amber-200 bg-amber-50 text-amber-950"
                  }`}
                >
                  {notice}
                </p>
              );
            })()}

            <div
              ref={captionScrollRef}
              onScroll={(e) => {
                const el = e.currentTarget;
                stickToBottomRef.current =
                  el.scrollHeight - el.scrollTop - el.clientHeight < 48;
              }}
              className="mt-3 max-h-[420px] flex-1 overflow-y-auto pr-1"
              aria-live="polite"
              aria-relevant="additions text"
            >
              {!hasAnyCaptions ? (
                <div className="flex h-full min-h-[220px] flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50/70 px-4 py-8 text-center">
                  <Radio className="mb-2 h-5 w-5 text-slate-400" aria-hidden="true" />
                  <p className="text-sm font-semibold text-slate-700">
                    {phase === "live"
                      ? inputSource === "mic"
                        ? "Listening — speak a Tamil sentence…"
                        : "Streaming synthetic Tamil lesson to Gemini…"
                      : "Waiting to start live translation"}
                  </p>
                  <p className="mt-1 max-w-sm text-xs text-slate-500">
                    Real Gemini 4 Live Translate audio plays automatically when you start, and live
                    Tamil + translated captions appear in separate synchronized lanes below.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {/* Source Tamil Lane */}
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                    <span className="mb-2 block text-[11px] font-bold uppercase tracking-wide text-slate-500">
                      தமிழ் (Source)
                    </span>
                    <div className="space-y-2 text-sm leading-relaxed text-slate-800 lang-ta" lang="ta">
                      {sourceEntries.length === 0 ? (
                        <p className="text-xs text-slate-600">Waiting for Tamil speech…</p>
                      ) : (
                        sourceEntries.map((entry) => (
                          <p
                            key={entry.id}
                            className={entry.isFinal ? "text-slate-700" : "font-medium text-slate-950"}
                          >
                            {entry.text}
                            {!entry.isFinal && phase === "ended" && (
                              <span className="ml-1.5 text-[10px] font-semibold uppercase tracking-wide text-amber-800">
                                (caption incomplete)
                              </span>
                            )}
                          </p>
                        ))
                      )}
                    </div>
                  </div>

                  {/* Translated Target Language Lane */}
                  <div className="rounded-xl border border-[#0f6b6b]/25 bg-[#eef7f6] p-3.5">
                    <span className="mb-2 block text-[11px] font-bold uppercase tracking-wide text-[#0b4f4f]">
                      {targetLang === "hi" ? "हिन्दी (Translated)" : "English (Translated)"}
                    </span>
                    <div
                      className={`space-y-2 text-sm leading-relaxed text-slate-900 lang-${targetLang}`}
                      lang={targetLang}
                    >
                      {translatedEntries.length === 0 ? (
                        <p className="text-xs text-slate-500">Waiting for translation…</p>
                      ) : (
                        translatedEntries.map((entry) => (
                          <p
                            key={entry.id}
                            className={entry.isFinal ? "text-slate-800" : "font-semibold text-slate-950"}
                          >
                            {entry.text}
                          </p>
                        ))
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>

            <p className="mt-4 border-t border-slate-100 pt-3 text-[11px] leading-relaxed text-slate-600">
              Privacy note: Sandbox sessions are single-use and isolated from Teacher Studio, live
              classrooms, answer keys, and stored classroom records. Daily usage counters reset on
              server restart and are not guaranteed billing caps. Powered by Google Gemini.
            </p>
          </Card>
        </div>

        {/* Post-session transcript-grounded comprehension quiz (never substitutes Ohm's Law!) */}
        {phase === "ended" && quizToken && (
          <SandboxQuizCard
            quizToken={quizToken}
            defaultLang={targetLang}
            onNavigate={onNavigate}
          />
        )}
        </>
        )}
        </div>
      </main>
    </div>
  );
}
