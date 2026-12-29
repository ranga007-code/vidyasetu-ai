import { buildInviteLink } from "../lib/inviteLink";
import { useCallback, useEffect, useRef, useState } from "react";
import QRCode from "qrcode";
import type { Socket } from "socket.io-client";
import {
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardCopy,
  FileText,
  Globe2,
  Mic,
  MicOff,
  Play,
  Radio,
  ShieldCheck,
  Sparkles,
  Square,
  Upload,
  Users,
} from "lucide-react";
import type {
  AssessmentTally,
  CaptionEventPayload,
  ClassroomStatePayload,
  ClassroomSummary,
  LanguageCode,
} from "@shared/contracts";
import {
  applyCaptionEvent,
  clearAllCaptions,
  createCaptionStore,
  getChannelEntries,
  type CaptionStore,
} from "@shared/captions";
import { api, clearAuth, getAuthSession, saveAuth } from "../lib/api";
import { isFirebaseClientConfigured, signInTeacherWithGoogle, signOutFirebase } from "../lib/firebase";
import { connectClassroomSocket } from "../lib/socket";
import { startTeacherMicCapture, type MicCaptureController } from "../lib/audio";
import { ParticipationDashboard } from "../components/ParticipationDashboard";
import {
  AppHeader,
  Badge,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  Input,
  LoadingState,
  StatusPill,
} from "../components/ui";
import { ComprehensionChart } from "../components/ComprehensionChart";

type StudioTab = "live" | "materials" | "assess";
type AuthConfigState = "loading" | "ready" | "error";

export function TeacherStudio({ onNavigate }: { onNavigate: (path: string) => void }) {
  const [session, setSession] = useState(() => getAuthSession());
  const [email, setEmail] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [passphrase, setPassphrase] = useState("");

  // Explicit auth configuration state machine — prevents any dev-login flash in production!
  const [authConfigState, setAuthConfigState] = useState<AuthConfigState>("loading");
  const [serverMode, setServerMode] = useState<{
    devAuthEnabled: boolean;
    passphraseContingencyEnabled: boolean;
  }>({ devAuthEnabled: false, passphraseContingencyEnabled: false });
  const [authError, setAuthError] = useState<string | null>(null);
  const [signingIn, setSigningIn] = useState(false);

  const [activeTab, setActiveTab] = useState<StudioTab>("live");
  const [classrooms, setClassrooms] = useState<ClassroomSummary[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [roomTitle, setRoomTitle] = useState("Vocational Electrical Basics — Ohm's Law");
  const [roomSubject, setRoomSubject] = useState("Electrical Engineering");
  const [state, setState] = useState<ClassroomStatePayload | null>(null);

  const [inviteInfo, setInviteInfo] = useState<{
    url: string;
    rawToken: string;
    expiresAt: string;
    qrDataUrl: string;
  } | null>(null);
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [confirmCloseOpen, setConfirmCloseOpen] = useState(false);
  const [micConsent, setMicConsent] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const [socketConnected, setSocketConnected] = useState(false);
  const [captionStore, setCaptionStore] = useState<CaptionStore>(() => createCaptionStore(30));
  const [notices, setNotices] = useState<string[]>([]);
  const [showDiagnostics, setShowDiagnostics] = useState(false);

  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Material form state
  const [noteTitle, setNoteTitle] = useState("Ohm's Law Core Principle");
  const [noteBody, setNoteBody] = useState(
    "Ohm's Law states that voltage (V) equals current (I) multiplied by resistance (R): V = I × R. Therefore, I = V / R. If V = 12 V and R = 4 Ω, then I = 12 / 4 = 3 A. Always disconnect power before measuring resistance with a multimeter."
  );
  const [uploadTitle, setUploadTitle] = useState("");
  const [selectedPages, setSelectedPages] = useState("1");

  const socketRef = useRef<Socket | null>(null);
  const micRef = useRef<MicCaptureController | null>(null);

  useEffect(() => {
    let active = true;
    void api
      .healthz()
      .then((h) => {
        if (!active) return;
        setServerMode({
          devAuthEnabled: Boolean(h.devAuthEnabled),
          passphraseContingencyEnabled: Boolean(h.passphraseContingencyEnabled),
        });
        setAuthConfigState("ready");
      })
      .catch(() => {
        if (!active) return;
        setAuthConfigState("error");
      });
    return () => {
      active = false;
    };
  }, []);

  const refreshState = useCallback(async (classroomId: string) => {
    const payload = await api.getState(classroomId);
    setState(payload);
  }, []);

  const loadTeacherRooms = useCallback(async () => {
    const { classrooms: list } = await api.listClassrooms();
    setClassrooms(list);
    const active = list.find((c) => c.status === "active") ?? list[0];
    if (active) {
      setActiveId(active.classroomId);
      await refreshState(active.classroomId);
    }
  }, [refreshState]);

  useEffect(() => {
    if (session?.role === "teacher") {
      void loadTeacherRooms().catch((e: Error) => setError(e.message));
    }
  }, [session, loadTeacherRooms]);

  useEffect(() => {
    if (!activeId || session?.role !== "teacher") return;
    const sock = connectClassroomSocket();
    socketRef.current = sock;

    sock.on("connect", () => {
      setSocketConnected(true);
      setCaptionStore((prev) => clearAllCaptions(prev));
      sock.emit("room:join", { classroomId: activeId });
    });
    sock.on("disconnect", () => {
      setSocketConnected(false);
      setCaptionStore((prev) => clearAllCaptions(prev));
    });
    sock.on("metrics:update", (metrics) => {
      let memberCountChanged = false;
      setState((prev) => {
        if (!prev) return prev;
        if (
          prev.metrics.totalLearners !== metrics.totalLearners ||
          prev.metrics.connectedLearners !== metrics.connectedLearners
        ) {
          memberCountChanged = true;
        }
        return { ...prev, metrics };
      });
      if (memberCountChanged) {
        void refreshState(activeId);
      }
    });
    sock.on("caption:update", (evt: CaptionEventPayload) => {
      setCaptionStore((prev) => applyCaptionEvent(prev, evt));
    });
    sock.on("assessment:tally", (tally: AssessmentTally) => {
      setState((prev) =>
        prev
          ? {
              ...prev,
              tallies: { ...(prev.tallies ?? {}), [tally.assessmentId]: tally },
            }
          : prev
      );
      void refreshState(activeId);
    });
    sock.on("system:notice", (payload: { message?: string }) => {
      if (payload?.message) {
        setNotices((prev) => [payload.message!, ...prev].slice(0, 6));
      }
    });

    return () => {
      micRef.current?.stop();
      micRef.current = null;
      sock.disconnect();
      socketRef.current = null;
    };
  }, [activeId, session?.role, refreshState]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setSigningIn(true);
    try {
      const res = serverMode.devAuthEnabled
        ? await api.devTeacherLogin(email, displayName)
        : await api.passphraseTeacherLogin(email, displayName, passphrase);
      saveAuth(res.token, res.session);
      setSession(res.session);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : "Sign-in failed. Please check your details.");
    } finally {
      setSigningIn(false);
    }
  };

  const handleGoogleLogin = async () => {
    setAuthError(null);
    setSigningIn(true);
    try {
      const { idToken } = await signInTeacherWithGoogle();
      const res = await api.firebaseTeacherLogin(idToken);
      saveAuth(res.token, res.session);
      setSession(res.session);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : "Google Sign-In failed.");
    } finally {
      setSigningIn(false);
    }
  };

  const handleCreateRoom = async () => {
    setBusy("create");
    setError(null);
    try {
      const room = await api.createClassroom(roomTitle, roomSubject);
      setClassrooms((prev) => [room, ...prev]);
      setActiveId(room.classroomId);
      await refreshState(room.classroomId);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create classroom.");
    } finally {
      setBusy(null);
    }
  };

  const handleCreateInvite = async () => {
    if (!activeId) return;
    setBusy("invite");
    setError(null);
    try {
      const res = await api.createInvite(activeId, 60, 25);
      const url = buildInviteLink(window.location.origin, activeId, res.rawToken);
      const qrDataUrl = await QRCode.toDataURL(url, { width: 180, margin: 1 });
      setInviteInfo({ url, rawToken: res.rawToken, expiresAt: res.invite.expiresAt, qrDataUrl });
      setCopiedInvite(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create invite.");
    } finally {
      setBusy(null);
    }
  };

  const handleStartMic = async () => {
    if (!activeId || !micConsent) {
      setError("Please confirm microphone consent before going live.");
      return;
    }
    setError(null);
    setCaptionStore((prev) => clearAllCaptions(prev));
    try {
      if (!micRef.current) {
        micRef.current = await startTeacherMicCapture(
          (pcm, level) => {
            setMicLevel(level);
            socketRef.current?.emit("teacher:audio:chunk", pcm);
          },
          (msg) => setError(`Microphone error: ${msg}`)
        );
      } else {
        micRef.current.setMuted(false);
      }
      socketRef.current?.emit("teacher:audio:state", { state: "live" });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not start microphone.");
    }
  };

  const handleMuteMic = () => {
    micRef.current?.setMuted(true);
    setMicLevel(0);
    socketRef.current?.emit("teacher:audio:state", { state: "muted" });
  };

  const handleStopMic = () => {
    micRef.current?.stop();
    micRef.current = null;
    setMicLevel(0);
    setCaptionStore((prev) => clearAllCaptions(prev));
    socketRef.current?.emit("teacher:audio:state", { state: "stopped" });
  };

  const handleAddNotes = async () => {
    if (!activeId) return;
    setBusy("notes");
    setError(null);
    try {
      await api.addTextMaterial(activeId, noteTitle, noteBody);
      await refreshState(activeId);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save typed notes.");
    } finally {
      setBusy(null);
    }
  };

  const handleUploadFile = async (file: File | undefined) => {
    if (!activeId || !file) return;
    setBusy("upload");
    setError(null);
    try {
      await api.uploadMaterial(activeId, file, uploadTitle || file.name, selectedPages);
      setUploadTitle("");
      await refreshState(activeId);
    } catch (err) {
      setError(err instanceof Error ? err.message : "File upload failed.");
    } finally {
      setBusy(null);
    }
  };

  const handleExplain = async (materialId: string) => {
    if (!activeId) return;
    setBusy(`explain-${materialId}`);
    setError(null);
    try {
      await api.generateExplanation(activeId, materialId);
      await refreshState(activeId);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Explanation generation failed.");
    } finally {
      setBusy(null);
    }
  };

  const handlePublishExplanation = async (
    explanationId: string,
    status: "APPROVED" | "PUBLISHED"
  ) => {
    if (!activeId) return;
    setBusy(`exp-${explanationId}`);
    setError(null);
    try {
      await api.updateExplanationStatus(activeId, explanationId, status);
      await refreshState(activeId);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Status update failed.");
    } finally {
      setBusy(null);
    }
  };

  const handleGenerateQ1 = async (materialId: string) => {
    if (!activeId) return;
    setBusy("q1");
    setError(null);
    try {
      await api.generateAssessment(activeId, { materialId, phase: "initial" });
      await refreshState(activeId);
      setActiveTab("assess");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Q1 generation failed.");
    } finally {
      setBusy(null);
    }
  };

  const handlePublishAssessment = async (
    assessmentId: string,
    status: "APPROVED" | "PUBLISHED"
  ) => {
    if (!activeId) return;
    setBusy(`asmt-${assessmentId}`);
    try {
      await api.updateAssessmentStatus(activeId, assessmentId, status);
      await refreshState(activeId);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update assessment status.");
    } finally {
      setBusy(null);
    }
  };

  const handleDraftCorrection = async (assessmentId: string) => {
    if (!activeId) return;
    setBusy(`corr-${assessmentId}`);
    setError(null);
    try {
      await api.generateCorrection(activeId, assessmentId);
      await refreshState(activeId);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Correction draft failed.");
    } finally {
      setBusy(null);
    }
  };

  const handlePublishCorrection = async (
    correctionId: string,
    status: "APPROVED" | "PUBLISHED"
  ) => {
    if (!activeId) return;
    setBusy(`corpub-${correctionId}`);
    try {
      await api.updateCorrectionStatus(activeId, correctionId, status);
      await refreshState(activeId);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not publish correction.");
    } finally {
      setBusy(null);
    }
  };

  const handleGenerateQ2 = async (
    materialId: string,
    conceptTag: string,
    priorQId: string,
    priorStemEn: string,
    misconception?: string
  ) => {
    if (!activeId) return;
    setBusy("q2");
    setError(null);
    try {
      await api.generateAssessment(activeId, {
        materialId,
        phase: "followup",
        conceptTag,
        priorQuestionId: priorQId,
        priorStemEn,
        observedMisconception: misconception,
      });
      await refreshState(activeId);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Q2 generation failed.");
    } finally {
      setBusy(null);
    }
  };

  const handleCloseRoom = () => {
    if (!activeId) return;
    setConfirmCloseOpen(true);
  };

  const executeCloseRoom = async () => {
    if (!activeId) return;
    setConfirmCloseOpen(false);
    setBusy("close");
    setError(null);
    try {
      await api.closeClassroom(activeId);
      handleStopMic();
      setInviteInfo(null);
      await loadTeacherRooms();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not close classroom.");
    } finally {
      setBusy(null);
    }
  };

  /* --------------------------- Branded Sign-In ---------------------------- */
  if (!session || session.role !== "teacher") {
    const canShowForm =
      authConfigState === "ready" &&
      (serverMode.devAuthEnabled || serverMode.passphraseContingencyEnabled);

    return (
      <div className="min-h-screen bg-[#f8f9f7] text-slate-900">
        <AppHeader
          onHome={() => onNavigate("/")}
          right={
            <Button variant="ghost" size="sm" onClick={() => onNavigate("/")}>
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              Back to home
            </Button>
          }
        />

        <main id="main-content" className="mx-auto max-w-md px-4 py-10 sm:py-14">
          <Card className="p-6 sm:p-8">
            <h1 className="text-2xl font-bold tracking-tight text-slate-950">
              Teacher Studio sign-in
            </h1>
            <p className="mt-1.5 text-sm text-slate-600">
              Sign in with your authorized educator account to run a live classroom.
            </p>

            {authConfigState === "loading" && (
              <LoadingState message="Checking sign-in options…" />
            )}

            {authConfigState === "error" && (
              <div className="mt-5">
                <ErrorState message="Could not reach authentication service. Please refresh and try again." />
              </div>
            )}

            {authConfigState === "ready" && isFirebaseClientConfigured() && (
              <Button
                variant="secondary"
                size="lg"
                className="mt-5 w-full"
                disabled={signingIn}
                onClick={() => void handleGoogleLogin()}
              >
                Sign in with Google
              </Button>
            )}

            {canShowForm && (
              <form onSubmit={(e) => void handleLogin(e)} className="mt-6 space-y-4">
                <Input
                  id="t-name"
                  label="Your name"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Educator name"
                  required
                />
                <Input
                  id="t-email"
                  type="email"
                  label="Educator email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="educator@organization.org"
                  required
                />
                {!serverMode.devAuthEnabled && serverMode.passphraseContingencyEnabled && (
                  <Input
                    id="t-pass"
                    type="password"
                    autoComplete="current-password"
                    label="Access passphrase"
                    value={passphrase}
                    onChange={(e) => setPassphrase(e.target.value)}
                    placeholder="Enter your access passphrase"
                    required
                  />
                )}
                {authError && <ErrorState message={authError} />}
                <Button type="submit" size="lg" className="w-full" disabled={signingIn}>
                  {signingIn ? "Signing in…" : "Sign in to Teacher Studio"}
                </Button>
              </form>
            )}

            {authConfigState === "ready" &&
              !canShowForm &&
              !isFirebaseClientConfigured() && (
                <div className="mt-5">
                  <ErrorState message="No educator sign-in method is currently configured for this deployment." />
                </div>
              )}
          </Card>
        </main>
      </div>
    );
  }

  /* --------------------------- Authenticated Studio ----------------------- */
  const metrics = state?.metrics;
  const activeMaterial =
    state?.materials.find((m) => m.materialId === state.classroom.activePointer.materialId) ??
    state?.materials[0];
  const q1 = state?.assessments.find((a) => a.phase === "initial") ?? null;
  const q2 = state?.assessments.find((a) => a.phase === "followup") ?? null;
  const q1Tally = q1 ? state?.tallies?.[q1.assessmentId] : undefined;
  const liveLevelPct = Math.min(100, Math.round(micLevel * 420));

  return (
    <div className="min-h-screen bg-[#f8f9f7] pb-16 text-slate-900">
      <AppHeader
        onHome={() => onNavigate("/")}
        subtitle={state?.classroom.status === "active" ? state.classroom.title : "Teacher Studio"}
        right={
          <>
            <StatusPill
              state={
                !socketConnected
                  ? "reconnecting"
                  : metrics?.teacherAudioState === "live"
                    ? "live"
                    : metrics?.teacherAudioState === "muted"
                      ? "muted"
                      : "connected"
              }
            />
            {state?.classroom.status === "active" && (
              <Button variant="danger" size="sm" onClick={() => void handleCloseRoom()}>
                End room
              </Button>
            )}
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                // SEC-06: invoke backend token revocation + Firebase sign-out before clearing local state
                void Promise.allSettled([api.logout(), signOutFirebase()]).finally(() => {
                  clearAuth();
                  setSession(null);
                  setState(null);
                });
              }}
            >
              Sign out
            </Button>
          </>
        }
      />

      <main id="main-content" className="mx-auto max-w-6xl space-y-5 px-4 pt-5 sm:px-6">
        {error && <ErrorState message={error} />}

        {!state || state.classroom.status !== "active" ? (
          <Card className="p-6 sm:p-8">
            <h1 className="text-xl font-bold text-slate-950">Start a new live classroom</h1>
            <p className="mt-1 text-sm text-slate-600">
              Create a room to invite learners, share materials, and broadcast in Tamil, Hindi, and English.
            </p>
            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              <Input
                id="r-title"
                label="Classroom title"
                value={roomTitle}
                onChange={(e) => setRoomTitle(e.target.value)}
                required
              />
              <Input
                id="r-subject"
                label="Subject"
                value={roomSubject}
                onChange={(e) => setRoomSubject(e.target.value)}
                required
              />
            </div>
            <Button
              size="lg"
              className="mt-5"
              disabled={busy === "create"}
              onClick={() => void handleCreateRoom()}
            >
              <Radio className="h-4 w-4" aria-hidden="true" />
              {busy === "create" ? "Creating…" : "Create classroom"}
            </Button>
            {classrooms.length > 0 && (
              <p className="mt-3 text-xs text-slate-500">
                Previous closed sessions: {classrooms.filter((c) => c.status === "closed").length}
              </p>
            )}
          </Card>
        ) : (
          <>
            {/* Compact Concept-C Live Signal Broadcast Strip (GENUINE telemetry only!) */}
            <section
              aria-label="Live broadcast status"
              className="rounded-2xl bg-[#0d2b2b] p-4 text-[#e6f4f4] shadow-md sm:p-5"
            >
              <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
                    <span className="uppercase tracking-wider text-teal-300">
                      Live signal · {metrics?.teacherAudioState ?? "idle"}
                    </span>
                    <span className="text-teal-100/60">·</span>
                    <span>
                      <Users className="mr-1 inline h-3.5 w-3.5" aria-hidden="true" />
                      {metrics?.connectedLearners ?? 0} learners (TA {metrics?.countsByLanguage.ta ?? 0} · HI{" "}
                      {metrics?.countsByLanguage.hi ?? 0} · EN {metrics?.countsByLanguage.en ?? 0})
                    </span>
                  </div>
                  {/* Genuine mic energy meter (driven strictly by AudioWorklet PCM level) */}
                  <div className="mt-3 flex items-center gap-3">
                    <span className="text-[11px] font-medium text-teal-200">Mic level</span>
                    <div className="h-2 flex-1 overflow-hidden rounded-full bg-white/15">
                      <div
                        className="h-full rounded-full bg-teal-300 transition-all"
                        style={{ width: `${liveLevelPct}%` }}
                      />
                    </div>
                  </div>
                </div>

                <div className="grid shrink-0 grid-cols-3 gap-2.5 text-center text-xs">
                  <div className="rounded-xl bg-white/10 px-3 py-2">
                    <span className="block text-base font-bold text-white">
                      {metrics?.upstreamGeminiSessions ?? 0}
                    </span>
                    <span className="text-[10px] text-teal-200">Active streams</span>
                  </div>
                  <div className="rounded-xl bg-white/10 px-3 py-2">
                    <span className="block text-base font-bold text-white">
                      {metrics?.firstTranslatedAudioLatencyMs.hi !== null &&
                      metrics?.firstTranslatedAudioLatencyMs.hi !== undefined
                        ? `${metrics.firstTranslatedAudioLatencyMs.hi}ms`
                        : "—"}
                    </span>
                    <span className="text-[10px] text-teal-200">HI latency</span>
                  </div>
                  <div className="rounded-xl bg-white/10 px-3 py-2">
                    <span className="block text-base font-bold text-white">
                      {metrics?.firstTranslatedAudioLatencyMs.en !== null &&
                      metrics?.firstTranslatedAudioLatencyMs.en !== undefined
                        ? `${metrics.firstTranslatedAudioLatencyMs.en}ms`
                        : "—"}
                    </span>
                    <span className="text-[10px] text-teal-200">EN latency</span>
                  </div>
                </div>
              </div>
            </section>

            {/* Authoritative real-time unique learner participation dashboard (teacher-only) */}
            <ParticipationDashboard summary={state.participation} />

            {/* Contextual workflow tabs */}
            <nav
              aria-label="Classroom workspace tabs"
              className="flex flex-wrap gap-2 border-b border-slate-200 pb-2"
            >
              {(
                [
                  { id: "live", label: "Live & Invite", icon: Mic },
                  {
                    id: "materials",
                    label: `Materials & Review (${state.explanations.length})`,
                    icon: FileText,
                  },
                  {
                    id: "assess",
                    label: `Assess & Verify (${state.assessments.length})`,
                    icon: CheckCircle2,
                  },
                ] as const
              ).map(({ id, label, icon: Icon }) => (
                <button
                  key={id}
                  type="button"
                  aria-current={activeTab === id ? "page" : undefined}
                  onClick={() => setActiveTab(id)}
                  className={`inline-flex min-h-[42px] items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition ${
                    activeTab === id
                      ? "bg-[#0b4f4f] text-white shadow-xs"
                      : "bg-white text-slate-700 hover:bg-slate-100"
                  }`}
                >
                  <Icon className="h-4 w-4" aria-hidden="true" />
                  {label}
                </button>
              ))}
            </nav>

            {/* TAB 1: Live Broadcast & Invite */}
            {activeTab === "live" && (
              <div className="grid gap-5 lg:grid-cols-3">
                <Card className="p-5 lg:col-span-2">
                  <h2 className="text-base font-bold text-slate-950">Teaching microphone</h2>
                  <p className="mt-1 text-xs text-slate-600">
                    Speak Tamil clearly. Audio is streamed live to learners without being saved to disk.
                  </p>

                  <label className="mt-4 flex cursor-pointer items-start gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3">
                    <input
                      type="checkbox"
                      checked={micConsent}
                      onChange={(e) => setMicConsent(e.target.checked)}
                      className="mt-0.5 h-5 w-5 shrink-0 rounded border-slate-300 accent-[#0b4f4f]"
                    />
                    <span className="text-xs leading-relaxed text-slate-700">
                      I consent to live microphone capture for real-time translation during this class.
                    </span>
                  </label>

                  <div className="mt-4 flex flex-wrap gap-2.5">
                    <Button onClick={() => void handleStartMic()}>
                      <Play className="h-4 w-4" aria-hidden="true" />
                      Go live
                    </Button>
                    <Button variant="secondary" onClick={handleMuteMic}>
                      <MicOff className="h-4 w-4" aria-hidden="true" />
                      Mute &amp; pause
                    </Button>
                    <Button variant="secondary" onClick={handleStopMic}>
                      <Square className="h-4 w-4" aria-hidden="true" />
                      Stop
                    </Button>
                  </div>

                  <div className="mt-5 grid gap-3 sm:grid-cols-3">
                    {(["ta", "hi", "en"] as LanguageCode[]).map((lang) => {
                      const entries = getChannelEntries(
                        captionStore,
                        lang === "ta" ? "input" : "translated",
                        lang
                      );
                      return (
                        <div
                          key={lang}
                          className="rounded-xl border border-slate-200 bg-slate-50/80 p-3"
                        >
                          <p className="text-[11px] font-bold uppercase text-slate-500">
                            {lang === "ta" ? "Tamil (Input)" : lang === "hi" ? "Hindi" : "English"}
                          </p>
                          <div
                            lang={lang}
                            className={`mt-1.5 min-h-[2.75rem] space-y-1 text-xs leading-relaxed text-slate-900 lang-${lang}`}
                          >
                            {entries.length === 0 ? (
                              <p className="text-slate-500">Waiting for speech…</p>
                            ) : (
                              entries.map((entry) => (
                                <p
                                  key={entry.id}
                                  className={entry.isFinal ? "text-slate-700" : "font-medium text-slate-950"}
                                >
                                  {entry.text}
                                </p>
                              ))
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </Card>

                <Card className="p-5">
                  <h2 className="text-base font-bold text-slate-950">Invite learners</h2>
                  <p className="mt-1 text-xs text-slate-600">
                    Share the QR code or link — it prefills the room and invite code automatically.
                  </p>
                  <Button
                    className="mt-4 w-full"
                    variant="secondary"
                    disabled={busy === "invite"}
                    onClick={() => void handleCreateInvite()}
                  >
                    <Globe2 className="h-4 w-4" aria-hidden="true" />
                    {busy === "invite" ? "Generating…" : "Generate invite link & QR"}
                  </Button>

                  {inviteInfo && (
                    <div className="mt-4 space-y-3 rounded-xl border border-[#0f6b6b]/20 bg-[#eef7f6]/60 p-3.5">
                      <img
                        src={inviteInfo.qrDataUrl}
                        alt="Classroom invite QR code"
                        className="mx-auto h-40 w-40 rounded-lg border border-white bg-white p-1.5 shadow-xs"
                      />
                      <div className="flex items-center gap-2">
                        <input
                          readOnly
                          aria-label="Invitation URL"
                          value={inviteInfo.url}
                          className="min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-2.5 text-[11px]"
                        />
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => {
                            void navigator.clipboard
                              ?.writeText(inviteInfo.url)
                              .then(() => setCopiedInvite(true))
                              .catch(() => setError("Could not copy automatically. Select and copy the link manually."));
                          }}
                          aria-label="Copy invite link"
                        >
                          {copiedInvite ? <CheckCircle2 className="h-4 w-4 text-emerald-700" aria-hidden="true" /> : <ClipboardCopy className="h-4 w-4" aria-hidden="true" />}
                        </Button>
                      </div>
                      <p role="status" aria-live="polite" className="mt-1.5 text-[11px] font-medium text-emerald-800">
                        {copiedInvite ? "Invite link copied to clipboard." : ""}
                      </p>
                    </div>
                  )}
                </Card>
              </div>
            )}

            {/* TAB 2: Materials & Teacher Approval Gate */}
            {activeTab === "materials" && (
              <div className="grid gap-5 lg:grid-cols-2">
                <Card className="p-5">
                  <div className="flex items-center gap-2">
                    <FileText className="h-4 w-4 text-[#0f6b6b]" />
                    <h2 className="text-base font-bold text-slate-950">Lesson materials</h2>
                  </div>
                  <p className="mt-1 text-xs text-slate-600">
                    Upload a PDF (max 10 MB, 15 pages), a handwritten note photo, or typed notes.
                  </p>

                  <div className="mt-4 space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
                    <Input
                      id="m-title"
                      label="Note title"
                      value={noteTitle}
                      onChange={(e) => setNoteTitle(e.target.value)}
                    />
                    <div>
                      <label htmlFor="m-body" className="block text-xs font-semibold text-slate-800">
                        Typed lesson notes
                      </label>
                      <textarea
                        id="m-body"
                        rows={3}
                        value={noteBody}
                        onChange={(e) => setNoteBody(e.target.value)}
                        className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs leading-relaxed"
                      />
                    </div>
                    <Button size="sm" disabled={busy === "notes"} onClick={() => void handleAddNotes()}>
                      {busy === "notes" ? "Saving…" : "Save typed notes"}
                    </Button>
                  </div>

                  <div className="mt-4 flex flex-wrap items-center gap-2">
                    <label htmlFor="upload-material-title" className="sr-only">
                      Optional upload title
                    </label>
                    <input
                      id="upload-material-title"
                      aria-label="Optional upload title"
                      value={uploadTitle}
                      onChange={(e) => setUploadTitle(e.target.value)}
                      placeholder="Optional upload title"
                      className="min-h-[44px] flex-1 rounded-xl border border-slate-300 px-3 text-xs"
                    />
                    <label htmlFor="upload-material-pages" className="sr-only">
                      Pages to analyze
                    </label>
                    <input
                      id="upload-material-pages"
                      aria-label="Pages to analyze (for example 1,2)"
                      value={selectedPages}
                      onChange={(e) => setSelectedPages(e.target.value)}
                      placeholder="Pages (e.g. 1,2)"
                      className="min-h-[44px] w-32 rounded-xl border border-slate-300 px-3 text-xs"
                    />
                    <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 focus-within:ring-2 focus-within:ring-[#0b4f4f] focus-within:ring-offset-1">
                      <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                      {busy === "upload" ? "Uploading…" : "Upload PDF / Image"}
                      <input
                        type="file"
                        accept="application/pdf,image/png,image/jpeg,image/webp"
                        className="sr-only"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          e.target.value = "";
                          void handleUploadFile(file);
                        }}
                      />
                    </label>
                  </div>

                  <div className="mt-4 space-y-2.5">
                    {state.materials.length === 0 ? (
                      <EmptyState
                        title="No materials added yet"
                        description="Save typed notes or upload a PDF or photo above to generate localized explanations."
                      />
                    ) : (
                      state.materials.map((m) => (
                        <div
                          key={m.materialId}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 p-3"
                        >
                          <div>
                            <p className="text-xs font-semibold text-slate-900">
                              {m.title} <span className="uppercase text-slate-400">({m.kind})</span>
                            </p>
                            <p className="text-[11px] text-slate-500">
                              {Math.round(m.byteSize / 1024)} KB · {m.pageCount} page(s)
                            </p>
                          </div>
                          <div className="flex gap-2">
                            <Button
                              size="sm"
                              disabled={busy === `explain-${m.materialId}`}
                              onClick={() => void handleExplain(m.materialId)}
                            >
                              {busy === `explain-${m.materialId}` ? "Drafting…" : "Explain"}
                            </Button>
                            <Button
                              size="sm"
                              variant="secondary"
                              disabled={busy === "q1"}
                              onClick={() => void handleGenerateQ1(m.materialId)}
                            >
                              {busy === "q1" ? "Drafting…" : "Draft Q1"}
                            </Button>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </Card>

                <Card className="p-5">
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="h-4 w-4 text-[#0f6b6b]" />
                    <h2 className="text-base font-bold text-slate-950">Review &amp; publish gate</h2>
                  </div>
                  <p className="mt-1 text-xs text-slate-600">
                    Learners never see draft content. Review accuracy and publish when ready.
                  </p>

                  <div className="mt-4 space-y-3">
                    {state.explanations.map((exp) => (
                      <div key={exp.explanationId} className="rounded-xl border border-slate-200 p-4">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-slate-900">
                            {exp.pageReference} · {exp.conceptTag}
                          </span>
                          <Badge tone={exp.status === "PUBLISHED" ? "emerald" : "amber"}>
                            {exp.status}
                          </Badge>
                        </div>
                        <p className="mt-2 text-xs leading-relaxed text-slate-700">{exp.text.en}</p>
                        <p className="mt-1 text-xs leading-relaxed text-slate-700 lang-ta">{exp.text.ta}</p>
                        <p className="mt-1 text-xs leading-relaxed text-slate-700 lang-hi">{exp.text.hi}</p>
                        {exp.uncertaintyFlags.length > 0 && (
                          <p className="mt-2 rounded-lg bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-900">
                            Please double-check: {exp.uncertaintyFlags.join("; ")}
                          </p>
                        )}
                        {exp.status !== "PUBLISHED" && (
                          <div className="mt-3 flex gap-2">
                            {exp.status === "DRAFT" && (
                              <Button
                                size="sm"
                                variant="secondary"
                                onClick={() => void handlePublishExplanation(exp.explanationId, "APPROVED")}
                              >
                                Approve
                              </Button>
                            )}
                            <Button
                              size="sm"
                              onClick={() => void handlePublishExplanation(exp.explanationId, "PUBLISHED")}
                            >
                              Publish to learners
                            </Button>
                          </div>
                        )}
                      </div>
                    ))}
                    {state.explanations.length === 0 && (
                      <EmptyState
                        title="No explanations waiting"
                        description="Click “Explain” on a lesson material to draft a grounded trilingual explanation."
                      />
                    )}
                  </div>
                </Card>
              </div>
            )}

            {/* TAB 3: Assessments, Observed Misconceptions & ComprehensionChart */}
            {activeTab === "assess" && (
              <div className="space-y-5">
                {state.assessments.length === 0 ? (
                  <EmptyState
                    icon={<Sparkles className="h-6 w-6" />}
                    title="No assessments drafted yet"
                    description="Open the Materials & Review tab and click “Draft Q1” to generate your baseline question."
                  />
                ) : (
                  <div className="grid gap-4 lg:grid-cols-2">
                    {state.assessments.map((a) => {
                      const tally = state.tallies?.[a.assessmentId];
                      const key = state.answerKeys?.[a.assessmentId];
                      return (
                        <Card key={a.assessmentId} className="p-5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold uppercase text-[#0b4f4f]">
                              {a.phase === "initial" ? "Baseline Q1" : "Follow-up Q2"} · {a.conceptTag}
                            </span>
                            <Badge tone={a.status === "PUBLISHED" ? "emerald" : "amber"}>
                              {a.status}
                            </Badge>
                          </div>
                          <p className="mt-2.5 text-sm font-semibold text-slate-950">{a.stem.en}</p>
                          <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
                            {a.options.map((o) => (
                              <div
                                key={o.optionId}
                                className={`rounded-xl border px-3 py-2 ${
                                  key?.correctOptionId === o.optionId
                                    ? "border-emerald-300 bg-emerald-50 font-semibold text-emerald-900"
                                    : "border-slate-200 bg-slate-50 text-slate-700"
                                }`}
                              >
                                {o.optionId}: {o.label.en}
                                {tally ? ` (${tally.optionCounts[o.optionId]})` : ""}
                              </div>
                            ))}
                          </div>
                          {tally && (
                            <p className="mt-3 text-xs text-slate-600">
                              Submissions: <strong>{tally.totalSubmissions}</strong> · Accuracy:{" "}
                              <strong>{tally.accuracyPercent}%</strong>
                              {tally.mostCommonWrongOption &&
                                ` · Top wrong choice: ${tally.mostCommonWrongOption} (${tally.mostCommonWrongCount})`}
                            </p>
                          )}
                          <div className="mt-4 flex flex-wrap gap-2">
                            {a.status !== "PUBLISHED" && (
                              <Button
                                size="sm"
                                onClick={() => void handlePublishAssessment(a.assessmentId, "PUBLISHED")}
                              >
                                Publish {a.phase === "initial" ? "Q1" : "Q2"}
                              </Button>
                            )}
                            {a.phase === "initial" && tally && tally.totalSubmissions > 0 && (
                              <Button
                                size="sm"
                                variant="secondary"
                                disabled={busy === `corr-${a.assessmentId}`}
                                onClick={() => void handleDraftCorrection(a.assessmentId)}
                              >
                                Draft correction
                              </Button>
                            )}
                            {a.phase === "initial" && activeMaterial && !q2 && (
                              <Button
                                size="sm"
                                variant="secondary"
                                disabled={busy === "q2"}
                                onClick={() =>
                                  void handleGenerateQ2(
                                    activeMaterial.materialId,
                                    a.conceptTag,
                                    a.questionId,
                                    a.stem.en,
                                    q1Tally?.mostCommonWrongOption
                                      ? key?.potentialMisconceptions[q1Tally.mostCommonWrongOption]
                                      : undefined
                                  )
                                }
                              >
                                Draft fresh Q2
                              </Button>
                            )}
                          </div>
                        </Card>
                      );
                    })}
                  </div>
                )}

                {state.corrections.map((c) => (
                  <Card key={c.correctionId} className="border-amber-200 bg-amber-50/60 p-5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-bold text-amber-950">
                        Corrective explanation ({c.status}) — observed wrong:{" "}
                        {c.observedWrongOption ?? "none"} ({c.observedWrongCount}/{c.observedTotalCount})
                      </span>
                      {c.status !== "PUBLISHED" && (
                        <Button
                          size="sm"
                          onClick={() => void handlePublishCorrection(c.correctionId, "PUBLISHED")}
                        >
                          Approve &amp; publish
                        </Button>
                      )}
                    </div>
                    <p className="mt-2 text-xs leading-relaxed text-slate-800">{c.text.en}</p>
                    <p className="mt-1 text-xs leading-relaxed text-slate-800 lang-ta">{c.text.ta}</p>
                    <p className="mt-1 text-xs leading-relaxed text-slate-800 lang-hi">{c.text.hi}</p>
                  </Card>
                ))}

                {state.verificationReports.length > 0 && (
                  <div className="grid gap-4 lg:grid-cols-2">
                    {state.verificationReports.map((r) => (
                      <ComprehensionChart key={r.conceptTag} report={r} />
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Collapsible secondary technical diagnostics */}
            <Card>
              <button
                type="button"
                onClick={() => setShowDiagnostics((v) => !v)}
                className="flex min-h-[44px] w-full items-center justify-between px-5 py-3 text-left text-xs font-semibold text-slate-600 hover:text-slate-900"
              >
                <span>Technical diagnostics &amp; session budget</span>
                {showDiagnostics ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
              </button>
              {showDiagnostics && (
                <div className="space-y-1 border-t border-slate-100 px-5 py-4 text-xs text-slate-600">
                  <p>
                    Active upstream Gemini streams: <strong>{metrics?.upstreamGeminiSessions ?? 0}</strong> (
                    {metrics?.activeUpstreamLanguages.join(", ") || "none"})
                  </p>
                  <p>
                    Hydrogen calls: <strong>{metrics?.hydrogenCallsUsed ?? 0}</strong> /{" "}
                    {metrics?.hydrogenCallsLimit ?? 25} · Est. session cost:{" "}
                    <strong>~${(metrics?.estimatedTotalCostUsd ?? 0).toFixed(3)}</strong>
                  </p>
                  {notices.length > 0 && (
                    <ul className="mt-2 list-disc space-y-1 pl-4 text-[11px] text-slate-500">
                      {notices.map((n, i) => (
                        <li key={i}>{n}</li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </Card>
          </>
        )}
      </main>
      <ConfirmDialog
        open={confirmCloseOpen}
        title="End this live classroom?"
        description="All learners will be disconnected and temporary uploaded lesson materials will be cleared immediately. This action cannot be undone."
        confirmLabel="End classroom"
        cancelLabel="Keep running"
        destructive
        onConfirm={() => void executeCloseRoom()}
        onCancel={() => setConfirmCloseOpen(false)}
      />
    </div>
  );
}
