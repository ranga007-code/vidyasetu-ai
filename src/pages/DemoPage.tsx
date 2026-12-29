import { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  CheckCircle2,
  GraduationCap,
  Radio,
  RotateCcw,
  ShieldCheck,
  Users,
  XCircle,
} from "lucide-react";
import type {
  LanguageCode,
  MatchedVerificationReport,
  OptionId,
} from "@shared/contracts";
import { AudioPreviewPlayer } from "../components/AudioPreviewPlayer";
import { ComprehensionChart } from "../components/ComprehensionChart";
import { MultimodalExplorer } from "../components/MultimodalExplorer";
import {
  AppHeader,
  Badge,
  Button,
  Card,
  LanguageSelector,
} from "../components/ui";

/**
 * Isolated public interactive judge demo (/demo).
 * - ZERO backend API calls, ZERO billable Gemini calls, ZERO Firestore writes.
 * - Uses ONLY prerecorded synthetic Ohm's Law audio fixtures from /public/audio/.
 * - Computes deterministic before/after scores strictly from the visitor's own responses.
 */

const DEMO_AUDIO: Record<
  LanguageCode,
  {
    src: string;
    durationSec: number;
    label: string;
    badge: string;
    transcript: string;
  }
> = {
  ta: {
    src: "/audio/preview-ta.m4a",
    durationSec: 15.63,
    label: "Teacher — Tamil original (synthetic fixture)",
    badge: "Recorded audio",
    transcript:
      "வணக்கம் மாணவர்களே. இன்று நாம் ஓம் விதியைப் பற்றி கற்றுக்கொள்ளப் போகிறோம். Voltage is equal to current multiplied by resistance. மின்னழுத்தம் 12 வோல்ட் மற்றும் மின்தடை 4 ஓம் என்றால், மின்னோட்டம் 3 ஆம்பியர் ஆகும்.",
  },
  hi: {
    src: "/audio/preview-hi.m4a",
    durationSec: 21.0,
    label: "Learner — Hindi (recorded Gemini translation)",
    badge: "Prerecorded Gemini",
    transcript:
      "नमस्ते छात्रों, आज हम ओम के नियम के बारे में सीखने जा रहे हैं। वोल्टेज बराबर करंट गुणा रेजिस्टेंस। वोल्टेज 12 वोल्ट और रेजिस्टेंस 4 ओम है, तो करंट 3 एम्पीयर होगा।",
  },
  en: {
    src: "/audio/preview-en.m4a",
    durationSec: 20.75,
    label: "Learner — English (recorded Gemini translation)",
    badge: "Prerecorded Gemini",
    transcript:
      "Greetings, students. Today, we are going to learn about Ohm's Law. Voltage is equal to current multiplied by resistance. If the voltage is 12 volts and the resistance is 4 ohms, then the current is 3 amperes.",
  },
};

const DEMO_Q1 = {
  conceptTag: "ohms-law-demo",
  correctOptionId: "B" as OptionId,
  stem: {
    en: "A circuit has voltage V = 12 V and resistance R = 4 Ω. What is the current I?",
    ta: "ஒரு சுற்றில் மின்னழுத்தம் V = 12 V மற்றும் மின்தடை R = 4 Ω எனில், மின்னோட்டம் I என்ன?",
    hi: "एक परिपथ में वोल्टेज V = 12 V और प्रतिरोध R = 4 Ω है। धारा I कितनी होगी?",
  },
  options: [
    { optionId: "A" as OptionId, label: "48 A (V × R)" },
    { optionId: "B" as OptionId, label: "3 A (V / R)" },
    { optionId: "C" as OptionId, label: "8 A (V − R)" },
    { optionId: "D" as OptionId, label: "0.33 A (R / V)" },
  ],
};

const DEMO_CORRECTION = {
  en: "A common mistake is multiplying V × R (12 × 4 = 48 A) or inverting R / V. By Ohm's Law (V = I × R), rearrange to I = V / R: divide voltage by resistance → I = 12 / 4 = 3 A.",
  ta: "V × R (12 × 4 = 48 A) எனப் பெருக்குவது பொதுவான தவறு. ஓம் விதிப்படி (V = I × R), மின்னோட்டம் I = V / R: எனவே I = 12 / 4 = 3 A ஆகும்.",
  hi: "V × R (12 × 4 = 48 A) गुणा करना एक आम गलती है। ओम के नियम (V = I × R) के अनुसार धारा I = V / R होती है: इसलिए I = 12 / 4 = 3 A।",
};

const DEMO_Q2 = {
  correctOptionId: "C" as OptionId,
  stem: {
    en: "Fresh check: A 24 V battery drives a 6 Ω lamp resistor. What is the current I?",
    ta: "புதிய கேள்வி: 24 V மின்கலம் 6 Ω விளக்கு மின்தடையை இயக்குகிறது. மின்னோட்டம் I என்ன?",
    hi: "नया प्रश्न: एक 24 V बैटरी 6 Ω प्रतिरोधक लैंप को चलाती है। धारा I कितनी होगी?",
  },
  options: [
    { optionId: "A" as OptionId, label: "144 A" },
    { optionId: "B" as OptionId, label: "0.25 A" },
    { optionId: "C" as OptionId, label: "4 A" },
    { optionId: "D" as OptionId, label: "18 A" },
  ],
};

export function DemoPage({ onNavigate }: { onNavigate: (path: string) => void }) {
  const [lang, setLang] = useState<LanguageCode>("hi");
  const [viewMode, setViewMode] = useState<"learner" | "teacher">("learner");
  const [q1Choice, setQ1Choice] = useState<OptionId | null>(null);
  const [q2Choice, setQ2Choice] = useState<OptionId | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(DEMO_AUDIO.hi.durationSec);
  const [audioError, setAudioError] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const stopAudio = () => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.src = "";
      audioRef.current.load();
      audioRef.current = null;
    }
    setIsPlaying(false);
    setCurrentTime(0);
    setAudioError(null);
  };

  useEffect(() => () => stopAudio(), []);

  const handleLangChange = (next: LanguageCode) => {
    stopAudio();
    setLang(next);
    setDuration(DEMO_AUDIO[next].durationSec);
  };

  const handleTogglePlay = () => {
    setAudioError(null);
    const clip = DEMO_AUDIO[lang];
    if (audioRef.current) {
      if (isPlaying) {
        audioRef.current.pause();
        setIsPlaying(false);
      } else {
        void audioRef.current
          .play()
          .then(() => setIsPlaying(true))
          .catch(() => setAudioError("Could not start playback in this browser."));
      }
      return;
    }

    const audio = new Audio();
    audio.preload = "none";
    audio.src = clip.src;
    const isCurrent = () => audioRef.current === audio;
    audio.addEventListener("loadedmetadata", () => {
      if (isCurrent() && Number.isFinite(audio.duration) && audio.duration > 0) {
        setDuration(audio.duration);
      }
    });
    audio.addEventListener("timeupdate", () => {
      if (isCurrent()) setCurrentTime(audio.currentTime);
    });
    audio.addEventListener("ended", () => {
      if (isCurrent()) {
        setIsPlaying(false);
        setCurrentTime(0);
      }
    });
    audio.addEventListener("error", () => {
      if (isCurrent()) {
        setIsPlaying(false);
        setAudioError("Recorded audio sample unavailable.");
      }
    });
    audioRef.current = audio;
    void audio
      .play()
      .then(() => setIsPlaying(true))
      .catch(() => setAudioError("Could not start playback. Tap play again."));
  };

  const handleReset = () => {
    stopAudio();
    setQ1Choice(null);
    setQ2Choice(null);
    setViewMode("learner");
  };

  const q1Correct = q1Choice !== null && q1Choice === DEMO_Q1.correctOptionId;
  const q2Correct = q2Choice !== null && q2Choice === DEMO_Q2.correctOptionId;
  const hasBoth = q1Choice !== null && q2Choice !== null;

  // Deterministic report computed strictly from the visitor's own responses
  const personalReport: MatchedVerificationReport = {
    conceptTag: "ohms-law-demo",
    initialAssessmentId: "demo_q1",
    followupAssessmentId: "demo_q2",
    initialParticipants: q1Choice ? 1 : 0,
    followupParticipants: q2Choice ? 1 : 0,
    matchedParticipants: hasBoth ? 1 : 0,
    initialAccuracyPercent: hasBoth ? (q1Correct ? 100 : 0) : null,
    followupAccuracyPercent: hasBoth ? (q2Correct ? 100 : 0) : null,
    deltaPercentagePoints: hasBoth
      ? (q2Correct ? 100 : 0) - (q1Correct ? 100 : 0)
      : null,
    mostCommonMisconception:
      q1Choice && !q1Correct
        ? "Your Q1 choice differs from I = V / R (12 / 4 = 3 A)."
        : "Try selecting option A (48 A) on Q1 to experience the misconception correction flow.",
    mostCommonWrongOption: q1Choice && !q1Correct ? q1Choice : null,
    approvedCorrection: q1Choice
      ? {
          correctionId: "demo_cor",
          classroomId: "demo_isolated",
          assessmentId: "demo_q1",
          conceptTag: "ohms-law-demo",
          observedWrongOption: q1Choice && !q1Correct ? q1Choice : null,
          observedWrongCount: q1Choice && !q1Correct ? 1 : 0,
          observedTotalCount: 1,
          misconceptionSummary: "Ohm's Law current calculation (I = V / R)",
          sourceEvidence: "Synthetic Ohm's Law fixture: V = 12 V, R = 4 Ω → I = 3 A.",
          text: DEMO_CORRECTION,
          uncertaintyFlags: [],
          status: "PUBLISHED",
          createdAt: "",
          updatedAt: "",
        }
      : null,
    note: "Computed strictly from your own browser-only demo answers (zero live API calls or stored classroom records).",
  };

  return (
    <div className="min-h-screen bg-[#f8f9f7] pb-16 text-slate-900">
      <AppHeader
        onHome={() => onNavigate("/")}
        subtitle="Interactive judge demo"
        right={
          <>
            <Button variant="ghost" size="sm" onClick={handleReset}>
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              Reset
            </Button>
            <Button variant="secondary" size="sm" onClick={() => onNavigate("/")}>
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              Home
            </Button>
          </>
        }
      />

      <main id="main-content" className="mx-auto max-w-4xl space-y-5 px-4 pt-5 sm:px-6">
        {/* Honest disclosure banner */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-950">
          <div className="flex items-start gap-2.5">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-amber-800" aria-hidden="true" />
            <div>
              <p className="font-bold">
                Interactive Demo — Prerecorded Gemini audio &amp; simulated classroom
              </p>
              <p className="mt-0.5 text-amber-900">
                No login, passphrase, or API key required. Zero billable AI calls · Zero classroom
                records saved · All state stays in your browser.
              </p>
            </div>
          </div>
          <Badge tone="amber">Simulated demo</Badge>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-950">
              Try the closed-loop classroom
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              Teach → Translate → Assess → Correct → Verify using Ohm&apos;s Law (synthetic fixture).
            </p>
          </div>
          <div
            role="tablist"
            aria-label="Demo perspective"
            onKeyDown={(e) => {
              if (e.key === "ArrowLeft" || e.key === "ArrowRight" || e.key === "Home" || e.key === "End") {
                e.preventDefault();
                const next =
                  e.key === "Home"
                    ? "learner"
                    : e.key === "End"
                      ? "teacher"
                      : viewMode === "learner"
                        ? "teacher"
                        : "learner";
                setViewMode(next);
                document.getElementById(next === "learner" ? "demo-tab-learner" : "demo-tab-teacher")?.focus();
              }
            }}
            className="inline-flex rounded-xl border border-slate-200 bg-white p-1"
          >
            <button
              id="demo-tab-learner"
              type="button"
              role="tab"
              aria-selected={viewMode === "learner"}
              aria-controls="demo-tabpanel-view"
              tabIndex={viewMode === "learner" ? 0 : -1}
              onClick={() => setViewMode("learner")}
              className={`min-h-[44px] rounded-lg px-3.5 text-xs font-semibold transition ${
                viewMode === "learner"
                  ? "bg-[#0b4f4f] text-white"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <GraduationCap className="mr-1 inline h-3.5 w-3.5" aria-hidden="true" />
              Learner view
            </button>
            <button
              id="demo-tab-teacher"
              type="button"
              role="tab"
              aria-selected={viewMode === "teacher"}
              aria-controls="demo-tabpanel-view"
              tabIndex={viewMode === "teacher" ? 0 : -1}
              onClick={() => setViewMode("teacher")}
              className={`min-h-[44px] rounded-lg px-3.5 text-xs font-semibold transition ${
                viewMode === "teacher"
                  ? "bg-[#0b4f4f] text-white"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <Users className="mr-1 inline h-3.5 w-3.5" aria-hidden="true" />
              Teacher preview
            </button>
          </div>
        </div>

        {/* Simulated teacher overview (clearly labeled simulated) */}
        <div
          id="demo-tabpanel-view"
          role="tabpanel"
          aria-labelledby={viewMode === "teacher" ? "demo-tab-teacher" : "demo-tab-learner"}
        >
        {viewMode === "teacher" && (
          <section
            aria-label="Simulated teacher studio preview"
            className="rounded-2xl border border-[#0f6b6b]/25 bg-[#0d2b2b] p-5 text-[#e6f4f4] shadow-md"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-teal-200">
                <Radio className="h-3.5 w-3.5" aria-hidden="true" />
                TEACHER STUDIO PREVIEW · SIMULATED DATA (NOT LIVE)
              </div>
              <Badge tone="amber">Simulated</Badge>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              <div className="rounded-xl bg-white/10 p-3">
                <p className="text-[11px] text-teal-100/80">Your session</p>
                <p className="mt-0.5 text-lg font-bold">1 learner</p>
              </div>
              <div className="rounded-xl bg-white/10 p-3">
                <p className="text-[11px] text-teal-100/80">Selected language</p>
                <p className="mt-0.5 text-lg font-bold">{lang.toUpperCase()}</p>
              </div>
              <div className="rounded-xl bg-white/10 p-3">
                <p className="text-[11px] text-teal-100/80">Q1 answered</p>
                <p className="mt-0.5 text-lg font-bold">{q1Choice ? "1 / 1" : "0 / 1"}</p>
              </div>
              <div className="rounded-xl bg-white/10 p-3">
                <p className="text-[11px] text-teal-100/80">Q2 answered</p>
                <p className="mt-0.5 text-lg font-bold">{q2Choice ? "1 / 1" : "0 / 1"}</p>
              </div>
            </div>
            <p className="mt-3 text-[11px] text-teal-100/80">
              In a live classroom, the educator controls microphone streaming, reviews AI drafts before publishing, and monitors real-time unique learner participation.
            </p>
          </section>
        )}
        </div>

        {/* Step 1: Choose language & play recorded Gemini audio */}
        <Card className="p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-bold text-slate-950">
              1. Listen to the same lesson in three languages
            </h2>
            <Badge tone="teal">{DEMO_AUDIO[lang].badge}</Badge>
          </div>
          <div className="mt-3">
            <LanguageSelector value={lang} onChange={handleLangChange} />
          </div>
          <div className="mt-4">
            <AudioPreviewPlayer
              id={lang}
              label={DEMO_AUDIO[lang].label}
              buttonLabel={DEMO_AUDIO[lang].label}
              transcript={DEMO_AUDIO[lang].transcript}
              langClass={`lang-${lang}`}
              isPlaying={isPlaying}
              currentTime={currentTime}
              duration={duration}
              fallbackDurationSec={DEMO_AUDIO[lang].durationSec}
              error={audioError}
              onToggle={() => handleTogglePlay()}
              variant={lang === "ta" ? "source" : "translated"}
            />
          </div>
        </Card>

        {/* Step 2: Interactive Q1 */}
        <Card className="p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-bold text-slate-950">2. Baseline check (Q1)</h2>
            <Badge tone="slate">Multiple choice</Badge>
          </div>
          <p lang={lang} className={`mt-2 text-sm font-medium text-slate-900 lang-${lang}`}>
            {DEMO_Q1.stem[lang]}
          </p>
          <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
            {DEMO_Q1.options.map((opt) => {
              const selected = q1Choice === opt.optionId;
              return (
                <button
                  key={opt.optionId}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => setQ1Choice(opt.optionId)}
                  className={`flex min-h-[52px] items-center gap-3 rounded-xl border px-3.5 py-2.5 text-left text-sm font-medium transition ${
                    selected
                      ? "border-[#0b4f4f] bg-[#eef7f6] text-[#0b4f4f]"
                      : "border-slate-200 bg-white text-slate-800 hover:border-slate-300"
                  }`}
                >
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-xs font-bold">
                    {opt.optionId}
                  </span>
                  <span>{opt.label}</span>
                </button>
              );
            })}
          </div>
          {q1Choice && (
            <div
              role="status"
              className={`mt-3 flex items-center gap-2 rounded-xl px-3.5 py-2.5 text-xs font-semibold ${
                q1Correct
                  ? "border border-emerald-200 bg-emerald-50 text-emerald-900"
                  : "border border-amber-200 bg-amber-50 text-amber-950"
              }`}
            >
              {q1Correct ? (
                <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              ) : (
                <XCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
              )}
              {q1Correct
                ? "Recorded: Option B is correct (I = 12 / 4 = 3 A). Review the teacher-approved explanation below."
                : `Recorded: You selected Option ${q1Choice}. Review the teacher-approved corrective explanation below.`}
            </div>
          )}
        </Card>

        {/* Step 3: Teacher-approved corrective explanation */}
        {q1Choice && (
          <Card className="border-amber-200 bg-amber-50/50 p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-bold text-amber-950">
                3. Teacher-approved corrective explanation
              </h2>
              <Badge tone="emerald">Sample published</Badge>
            </div>
            <p lang={lang} className={`mt-2 text-sm leading-relaxed text-amber-950 lang-${lang}`}>
              {DEMO_CORRECTION[lang]}
            </p>
          </Card>
        )}

        {/* Step 4: Fresh Q2 */}
        {q1Choice && (
          <Card className="p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-bold text-slate-950">4. Fresh follow-up check (Q2)</h2>
              <Badge tone="teal">Same concept, new numbers</Badge>
            </div>
            <p lang={lang} className={`mt-2 text-sm font-medium text-slate-900 lang-${lang}`}>
              {DEMO_Q2.stem[lang]}
            </p>
            <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
              {DEMO_Q2.options.map((opt) => {
                const selected = q2Choice === opt.optionId;
                return (
                  <button
                    key={opt.optionId}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => setQ2Choice(opt.optionId)}
                    className={`flex min-h-[52px] items-center gap-3 rounded-xl border px-3.5 py-2.5 text-left text-sm font-medium transition ${
                      selected
                        ? "border-[#0b4f4f] bg-[#eef7f6] text-[#0b4f4f]"
                        : "border-slate-200 bg-white text-slate-800 hover:border-slate-300"
                    }`}
                  >
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-xs font-bold">
                      {opt.optionId}
                    </span>
                    <span>{opt.label}</span>
                  </button>
                );
              })}
            </div>
            {q2Choice && (
              <p role="status" className="mt-3 text-xs font-semibold text-slate-800">
                {q2Correct
                  ? "Correct! I = 24 / 6 = 4 A (Option C)."
                  : `You selected Option ${q2Choice}. Correct answer is Option C (I = 24 / 6 = 4 A).`}
              </p>
            )}
          </Card>
        )}

        {/* Step 5: Honest personal before/after comparison */}
        {hasBoth && (
          <ComprehensionChart
            report={personalReport}
            simulatedLabel="Your demo answers"
          />
        )}

        {/* Dedicated Multimodal Learning Explorer (recorded Hydrogen outputs, zero API calls) */}
        <div className="border-t border-slate-200 pt-6">
          <MultimodalExplorer mode="recorded" onNavigate={onNavigate} />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
          <Button variant="secondary" onClick={handleReset}>
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
            Reset demo
          </Button>
          <Button variant="ghost" onClick={() => onNavigate("/")}>
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Return to home
          </Button>
        </div>
      </main>
    </div>
  );
}
