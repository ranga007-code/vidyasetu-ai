import { useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  BookOpen,
  Briefcase,
  CheckCircle2,
  Globe2,
  Mic,
  Radio,
  ShieldCheck,
  Sparkles,
  Users,
} from "lucide-react";
import type { ProductModeCard } from "@shared/contracts";
import { AppHeader, Badge, Button, Card } from "../components/ui";
import { AudioPreviewPlayer } from "../components/AudioPreviewPlayer";

type PreviewTrackId = "ta" | "hi" | "en";

const PREVIEW_TRACKS: Record<
  PreviewTrackId,
  {
    src: string;
    label: string;
    buttonLabel: string;
    transcript: string;
    langClass: string;
    fallbackDurationSec: number;
    variant: "source" | "translated";
  }
> = {
  ta: {
    src: "/audio/preview-ta.m4a",
    label: "Teacher · தமிழ் original",
    buttonLabel: "Tamil original audio",
    transcript:
      "வணக்கம் மாணவர்களே. இன்று நாம் ஓம் விதியைப் பற்றி கற்றுக்கொள்ளப் போகிறோம். Voltage is equal to current multiplied by resistance. மின்னழுத்தம் 12 வோல்ட் மற்றும் மின்தடை 4 ஓம் என்றால், மின்னோட்டம் 3 ஆம்பியர் ஆகும்.",
    langClass: "lang-ta",
    fallbackDurationSec: 15.63,
    variant: "source",
  },
  hi: {
    src: "/audio/preview-hi.m4a",
    label: "हिन्दी learner · Gemini translation",
    buttonLabel: "Hindi translated audio",
    transcript:
      "नमस्ते छात्रों, आज हम ओम के नियम के बारे में सीखने जा रहे हैं। वोल्टेज बराबर करंट गुणा रेजिस्टेंस। वोल्टेज 12 वोल्ट और रेजिस्टेंस 4 ओम है, तो करंट 3 एम्पीयर होगा।",
    langClass: "lang-hi",
    fallbackDurationSec: 21.0,
    variant: "translated",
  },
  en: {
    src: "/audio/preview-en.m4a",
    label: "English learner · Gemini translation",
    buttonLabel: "English translated audio",
    transcript:
      "Greetings, students. Today, we are going to learn about Ohm's Law. Voltage is equal to current multiplied by resistance. If the voltage is 12 volts and the resistance is 4 ohms, the current is 3 amperes.",
    langClass: "lang-en",
    fallbackDurationSec: 20.75,
    variant: "translated",
  },
};

const FUTURE_MODES: ProductModeCard[] = [
  {
    id: "private-tutoring",
    title: "Private Tutoring",
    subtitle: "One-to-one multilingual tutoring",
    description:
      "Personalized pacing between a tutor and learner across regional languages.",
    status: "COMING_SOON",
    audience: "Individual learners & tutors",
  },
  {
    id: "professional-mentoring",
    title: "Professional Mentoring",
    subtitle: "Guided technical & career coaching",
    description:
      "Expert-led mentoring sessions designed for professionals growing new skills.",
    status: "COMING_SOON",
    audience: "Career programs & cohorts",
  },
  {
    id: "learning-studio",
    title: "Learning Studio",
    subtitle: "Self-paced localized lessons",
    description:
      "Turn authorized documents and notes into multilingual summaries and practice checks.",
    status: "COMING_SOON",
    audience: "Curriculum teams & self-paced study",
  },
  {
    id: "live-language-bridge",
    title: "Live Language Bridge",
    subtitle: "One-to-many live interpretation",
    description:
      "Future concept for conferences, meetings, and multilingual public communication.",
    status: "COMING_SOON",
    audience: "Conferences & public communication",
  },
];

const FUTURE_ICON = {
  "private-tutoring": Users,
  "professional-mentoring": Briefcase,
  "learning-studio": BookOpen,
  "live-language-bridge": Globe2,
};

const LEARNING_STEPS = [
  {
    num: "01",
    title: "Teach",
    desc: "Share a PDF, note, or photo and teach naturally in Tamil.",
    icon: Mic,
  },
  {
    num: "02",
    title: "Translate",
    desc: "Learners hear live Tamil, Hindi, or English with clear captions.",
    icon: Globe2,
  },
  {
    num: "03",
    title: "Assess",
    desc: "Send a quick lesson check in every learner's chosen language.",
    icon: CheckCircle2,
  },
  {
    num: "04",
    title: "Correct",
    desc: "Spot common mistakes and publish a teacher-approved explanation.",
    icon: ShieldCheck,
  },
  {
    num: "05",
    title: "Verify",
    desc: "Follow up with a fresh question to see actual understanding.",
    icon: Sparkles,
  },
];

export function HomePage({ onNavigate }: { onNavigate: (path: string) => void }) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [activeTrack, setActiveTrack] = useState<PreviewTrackId | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [progress, setProgress] = useState<Record<PreviewTrackId, { currentTime: number; duration: number }>>({
    ta: { currentTime: 0, duration: PREVIEW_TRACKS.ta.fallbackDurationSec },
    hi: { currentTime: 0, duration: PREVIEW_TRACKS.hi.fallbackDurationSec },
    en: { currentTime: 0, duration: PREVIEW_TRACKS.en.fallbackDurationSec },
  });
  const [audioErrors, setAudioErrors] = useState<Partial<Record<PreviewTrackId, string>>>({});

  useEffect(() => {
    return () => {
      audioRef.current?.pause();
      audioRef.current = null;
    };
  }, []);

  const handleToggleTrack = (id: string) => {
    const trackId = id as PreviewTrackId;
    const track = PREVIEW_TRACKS[trackId];
    setAudioErrors((prev) => ({ ...prev, [trackId]: undefined }));

    // Toggle pause/resume on the currently loaded clip
    if (activeTrack === trackId && audioRef.current) {
      if (!audioRef.current.paused) {
        audioRef.current.pause();
        setIsPlaying(false);
      } else {
        void audioRef.current
          .play()
          .then(() => setIsPlaying(true))
          .catch(() => {
            setIsPlaying(false);
            setAudioErrors((prev) => ({
              ...prev,
              [trackId]: "Could not play audio in this browser.",
            }));
          });
      }
      return;
    }

    // Stop and detach any previous clip so stale events can never clobber the newly selected track
    if (audioRef.current) {
      const prev = audioRef.current;
      prev.pause();
      prev.src = "";
      prev.load();
      audioRef.current = null;
    }

    const audio = new Audio();
    audio.preload = "none";
    audio.src = track.src;

    const isCurrent = () => audioRef.current === audio;
    audio.addEventListener("loadedmetadata", () => {
      if (!isCurrent()) return;
      if (Number.isFinite(audio.duration) && audio.duration > 0) {
        setProgress((prev) => ({
          ...prev,
          [trackId]: { ...prev[trackId], duration: audio.duration },
        }));
      }
    });
    audio.addEventListener("timeupdate", () => {
      if (!isCurrent()) return;
      setProgress((prev) => ({
        ...prev,
        [trackId]: {
          currentTime: audio.currentTime,
          duration: Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : prev[trackId].duration,
        },
      }));
    });
    audio.addEventListener("ended", () => {
      if (!isCurrent()) return;
      setIsPlaying(false);
      setProgress((prev) => ({
        ...prev,
        [trackId]: { ...prev[trackId], currentTime: 0 },
      }));
    });
    audio.addEventListener("error", () => {
      if (!isCurrent()) return;
      setIsPlaying(false);
      setAudioErrors((prev) => ({
        ...prev,
        [trackId]: "Audio sample unavailable. Please try again.",
      }));
    });

    audioRef.current = audio;
    setActiveTrack(trackId);
    setProgress((prev) => ({
      ...prev,
      [trackId]: { ...prev[trackId], currentTime: 0 },
    }));
    void audio
      .play()
      .then(() => setIsPlaying(true))
      .catch(() => {
        setIsPlaying(false);
        setAudioErrors((prev) => ({
          ...prev,
          [trackId]: "Could not start playback. Tap play again.",
        }));
      });
  };

  return (
    <div className="min-h-screen bg-[#f8f9f7] text-slate-900">
      <AppHeader
        onHome={() => onNavigate("/")}
        right={
          <>
            <Button
              variant="ghost"
              size="sm"
              className="whitespace-nowrap px-2.5 sm:px-3.5 sm:text-sm"
              onClick={() => onNavigate("/learn")}
            >
              Join
            </Button>
            <Button
              variant="primary"
              size="sm"
              className="whitespace-nowrap px-3 sm:px-4 sm:text-sm"
              onClick={() => onNavigate("/teacher")}
            >
              Start teaching
              <ArrowRight className="h-3.5 w-3.5 sm:h-4 sm:w-4" aria-hidden="true" />
            </Button>
          </>
        }
      />

      <main id="main-content">
        {/* Two-column editorial hero (Concept B) */}
        <section className="mx-auto max-w-6xl px-4 pb-12 pt-10 sm:px-6 sm:pt-14">
          <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12 lg:gap-12">
            {/* Left headline & actions */}
            <div className="lg:col-span-6">
              <Badge tone="teal">Multilingual learning platform</Badge>
              <h1 className="mt-4 text-3xl font-bold tracking-tight text-slate-950 sm:text-5xl sm:leading-[1.08]">
                Teach once.
                <br />
                <span className="text-[#0f6b6b]">Learn in any language.</span>
              </h1>
              <p className="mt-4 max-w-xl text-base leading-relaxed text-slate-600 sm:text-lg">
                Help learners understand lessons in their own language through real-time
                translation, shared materials, and educator-approved comprehension checks.
              </p>

              <div className="mt-7 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
                <Button size="lg" onClick={() => onNavigate("/live-demo")}>
                  <Radio className="h-4 w-4" aria-hidden="true" />
                  Try Live AI Sandbox
                </Button>
                <Button variant="secondary" size="lg" onClick={() => onNavigate("/demo")}>
                  <Sparkles className="h-4 w-4" aria-hidden="true" />
                  Try interactive demo
                </Button>
                <Button variant="secondary" size="lg" onClick={() => onNavigate("/teacher")}>
                  <Mic className="h-4 w-4" aria-hidden="true" />
                  Start teaching
                </Button>
                <Button variant="ghost" size="lg" onClick={() => onNavigate("/learn")}>
                  Join a classroom
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Button>
              </div>
            </div>

            {/* Right recorded Gemini translation preview */}
            <div className="lg:col-span-6">
              <Card className="overflow-hidden border-[#0f6b6b]/20 shadow-lg">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-[#eef7f6]/70 px-4 py-2.5 sm:px-5">
                  <div className="flex min-w-0 items-center gap-2">
                    <Radio className="h-3.5 w-3.5 shrink-0 text-[#0b4f4f]" aria-hidden="true" />
                    <span className="truncate text-xs font-semibold text-[#0b4f4f]">
                      Ohm&apos;s Law · Audio Sample
                    </span>
                  </div>
                  <Badge tone="teal" className="shrink-0 whitespace-nowrap">
                    Recorded Gemini translation example
                  </Badge>
                </div>

                <div className="space-y-3 p-4 sm:p-5">
                  <p className="text-xs font-medium text-slate-600">
                    Listen to the same lesson in three languages.{" "}
                    <span className="text-slate-500">
                      (Recorded sample, separate from Live Classroom.)
                    </span>
                  </p>

                  <AudioPreviewPlayer
                    id="ta"
                    label={PREVIEW_TRACKS.ta.label}
                    buttonLabel={PREVIEW_TRACKS.ta.buttonLabel}
                    transcript={PREVIEW_TRACKS.ta.transcript}
                    langClass={PREVIEW_TRACKS.ta.langClass}
                    variant="source"
                    isPlaying={activeTrack === "ta" && isPlaying}
                    currentTime={progress.ta.currentTime}
                    duration={progress.ta.duration}
                    fallbackDurationSec={PREVIEW_TRACKS.ta.fallbackDurationSec}
                    error={audioErrors.ta ?? null}
                    onToggle={handleToggleTrack}
                  />

                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    <AudioPreviewPlayer
                      id="hi"
                      label={PREVIEW_TRACKS.hi.label}
                      buttonLabel={PREVIEW_TRACKS.hi.buttonLabel}
                      transcript={PREVIEW_TRACKS.hi.transcript}
                      langClass={PREVIEW_TRACKS.hi.langClass}
                      variant="translated"
                      isPlaying={activeTrack === "hi" && isPlaying}
                      currentTime={progress.hi.currentTime}
                      duration={progress.hi.duration}
                      fallbackDurationSec={PREVIEW_TRACKS.hi.fallbackDurationSec}
                      error={audioErrors.hi ?? null}
                      onToggle={handleToggleTrack}
                    />
                    <AudioPreviewPlayer
                      id="en"
                      label={PREVIEW_TRACKS.en.label}
                      buttonLabel={PREVIEW_TRACKS.en.buttonLabel}
                      transcript={PREVIEW_TRACKS.en.transcript}
                      langClass={PREVIEW_TRACKS.en.langClass}
                      variant="translated"
                      isPlaying={activeTrack === "en" && isPlaying}
                      currentTime={progress.en.currentTime}
                      duration={progress.en.duration}
                      fallbackDurationSec={PREVIEW_TRACKS.en.fallbackDurationSec}
                      error={audioErrors.en ?? null}
                      onToggle={handleToggleTrack}
                    />
                  </div>

                  <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                    <div className="flex items-center justify-between text-[11px] font-semibold text-slate-600">
                      <span>Comprehension check</span>
                      <span>Illustrative example</span>
                    </div>
                    <div className="mt-2 grid grid-cols-2 gap-3 text-[11px]">
                      <div>
                        <div className="mb-1 flex justify-between text-slate-600">
                          <span>Before (Q1)</span>
                          <span className="font-semibold">Check</span>
                        </div>
                        <div className="h-2 rounded-full bg-slate-200">
                          <div className="h-full w-2/5 rounded-full bg-slate-400" />
                        </div>
                      </div>
                      <div>
                        <div className="mb-1 flex justify-between text-[#0b4f4f]">
                          <span>After (Q2)</span>
                          <span className="font-semibold">Verify</span>
                        </div>
                        <div className="h-2 rounded-full bg-[#dcefeb]">
                          <div className="h-full w-4/5 rounded-full bg-[#0f6b6b]" />
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </Card>
            </div>
          </div>
        </section>

        {/* Five-step closed learning loop */}
        <section className="mx-auto max-w-6xl px-4 pb-14 sm:px-6" aria-labelledby="loop-heading">
          <Card className="p-5 sm:p-6">
            <div className="mb-4 flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
              <h2 id="loop-heading" className="text-sm font-bold text-slate-900">
                How VidyaSetu works
              </h2>
              <p className="text-xs font-medium text-[#0f6b6b]">
                Teach → Translate → Assess → Correct → Verify
              </p>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
              {LEARNING_STEPS.map(({ num, title, desc, icon: Icon }) => (
                <div
                  key={num}
                  className="rounded-xl border border-slate-100 bg-slate-50/80 p-3.5"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-[#0f6b6b]">{num}</span>
                    <Icon className="h-4 w-4 text-slate-500" aria-hidden="true" />
                  </div>
                  <p className="mt-2 text-sm font-semibold text-slate-900">{title}</p>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600">{desc}</p>
                </div>
              ))}
            </div>
          </Card>
        </section>

        {/* Featured Live Classroom + Restrained 2x2 Coming Soon Portfolio */}
        <section className="mx-auto max-w-6xl px-4 pb-20 sm:px-6" aria-labelledby="portfolio-heading">
          <h2 id="portfolio-heading" className="text-2xl font-bold tracking-tight text-slate-950">
            Available now
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Built for NGOs, adult education programs, vocational institutes, and educators.
          </p>

          <Card className="mt-5 border-[#0f6b6b] p-5 shadow-md ring-1 ring-[#0f6b6b]/15 sm:p-6">
            <div className="flex flex-col justify-between gap-5 sm:flex-row sm:items-center">
              <div className="max-w-2xl">
                <div className="flex flex-wrap items-center gap-2.5">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#0b4f4f] text-white">
                    <Radio className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <h3 className="text-xl font-bold text-slate-950">Live Classroom</h3>
                  <Badge tone="emerald">Available</Badge>
                </div>
                <p className="mt-3 text-sm leading-relaxed text-slate-600">
                  Deliver one live lesson in Tamil while learners choose Tamil, Hindi, or English
                  audio and captions — complete with shared lesson materials, teacher-approved
                  explanations, and before/after comprehension checks.
                </p>
              </div>
              <div className="flex shrink-0 flex-col gap-2 sm:flex-row">
                <Button onClick={() => onNavigate("/teacher")}>
                  Open Teacher Studio
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Button>
                <Button variant="secondary" onClick={() => onNavigate("/learn")}>
                  Learner View
                </Button>
              </div>
            </div>
          </Card>

          <div className="mt-10">
            <h3 className="text-sm font-semibold uppercase tracking-wider text-slate-500">
              Planned future modes
            </h3>
            <div className="mt-3 grid grid-cols-1 gap-4 md:grid-cols-2">
              {FUTURE_MODES.map((mode) => {
                const Icon = FUTURE_ICON[mode.id as keyof typeof FUTURE_ICON];
                return (
                  <Card key={mode.id} className="flex h-full flex-col justify-between p-5 bg-white/80">
                    <div>
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-100 text-slate-500">
                          <Icon className="h-4 w-4" aria-hidden="true" />
                        </div>
                        <Badge tone="slate">Coming soon</Badge>
                      </div>
                      <h4 className="mt-3.5 text-base font-semibold text-slate-900">
                        {mode.title}
                      </h4>
                      <p className="mt-0.5 text-xs font-medium text-[#0f6b6b]">{mode.subtitle}</p>
                      <p className="mt-2 text-sm leading-relaxed text-slate-600">
                        {mode.description}
                      </p>
                    </div>
                    <p className="mt-4 border-t border-slate-100 pt-3 text-xs text-slate-500">
                      {mode.audience}
                    </p>
                  </Card>
                );
              })}
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-col gap-2 px-4 py-6 text-xs text-slate-500 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <p>VidyaSetu AI · Powered by Google Gemini (not affiliated with or endorsed by Google).</p>
          <p>Live Language Bridge is a conceptual future mode.</p>
        </div>
      </footer>
    </div>
  );
}
