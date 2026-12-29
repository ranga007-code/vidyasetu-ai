import { useEffect, useState } from "react";
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  FileText,
  Image as ImageIcon,
  Loader2,
  PenTool,
  Sparkles,
  XCircle,
} from "lucide-react";
import type { LanguageCode, OptionId } from "@shared/contracts";
import {
  MULTIMODAL_SAMPLES,
  optionLabel,
  type MultimodalExplorerResult,
  type MultimodalSampleId,
} from "@shared/multimodalSamples";
import recordedOutputsJson from "../data/recordedMultimodalOutputs.json";
import { Badge, Button, Card, ErrorState, LanguageSelector } from "./ui";

const RECORDED_OUTPUTS = recordedOutputsJson as unknown as Record<
  MultimodalSampleId,
  MultimodalExplorerResult
>;

interface MultimodalStatus {
  enabled: boolean;
  geminiReady: boolean;
  busy: boolean;
  dailyRemaining: number;
  maxDailyCap: number;
  perIpLimit: number;
}

const SAMPLE_ICON = {
  "typed-ohms-law": BookOpen,
  "pdf-ohms-law": FileText,
  "handwritten-physics": PenTool,
  "whiteboard-circuit": ImageIcon,
} as const;

export function MultimodalExplorer({
  mode,
  onNavigate,
}: {
  mode: "recorded" | "live";
  onNavigate: (path: string) => void;
}) {
  const [selectedId, setSelectedId] = useState<MultimodalSampleId>("typed-ohms-law");
  const [lang, setLang] = useState<LanguageCode>("hi");
  const [choice, setChoice] = useState<OptionId | null>(null);

  // Live-mode state (never populated in recorded mode — zero API calls on /demo)
  const [liveStatus, setLiveStatus] = useState<MultimodalStatus | null>(null);
  const [liveResults, setLiveResults] = useState<
    Partial<Record<MultimodalSampleId, MultimodalExplorerResult>>
  >({});
  const [analyzing, setAnalyzing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selectedSample =
    MULTIMODAL_SAMPLES.find((s) => s.sampleId === selectedId) ?? MULTIMODAL_SAMPLES[0];
  const activeResult =
    mode === "recorded" ? RECORDED_OUTPUTS[selectedId] : liveResults[selectedId] ?? null;

  const fetchLiveStatus = async () => {
    if (mode !== "live") return;
    try {
      const res = await fetch("/api/sandbox/multimodal/status");
      if (!res.ok) return;
      const data = (await res.json()) as MultimodalStatus;
      setLiveStatus(data);
    } catch {
      // keep non-blocking fallback UI
    }
  };

  useEffect(() => {
    if (mode === "live") {
      void fetchLiveStatus();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);

  const handleSelectSample = (id: MultimodalSampleId) => {
    setSelectedId(id);
    setChoice(null);
    setError(null);
  };

  const handleAnalyzeLive = async () => {
    if (mode !== "live" || analyzing) return;
    setError(null);
    setChoice(null);
    setAnalyzing(true);
    try {
      const res = await fetch("/api/sandbox/multimodal/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sampleId: selectedId }),
      });
      const data = (await res.json()) as MultimodalExplorerResult & { error?: string };
      if (!res.ok) {
        throw new Error(data.error ?? "Live Gemini analysis failed.");
      }
      setLiveResults((prev) => ({ ...prev, [selectedId]: data }));
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not complete live Gemini analysis. View recorded outputs on /demo."
      );
    } finally {
      setAnalyzing(false);
      void fetchLiveStatus();
    }
  };

  const liveUnavailable =
    mode === "live" &&
    liveStatus !== null &&
    (!liveStatus.enabled || !liveStatus.geminiReady || liveStatus.dailyRemaining <= 0);

  return (
    <section
      aria-labelledby="multimodal-explorer-heading"
      className="space-y-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2
              id="multimodal-explorer-heading"
              className="text-xl font-bold tracking-tight text-slate-950"
            >
              Multimodal Learning Explorer
            </h2>
            {mode === "recorded" ? (
              <Badge tone="amber">Recorded Gemini 4 Hydrogen output</Badge>
            ) : (
              <Badge tone="emerald">Live Gemini 4 Hydrogen</Badge>
            )}
          </div>
          <p className="mt-1 max-w-2xl text-sm text-slate-600">
            {mode === "recorded"
              ? "Inspect genuine pre-generated Gemini 4 Hydrogen outputs across four approved synthetic samples. Zero live API calls are made on this page."
              : "Pick an approved synthetic fixture and run real Gemini 4 Hydrogen analysis server-side — no uploads, custom prompts, or credentials required."}
          </p>
        </div>

        {mode === "live" && liveStatus && (
          <Badge tone="teal">
            {liveStatus.dailyRemaining} / {liveStatus.maxDailyCap} left today
          </Badge>
        )}
      </div>

      {/* Four approved sample cards */}
      <div
        className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4"
        role="group"
        aria-label="Choose a multimodal sample"
      >
        {MULTIMODAL_SAMPLES.map((sample) => {
          const Icon = SAMPLE_ICON[sample.sampleId];
          const active = sample.sampleId === selectedId;
          return (
            <button
              key={sample.sampleId}
              type="button"
              aria-pressed={active}
              onClick={() => handleSelectSample(sample.sampleId)}
              className={`flex min-h-[84px] flex-col justify-between rounded-2xl border-2 p-3.5 text-left transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0f6b6b] ${
                active
                  ? "border-[#0b4f4f] bg-[#eef7f6] shadow-xs"
                  : "border-slate-200 bg-white hover:border-slate-300"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span
                  className={`flex h-8 w-8 items-center justify-center rounded-lg ${
                    active ? "bg-[#0b4f4f] text-white" : "bg-slate-100 text-slate-600"
                  }`}
                >
                  <Icon className="h-4 w-4" aria-hidden="true" />
                </span>
                <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                  {sample.kind}
                </span>
              </div>
              <div className="mt-2.5">
                <p className="text-xs font-bold text-slate-950">{sample.title}</p>
                <p className="mt-0.5 text-[11px] leading-snug text-slate-600">{sample.subtitle}</p>
              </div>
            </button>
          );
        })}
      </div>

      {/* Live unavailability banner */}
      {liveUnavailable && (
        <Card className="border-amber-200 bg-amber-50/70 p-4">
          <p className="text-sm font-semibold text-amber-950">
            {!liveStatus.enabled
              ? "Live Multimodal Explorer is temporarily paused."
              : !liveStatus.geminiReady
                ? "Gemini 4 Hydrogen is currently unavailable."
                : "Daily Multimodal Explorer cap reached (UTC)."}
          </p>
          <p className="mt-1 text-xs text-amber-900">
            In-memory daily counters reset on server restart and are not guaranteed billing caps.
            You can inspect all four recorded Gemini outputs anytime.
          </p>
          <div className="mt-3">
            <Button size="sm" onClick={() => onNavigate("/demo")}>
              Open recorded explorer (/demo)
            </Button>
          </div>
        </Card>
      )}

      {error && (
        <div className="space-y-2">
          <ErrorState message={error} />
          <Button variant="secondary" size="sm" onClick={() => onNavigate("/demo")}>
            View recorded outputs on /demo
          </Button>
        </div>
      )}

      {/* Split preview + AI output */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Input Material Preview */}
        <Card className="flex flex-col p-4 lg:col-span-5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
            <span className="text-xs font-bold text-slate-900">Input Material Preview</span>
            <Badge tone="slate">{selectedSample.syntheticBadge}</Badge>
          </div>

          <div className="mt-3 flex-1">
            {selectedSample.kind === "text" && (
              <pre className="whitespace-pre-wrap rounded-xl border border-slate-200 bg-slate-50 p-3.5 font-sans text-xs leading-relaxed text-slate-800">
                {selectedSample.textContent}
              </pre>
            )}

            {selectedSample.kind === "pdf" && selectedSample.previewUrl && (
              <div className="space-y-3">
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                  <div className="flex items-start gap-3">
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#0b4f4f] text-white">
                      <FileText className="h-5 w-5" aria-hidden="true" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-slate-950">ohms-law.pdf</p>
                      <p className="mt-0.5 text-xs text-slate-600">
                        1 page · Synthetic PDF textbook sheet
                      </p>
                    </div>
                  </div>
                  <div className="mt-3 rounded-lg border border-slate-200 bg-white p-3 text-xs leading-relaxed text-slate-700">
                    <p className="font-bold text-slate-900">Ohm&apos;s Law — Page 1 Summary</p>
                    <p className="mt-1">
                      Core equation: <strong className="font-mono">V = I × R</strong> (voltage,
                      current, resistance). Worked example: V = 12 V, R = 4 Ω → I = 3 A.
                    </p>
                  </div>
                  <p className="mt-2.5 text-[11px] text-slate-500">
                    For security, PDF preview opens in a separate browser tab. Click below to
                    inspect the full document.
                  </p>
                </div>
                <a
                  href={selectedSample.previewUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#0b4f4f]/30 bg-white px-3.5 py-2 text-xs font-semibold text-[#0b4f4f] transition hover:bg-[#eef7f6]"
                >
                  <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                  Open ohms-law.pdf in a new tab
                </a>
              </div>
            )}

            {selectedSample.kind === "image" && selectedSample.previewUrl && (
              <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
                <img
                  src={selectedSample.previewUrl}
                  alt={`${selectedSample.title} — ${selectedSample.syntheticBadge}`}
                  className="h-auto w-full object-contain"
                />
              </div>
            )}
          </div>

          {mode === "live" && (
            <div className="mt-4 space-y-2 border-t border-slate-100 pt-3">
              <Button
                className="w-full"
                size="lg"
                disabled={analyzing || liveUnavailable || Boolean(liveStatus?.busy)}
                onClick={() => void handleAnalyzeLive()}
              >
                {analyzing ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    Analyzing with Gemini 4 Hydrogen…
                  </>
                ) : (
                  <>
                    <Sparkles className="h-4 w-4" aria-hidden="true" />
                    Analyze with Gemini
                  </>
                )}
              </Button>
              <p className="text-[11px] leading-relaxed text-slate-500">
                Predefined sample IDs only (no uploads or custom prompts). Rate limits &amp; daily
                caps are in-memory operational controls, not guaranteed billing caps.
              </p>
            </div>
          )}
        </Card>

        {/* AI Analysis Output */}
        <Card className="p-4 sm:p-5 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <span className="text-xs font-bold text-slate-900">
              {activeResult
                ? activeResult.mode === "recorded"
                  ? "Recorded Gemini 4 Hydrogen Output"
                  : "Live Gemini 4 Hydrogen Output"
                : "Gemini 4 Hydrogen Output"}
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              {activeResult && activeResult.measuredMs !== null && (
                <Badge tone="teal">{(activeResult.measuredMs / 1000).toFixed(2)}s measured</Badge>
              )}
              {activeResult && <Badge tone="slate">{activeResult.pageReference}</Badge>}
            </div>
          </div>

          {!activeResult ? (
            <div className="flex min-h-[280px] flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50/70 px-4 py-8 text-center">
              <Sparkles className="mb-2 h-6 w-6 text-[#0b4f4f]" aria-hidden="true" />
              <p className="text-sm font-semibold text-slate-800">
                Ready to analyze &ldquo;{selectedSample.title}&rdquo;
              </p>
              <p className="mt-1 max-w-sm text-xs text-slate-600">
                Click <strong>Analyze with Gemini</strong> to invoke Gemini 4 Hydrogen live and
                extract concepts, formulas, verified numbers, trilingual explanations, and a check
                question.
              </p>
            </div>
          ) : (
            <div className="mt-3 space-y-4">
              <LanguageSelector value={lang} onChange={setLang} />

              {/* Explanation */}
              <div className="rounded-xl border border-[#0f6b6b]/20 bg-[#eef7f6] p-3.5">
                <p className="text-[11px] font-bold uppercase tracking-wide text-[#0b4f4f]">
                  {lang === "ta"
                    ? "தமிழ் Explanation"
                    : lang === "hi"
                      ? "हिन्दी Explanation"
                      : "English Explanation"}
                </p>
                <p
                  lang={lang}
                  className={`mt-1.5 text-sm leading-relaxed text-slate-900 lang-${lang}`}
                >
                  {activeResult.explanation[lang]}
                </p>
              </div>

              {/* Concepts + Formula & Numbers */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                  <p className="text-[11px] font-bold uppercase tracking-wide text-slate-600">
                    Extracted Concepts
                  </p>
                  <ul className="mt-1.5 space-y-1 text-xs text-slate-800">
                    {activeResult.extractedConcepts.map((c, i) => (
                      <li key={i} className="flex items-start gap-1.5">
                        <CheckCircle2
                          className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#0f6b6b]"
                          aria-hidden="true"
                        />
                        <span>{c}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                  <p className="text-[11px] font-bold uppercase tracking-wide text-slate-600">
                    Formula &amp; Numeric Checks
                  </p>
                  <p className="mt-1 font-mono text-xs font-bold text-[#0b4f4f]">
                    {activeResult.formulaSummary}
                  </p>
                  <ul className="mt-1.5 space-y-1 text-xs text-slate-700">
                    {activeResult.numericVerification.map((n, i) => (
                      <li key={i}>• {n}</li>
                    ))}
                  </ul>
                </div>
              </div>

              {/* Source reference & uncertainty flags */}
              <div className="rounded-xl border border-slate-200 bg-white p-3 text-xs text-slate-700">
                <p>
                  <strong className="text-slate-900">Source evidence:</strong>{" "}
                  {activeResult.sourceEvidence}
                </p>
                {activeResult.uncertaintyFlags.length > 0 && (
                  <div className="mt-2 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-2 text-amber-950">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <div>
                      <span className="font-semibold">Uncertainty / source notes: </span>
                      {activeResult.uncertaintyFlags.join(" · ")}
                    </div>
                  </div>
                )}
              </div>

              {/* Interactive comprehension question */}
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-bold text-slate-900">Comprehension Check</p>
                  <Badge tone="slate">Multiple choice</Badge>
                </div>
                <p
                  lang={lang}
                  className={`mt-2 text-sm font-medium text-slate-900 lang-${lang}`}
                >
                  {activeResult.question.stem[lang]}
                </p>
                <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {(["A", "B", "C", "D"] as OptionId[]).map((optId) => {
                    const selected = choice === optId;
                    return (
                      <button
                        key={optId}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => setChoice(optId)}
                        className={`flex min-h-[46px] items-center gap-2.5 rounded-xl border px-3 py-2 text-left text-xs font-medium transition ${
                          selected
                            ? "border-[#0b4f4f] bg-[#eef7f6] text-[#0b4f4f]"
                            : "border-slate-200 bg-white text-slate-800 hover:border-slate-300"
                        }`}
                      >
                        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-slate-100 text-[11px] font-bold">
                          {optId}
                        </span>
                        <span lang={lang} className={`lang-${lang}`}>
                          {optionLabel(activeResult.question.options, optId, lang)}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {choice && (
                  <div
                    role="status"
                    className={`mt-3 space-y-1.5 rounded-xl border px-3 py-2.5 text-xs ${
                      choice === activeResult.question.correctOptionId
                        ? "border-emerald-200 bg-emerald-50 text-emerald-950"
                        : "border-amber-200 bg-amber-50 text-amber-950"
                    }`}
                  >
                    <p className="flex items-center gap-1.5 font-bold">
                      {choice === activeResult.question.correctOptionId ? (
                        <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                      ) : (
                        <XCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                      )}
                      {choice === activeResult.question.correctOptionId
                        ? `Correct — Option ${choice}`
                        : `Selected Option ${choice} · Correct answer: Option ${activeResult.question.correctOptionId}`}
                    </p>
                    <p lang={lang} className={`leading-relaxed lang-${lang}`}>
                      {activeResult.question.correction[lang]}
                    </p>
                  </div>
                )}
              </div>
            </div>
          )}
        </Card>
      </div>
    </section>
  );
}
