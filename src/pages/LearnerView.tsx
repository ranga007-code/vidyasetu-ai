import { useCallback, useEffect, useRef, useState } from "react";
import type { Socket } from "socket.io-client";
import {
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Headphones,
  Subtitles,
  Volume2,
  VolumeX,
} from "lucide-react";
import type {
  CaptionEventPayload,
  ClassroomStatePayload,
  LanguageCode,
  OptionId,
} from "@shared/contracts";
import {
  applyCaptionEvent,
  clearAllCaptions,
  createCaptionStore,
  getChannelEntries,
  type CaptionStore,
} from "@shared/captions";
import { api, clearAuth, getAuthSession, saveAuth } from "../lib/api";
import { connectClassroomSocket } from "../lib/socket";
import { PcmPlaybackQueue } from "../lib/audio";
import { LEARNER_COPY } from "../lib/i18n";
import {
  AppHeader,
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Input,
  LanguageSelector,
  StatusPill,
} from "../components/ui";

export function LearnerView({
  initialClassroomId,
  initialToken,
  onInviteConsumed,
  onNavigate,
}: {
  initialClassroomId?: string;
  initialToken?: string;
  onInviteConsumed?: () => void;
  onNavigate: (path: string) => void;
}) {
  const invitePrefilled = Boolean(initialClassroomId && initialToken);
  const [session, setSession] = useState(() => getAuthSession());
  const [classroomId, setClassroomId] = useState(
    initialClassroomId ?? sessionStorage.getItem("vidyasetu_learner_room") ?? ""
  );
  const [inviteToken, setInviteToken] = useState(initialToken ?? "");
  const [showManualFields, setShowManualFields] = useState(!invitePrefilled);
  const [displayName, setDisplayName] = useState("");
  const [preferredLang, setPreferredLang] = useState<LanguageCode>("hi");
  const [captionsOnly, setCaptionsOnly] = useState(false);
  const [consentAccepted, setConsentAccepted] = useState(false);
  const [joining, setJoining] = useState(false);
  const [joinError, setJoinError] = useState<string | null>(null);

  const [state, setState] = useState<ClassroomStatePayload | null>(null);
  const [socketConnected, setSocketConnected] = useState(false);
  const [audioUnlocked, setAudioUnlocked] = useState(false);
  const [muted, setMuted] = useState(false);
  const [captionStore, setCaptionStore] = useState<CaptionStore>(() => createCaptionStore(30));
  const [submittingId, setSubmittingId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const socketRef = useRef<Socket | null>(null);
  const playerRef = useRef<PcmPlaybackQueue | null>(null);
  const captionsOnlyRef = useRef(captionsOnly);
  const mutedRef = useRef(muted);
  const preferredLangRef = useRef(preferredLang);
  captionsOnlyRef.current = captionsOnly;
  mutedRef.current = muted;
  preferredLangRef.current = preferredLang;
  const copy = LEARNER_COPY[preferredLang];

  // Sync route props when navigating between invite links inside the SPA
  useEffect(() => {
    if (initialClassroomId) setClassroomId(initialClassroomId);
    setInviteToken(initialToken ?? "");
    setShowManualFields(!(initialClassroomId && initialToken));
  }, [initialClassroomId, initialToken]);

  const refreshState = useCallback(async (id: string) => {
    const payload = await api.getState(id);
    setState(payload);
    setPreferredLang(payload.me.preferredLang);
    setCaptionsOnly(payload.me.captionsOnly);
  }, []);

  useEffect(() => {
    if (session?.role === "learner" && classroomId) {
      void refreshState(classroomId).catch((err: Error) => {
        if (/unauthorized|expired|forbidden|not found|401|403/i.test(err.message)) {
          clearAuth();
          sessionStorage.removeItem("vidyasetu_learner_room");
          setSession(null);
          setState(null);
        }
        setJoinError(err.message);
      });
    }
  }, [session?.role, classroomId, refreshState]);

  useEffect(() => {
    if (!session || session.role !== "learner" || !classroomId) return;
    if (!playerRef.current) playerRef.current = new PcmPlaybackQueue();

    const sock = connectClassroomSocket();
    socketRef.current = sock;

    sock.on("connect", () => {
      setSocketConnected(true);
      setCaptionStore((prev) => clearAllCaptions(prev));
      sock.emit("room:join", { classroomId });
    });
    sock.on("disconnect", () => {
      setSocketConnected(false);
      setCaptionStore((prev) => clearAllCaptions(prev));
    });

    sock.on("audio:pcm", (payload: { lang: LanguageCode; sampleRate: number; pcm: ArrayBuffer }) => {
      if (captionsOnlyRef.current || mutedRef.current) return;
      playerRef.current?.enqueue(payload.pcm, payload.sampleRate);
    });

    sock.on("caption:update", (evt: CaptionEventPayload) => {
      if (evt.lang !== preferredLangRef.current) return;
      setCaptionStore((prev) => applyCaptionEvent(prev, evt));
    });

    sock.on("pointer:update", (pointer) => {
      setState((prev) =>
        prev ? { ...prev, classroom: { ...prev.classroom, activePointer: pointer } } : prev
      );
    });

    sock.on("content:published", () => {
      void refreshState(classroomId);
    });

    sock.on("metrics:update", (metrics) => {
      setState((prev) => (prev ? { ...prev, metrics } : prev));
    });

    sock.on("system:notice", (p: { message?: string }) => {
      if (p?.message) setNotice(p.message);
    });

    return () => {
      sock.disconnect();
      socketRef.current = null;
      playerRef.current?.close();
      playerRef.current = null;
    };
  }, [session, classroomId, refreshState]);

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    setJoinError(null);
    setJoining(true);
    try {
      const res = await api.joinClassroom(classroomId.trim(), {
        inviteToken: inviteToken.trim(),
        displayName: displayName.trim(),
        preferredLang,
        captionsOnly,
        consentAccepted,
      });
      saveAuth(res.token, res.session);
      sessionStorage.setItem("vidyasetu_learner_room", classroomId.trim());
      setSession(res.session);
      setInviteToken("");
      onInviteConsumed?.();
    } catch (err) {
      setJoinError(err instanceof Error ? err.message : "Could not join classroom.");
    } finally {
      setJoining(false);
    }
  };

  const handlePreferenceChange = (lang: LanguageCode, nextCaptionsOnly: boolean) => {
    setPreferredLang(lang);
    preferredLangRef.current = lang;
    setCaptionsOnly(nextCaptionsOnly);
    setCaptionStore((prev) => clearAllCaptions(prev));
    socketRef.current?.emit("room:preference", { preferredLang: lang, captionsOnly: nextCaptionsOnly });
    if (classroomId) {
      void api.updatePreference(classroomId, lang, nextCaptionsOnly).catch(() => {});
    }
  };

  const handleUnlockAudio = async () => {
    if (!playerRef.current) playerRef.current = new PcmPlaybackQueue();
    try {
      const running = await playerRef.current.unlock();
      if (running) {
        setAudioUnlocked(true);
        setJoinError(null);
      } else {
        setJoinError("Audio playback is blocked by the browser. Tap Enable audio again.");
      }
    } catch {
      setJoinError("Could not start audio playback in this browser.");
    }
  };

  const handleSubmitOption = async (assessmentId: string, questionId: string, optionId: OptionId) => {
    setSubmittingId(assessmentId);
    setJoinError(null);
    try {
      await api.submitAnswer(classroomId, assessmentId, questionId, optionId);
      await refreshState(classroomId);
    } catch (err) {
      setJoinError(err instanceof Error ? err.message : "Submission failed.");
    } finally {
      setSubmittingId(null);
    }
  };

  /* --------------------------- Onboarding / Join -------------------------- */
  if (!session || session.role !== "learner" || !state) {
    return (
      <div className="min-h-screen bg-[#f8f9f7] text-slate-900">
        <AppHeader
          compact
          onHome={() => onNavigate("/")}
          right={
            <Button variant="ghost" size="sm" onClick={() => onNavigate("/")}>
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              Home
            </Button>
          }
        />

        <main id="main-content" className="mx-auto max-w-md px-4 py-6 sm:py-10">
          <Card className="p-5 sm:p-7">
            <h1 className={`text-xl font-bold text-slate-950 lang-${preferredLang}`}>
              {copy.joinTitle}
            </h1>
            <p className={`mt-1 text-sm text-slate-600 lang-${preferredLang}`}>
              {copy.joinSubtitle}
            </p>

            <form onSubmit={(e) => void handleJoin(e)} className="mt-5 space-y-4">
              <LanguageSelector
                value={preferredLang}
                onChange={setPreferredLang}
                legend={copy.chooseLanguage}
              />

              {invitePrefilled && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-900">
                  <div className="flex items-start gap-2">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
                    <span className={`lang-${preferredLang}`}>{copy.invitePrefilled}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowManualFields((v) => !v)}
                    className="mt-2 inline-flex items-center gap-1 py-1 text-[11px] font-semibold text-emerald-800 underline"
                  >
                    {showManualFields ? copy.hideManualFields : copy.showManualFields}
                    {showManualFields ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
                  </button>
                </div>
              )}

              {showManualFields && (
                <div className="space-y-3.5">
                  <Input
                    id="l-room"
                    label={copy.roomIdLabel}
                    value={classroomId}
                    onChange={(e) => setClassroomId(e.target.value)}
                    placeholder="cls_..."
                    required
                  />
                  <Input
                    id="l-token"
                    label={copy.inviteTokenLabel}
                    value={inviteToken}
                    onChange={(e) => setInviteToken(e.target.value)}
                    placeholder={copy.inviteTokenPlaceholder}
                    required
                  />
                </div>
              )}

              <Input
                id="l-name"
                label={copy.yourNameLabel}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder={copy.yourNamePlaceholder}
                required
              />

              <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                <input
                  type="checkbox"
                  checked={captionsOnly}
                  onChange={(e) => setCaptionsOnly(e.target.checked)}
                  className="mt-0.5 h-5 w-5 shrink-0 rounded border-slate-300 accent-[#0b4f4f]"
                />
                <span className={`lang-${preferredLang}`}>
                  <span className="block text-xs font-semibold text-slate-900">
                    {copy.captionsOnlyLabel}
                  </span>
                  <span className="mt-0.5 block text-[11px] text-slate-600">
                    {copy.captionsOnlyHint}
                  </span>
                </span>
              </label>

              <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-slate-200 bg-white p-3">
                <input
                  type="checkbox"
                  checked={consentAccepted}
                  onChange={(e) => setConsentAccepted(e.target.checked)}
                  className="mt-0.5 h-5 w-5 shrink-0 rounded border-slate-300 accent-[#0b4f4f]"
                  required
                />
                <span className={`text-xs leading-relaxed text-slate-800 lang-${preferredLang}`}>
                  {copy.consentLabel}{" "}
                  <span className="text-red-600" aria-hidden="true">*</span>
                </span>
              </label>

              {joinError && <ErrorState message={joinError} />}

              <Button type="submit" size="lg" className="w-full" disabled={joining}>
                <span className={`lang-${preferredLang}`}>
                  {joining ? "…" : copy.enterClassroom}
                </span>
              </Button>
            </form>
          </Card>
        </main>
      </div>
    );
  }

  /* ----------------------- Active Mobile Classroom ------------------------ */
  const activeMat = state.materials.find(
    (m) => m.materialId === state.classroom.activePointer.materialId
  );
  const teacherState = state.metrics.teacherAudioState;
  const statusPillState = !socketConnected
    ? "reconnecting"
    : teacherState === "live"
      ? "live"
      : teacherState === "muted"
        ? "muted"
        : "connected";

  return (
    <div className="min-h-screen bg-[#f8f9f7] pb-20 text-slate-900">
      <AppHeader
        compact
        onHome={() => onNavigate("/")}
        subtitle={state.classroom.title}
        right={
          <>
            <StatusPill
              state={statusPillState}
              label={!socketConnected ? copy.reconnecting : teacherState === "live" ? "Live" : copy.connected}
            />
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                // SEC-06: revoke signed session token server-side before clearing local state & socket
                void api.logout().catch(() => undefined).finally(() => {
                  clearAuth();
                  sessionStorage.removeItem("vidyasetu_learner_room");
                  setSession(null);
                  setState(null);
                });
              }}
            >
              {copy.leaveClassroom}
            </Button>
          </>
        }
      />

      <main id="main-content" className="mx-auto max-w-2xl space-y-4 px-4 pt-4">
        <h1 className="sr-only">{state.classroom.title}</h1>
        {state.classroom.status === "closed" && (
          <div
            role="status"
            className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm font-medium text-amber-900"
          >
            This classroom session has ended. Live audio and quiz submissions are now closed.
          </div>
        )}
        {notice && (
          <div
            role="status"
            className="rounded-xl border border-[#0f6b6b]/20 bg-[#eef7f6] px-3.5 py-2.5 text-xs text-[#0b4f4f]"
          >
            {notice}
          </div>
        )}
        {joinError && <ErrorState message={joinError} />}

        {/* Sticky audio & language control bar */}
        <Card className="sticky top-[62px] z-20 p-3.5 shadow-sm">
          <LanguageSelector
            value={preferredLang}
            onChange={(lang) => handlePreferenceChange(lang, captionsOnly)}
          />

          <div className="mt-3 flex flex-wrap gap-2">
            {!captionsOnly && !audioUnlocked && (
              <Button size="md" className="flex-1" onClick={() => void handleUnlockAudio()}>
                <Headphones className="h-4 w-4" aria-hidden="true" />
                <span className={`lang-${preferredLang}`}>{copy.enableAudio}</span>
              </Button>
            )}
            {!captionsOnly && audioUnlocked && (
              <Button
                variant="secondary"
                size="md"
                className="flex-1"
                onClick={() => {
                  const next = !muted;
                  setMuted(next);
                  playerRef.current?.setMuted(next);
                }}
              >
                {muted ? (
                  <VolumeX className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Volume2 className="h-4 w-4" aria-hidden="true" />
                )}
                <span className={`lang-${preferredLang}`}>
                  {muted ? copy.unmuteAudio : copy.muteAudio}
                </span>
              </Button>
            )}
            <Button
              variant={captionsOnly ? "primary" : "secondary"}
              size="md"
              onClick={() => handlePreferenceChange(preferredLang, !captionsOnly)}
            >
              <Subtitles className="h-4 w-4" aria-hidden="true" />
              <span className={`lang-${preferredLang}`}>
                {captionsOnly ? copy.captionsOnlyOn : copy.captionsOnlyBtn}
              </span>
            </Button>
          </div>
          {!captionsOnly && !audioUnlocked && (
            <p className={`mt-2 text-[11px] text-slate-500 lang-${preferredLang}`}>
              {copy.audioHint}
            </p>
          )}
        </Card>

        {/* High-readability Live Captions (Concept A) */}
        <Card className="border-2 border-[#0b4f4f]/20 p-5">
          <div className="flex items-center justify-between gap-2">
            <span className={`text-xs font-bold uppercase tracking-wide text-[#0b4f4f] lang-${preferredLang}`}>
              {copy.liveCaptions}
            </span>
            <Badge tone="teal">{preferredLang.toUpperCase()}</Badge>
          </div>
          <div
            lang={preferredLang}
            aria-live="polite"
            className={`mt-3 min-h-[4.25rem] space-y-2 text-lg font-medium leading-relaxed text-slate-950 lang-${preferredLang}`}
          >
            {(() => {
              const sourceKey = preferredLang === "ta" ? "input" : "translated";
              const entries = getChannelEntries(captionStore, sourceKey, preferredLang);
              if (entries.length === 0) return <p>{copy.waitingSpeech}</p>;
              return entries.map((entry) => (
                <p key={entry.id} className={entry.isFinal ? "text-slate-800" : "text-slate-950"}>
                  {entry.text}
                </p>
              ));
            })()}
          </div>
        </Card>

        {/* Synchronized lesson material & approved explanations */}
        {activeMat || state.explanations.length > 0 ? (
          <Card className="p-5">
            <div className="flex items-center justify-between gap-2">
              <span className={`text-xs font-bold uppercase tracking-wide text-slate-500 lang-${preferredLang}`}>
                {copy.activeLesson}
              </span>
              <Badge tone="slate">Page {state.classroom.activePointer.pageNumber}</Badge>
            </div>
            {activeMat && (
              <div className="mt-2">
                <h2 className="text-base font-bold text-slate-950">{activeMat.title}</h2>
                {activeMat.previewText && (
                  <p className="mt-2 rounded-xl bg-slate-50 p-3 text-sm leading-relaxed text-slate-700">
                    {activeMat.previewText}
                  </p>
                )}
              </div>
            )}
            {state.explanations.map((exp) => (
              <div
                key={exp.explanationId}
                className="mt-3 rounded-xl border border-[#0f6b6b]/20 bg-[#eef7f6]/60 p-4"
              >
                <p className={`text-[11px] font-bold text-[#0b4f4f] lang-${preferredLang}`}>
                  {copy.approvedExplanation} · {exp.pageReference}
                </p>
                <p className={`mt-2 text-base leading-relaxed text-slate-900 lang-${preferredLang}`}>
                  {exp.text[preferredLang]}
                </p>
              </div>
            ))}
          </Card>
        ) : (
          <EmptyState
            title="Lesson material will appear here"
            description="When your teacher shares and approves a lesson page, it will appear in your chosen language."
          />
        )}

        {/* Teacher-approved corrective explanations */}
        {state.corrections.map((c) => (
          <Card
            key={c.correctionId}
            className="border-2 border-amber-300 bg-amber-50 p-5"
          >
            <p className={`text-xs font-bold text-amber-900 lang-${preferredLang}`}>
              {copy.approvedCorrection} · {c.conceptTag}
            </p>
            <p className={`mt-2 text-base leading-relaxed text-slate-950 lang-${preferredLang}`}>
              {c.text[preferredLang]}
            </p>
          </Card>
        ))}

        {/* Published assessments (48px accessible options) */}
        {state.assessments.map((a) => {
          const submitted = state.myAttempts[a.assessmentId];
          return (
            <Card key={a.assessmentId} className="border-2 border-slate-200 p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className={`text-xs font-bold uppercase text-[#0b4f4f] lang-${preferredLang}`}>
                  {a.phase === "initial" ? copy.baselineQuiz : copy.followupQuiz}
                </span>
                {submitted && (
                  <Badge tone="emerald">
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    {copy.submittedBadge} ({submitted.selectedOptionId})
                  </Badge>
                )}
              </div>

              <p className={`mt-3 text-base font-semibold leading-snug text-slate-950 lang-${preferredLang}`}>
                {a.stem[preferredLang]}
              </p>

              <div className="mt-4 space-y-2.5">
                {a.options.map((opt) => {
                  const chosen = submitted?.selectedOptionId === opt.optionId;
                  return (
                    <button
                      key={opt.optionId}
                      type="button"
                      disabled={Boolean(submitted) || submittingId === a.assessmentId}
                      onClick={() =>
                        void handleSubmitOption(a.assessmentId, a.questionId, opt.optionId)
                      }
                      className={`flex min-h-[52px] w-full items-center gap-3 rounded-xl border-2 px-4 py-3 text-left text-base transition ${
                        chosen
                          ? "border-[#0b4f4f] bg-[#eef7f6] font-bold text-[#0b4f4f]"
                          : "border-slate-200 bg-white text-slate-900 hover:border-[#0f6b6b]"
                      } disabled:cursor-default`}
                    >
                      <span
                        className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                          chosen ? "bg-[#0b4f4f] text-white" : "bg-slate-100 text-slate-700"
                        }`}
                      >
                        {opt.optionId}
                      </span>
                      <span className={`lang-${preferredLang}`}>{opt.label[preferredLang]}</span>
                    </button>
                  );
                })}
              </div>

              {submitted && (
                <p className={`mt-3 text-xs font-medium text-emerald-800 lang-${preferredLang}`}>
                  {copy.answerSaved}
                </p>
              )}
            </Card>
          );
        })}
      </main>
    </div>
  );
}
