import { useState } from "react";
import { AlertTriangle, CheckCircle2, Loader2, Sparkles, XCircle } from "lucide-react";
import type { LanguageCode, OptionId } from "@shared/contracts";
import type {
  PublicSandboxMcq,
  PublicSandboxQuizPayload,
  SandboxQuizSubmitResponse,
} from "@shared/sandboxQuiz";
import { Badge, Button, Card, ErrorState, LanguageSelector } from "./ui";

export function SandboxQuizCard({
  quizToken,
  defaultLang,
  onNavigate,
}: {
  quizToken: string;
  defaultLang: "hi" | "en";
  onNavigate: (path: string) => void;
}) {
  const [lang, setLang] = useState<LanguageCode>(defaultLang);
  const [loading, setLoading] = useState(false);
  const [quiz, setQuiz] = useState<PublicSandboxQuizPayload | null>(null);
  const [insufficientMsg, setInsufficientMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [q1Choice, setQ1Choice] = useState<OptionId | null>(null);
  const [q1Result, setQ1Result] = useState<SandboxQuizSubmitResponse | null>(null);
  const [q2Choice, setQ2Choice] = useState<OptionId | null>(null);
  const [q2Result, setQ2Result] = useState<SandboxQuizSubmitResponse | null>(null);
  const [submitting, setSubmitting] = useState<"initial" | "followup" | null>(null);

  const handleGenerate = async () => {
    setLoading(true);
    setError(null);
    setInsufficientMsg(null);
    try {
      const res = await fetch("/api/sandbox/quiz/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ quizToken }),
      });
      const data = (await res.json()) as PublicSandboxQuizPayload & {
        code?: string;
        error?: string;
      };
      if (res.status === 422 && data.code === "insufficient_content") {
        setInsufficientMsg(
          data.error ??
            "Not enough educational speech was captured to generate a grounded quiz."
        );
        return;
      }
      if (!res.ok) {
        throw new Error(data.error ?? "Could not generate comprehension quiz.");
      }
      setQuiz(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not generate quiz.");
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (phase: "initial" | "followup", optionId: OptionId) => {
    setSubmitting(phase);
    setError(null);
    try {
      const res = await fetch("/api/sandbox/quiz/submit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ quizToken, phase, selectedOptionId: optionId }),
      });
      const data = (await res.json()) as SandboxQuizSubmitResponse & { error?: string };
      if (!res.ok) throw new Error(data.error ?? "Could not grade answer.");
      if (phase === "initial") setQ1Result(data);
      else setQ2Result(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Submission failed.");
    } finally {
      setSubmitting(null);
    }
  };

  const renderMcq = (
    title: string,
    mcq: PublicSandboxMcq,
    phase: "initial" | "followup",
    choice: OptionId | null,
    setChoice: (o: OptionId) => void,
    result: SandboxQuizSubmitResponse | null
  ) => (
    <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-bold text-slate-900">{title}</h3>
        <Badge tone="slate">Server-scored</Badge>
      </div>
      <p lang={lang} className={`mt-2 text-sm font-medium text-slate-900 lang-${lang}`}>
        {mcq.stem[lang]}
      </p>
      <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
        {mcq.options.map((opt) => {
          const selected = choice === opt.optionId;
          return (
            <button
              key={opt.optionId}
              type="button"
              disabled={Boolean(result) || submitting !== null}
              aria-pressed={selected}
              onClick={() => setChoice(opt.optionId)}
              className={`flex min-h-[48px] items-center gap-2.5 rounded-xl border px-3 py-2 text-left text-xs font-medium transition disabled:opacity-75 ${
                selected
                  ? "border-[#0b4f4f] bg-[#eef7f6] text-[#0b4f4f]"
                  : "border-slate-200 bg-white text-slate-800 hover:border-slate-300"
              }`}
            >
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-slate-100 text-[11px] font-bold">
                {opt.optionId}
              </span>
              <span lang={lang} className={`lang-${lang}`}>
                {opt.label[lang]}
              </span>
            </button>
          );
        })}
      </div>

      {!result && (
        <div className="mt-3">
          <Button
            size="md"
            disabled={!choice || submitting !== null}
            onClick={() => choice && void handleSubmit(phase, choice)}
          >
            {submitting === phase ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                Checking answer…
              </>
            ) : (
              "Submit answer"
            )}
          </Button>
        </div>
      )}

      {result && (
        <div
          role="status"
          className={`mt-3 space-y-1.5 rounded-xl border px-3.5 py-2.5 text-xs ${
            result.isCorrect
              ? "border-emerald-200 bg-emerald-50 text-emerald-950"
              : "border-amber-200 bg-amber-50 text-amber-950"
          }`}
        >
          <p className="flex items-center gap-1.5 font-bold">
            {result.isCorrect ? (
              <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            ) : (
              <XCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            )}
            {result.isCorrect
              ? `Correct — Option ${result.selectedOptionId}`
              : `Selected Option ${result.selectedOptionId} · Correct answer: Option ${result.correctOptionId}`}
          </p>
          <p lang={lang} className={`leading-relaxed lang-${lang}`}>
            {result.correction[lang]}
          </p>
        </div>
      )}
    </div>
  );

  return (
    <Card className="mt-5 border-[#0f6b6b]/25 p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-base font-bold text-slate-950">
              Transcript-Grounded Comprehension Quiz
            </h2>
            <Badge tone="teal">Gemini 4 Hydrogen</Badge>
          </div>
          <p className="mt-1 text-xs leading-relaxed text-slate-600">
            Generated strictly from the speech captured on our server during this session — never
            substitutes an unrelated demo quiz. Answer keys remain server-side until you submit.
          </p>
        </div>
        {quiz && <Badge tone="emerald">{(quiz.measuredMs / 1000).toFixed(2)}s measured</Badge>}
      </div>

      {error && (
        <div className="mt-3">
          <ErrorState message={error} />
        </div>
      )}

      {insufficientMsg && (
        <div
          role="status"
          className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-950"
        >
          <p className="flex items-center gap-1.5 font-bold">
            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
            Insufficient speech captured
          </p>
          <p className="mt-1 leading-relaxed">{insufficientMsg}</p>
          <div className="mt-3">
            <Button variant="secondary" size="sm" onClick={() => onNavigate("/demo")}>
              Try separately labelled recorded demo (/demo)
            </Button>
          </div>
        </div>
      )}

      {!quiz && !insufficientMsg && (
        <div className="mt-4">
          <Button size="lg" disabled={loading} onClick={() => void handleGenerate()}>
            {loading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                Generating quiz from captured transcript…
              </>
            ) : (
              <>
                <Sparkles className="h-4 w-4" aria-hidden="true" />
                Generate comprehension quiz
              </>
            )}
          </Button>
        </div>
      )}

      {quiz && (
        <div className="mt-4 space-y-4">
          <LanguageSelector value={lang} onChange={setLang} />

          <div className="rounded-xl border border-[#0f6b6b]/20 bg-[#eef7f6] p-3.5 text-xs">
            <p className="font-bold text-[#0b4f4f]">
              Detected topic: <span className="text-slate-950">{quiz.detectedTopic}</span>
            </p>
            <p lang={lang} className={`mt-1.5 text-sm leading-relaxed text-slate-900 lang-${lang}`}>
              {quiz.lessonSummary[lang]}
            </p>
            <p className="mt-2 text-slate-700">
              <strong className="text-slate-900">Supporting excerpt:</strong>{" "}
              &ldquo;{quiz.supportingExcerpt}&rdquo;
            </p>
          </div>

          {quiz.uncertaintyFlags.length > 0 && (
            <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-950">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>
                <strong>Notes:</strong> {quiz.uncertaintyFlags.join(" · ")}
              </span>
            </div>
          )}

          {renderMcq("Check Question (Q1)", quiz.question, "initial", q1Choice, setQ1Choice, q1Result)}

          {q1Result?.followupQuestion &&
            renderMcq(
              "Fresh Follow-up Question (Q2)",
              q1Result.followupQuestion,
              "followup",
              q2Choice,
              setQ2Choice,
              q2Result
            )}

          {q1Result && q2Result && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-950">
              Your session result: Q1 {q1Result.isCorrect ? "Correct (100%)" : "Incorrect (0%)"} →
              Q2 {q2Result.isCorrect ? "Correct (100%)" : "Incorrect (0%)"} · Graded
              deterministically on the server from your own responses.
            </div>
          )}
        </div>
      )}
    </Card>
  );
}
