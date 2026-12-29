import { CheckCircle2, Clock, Users, Wifi, WifiOff, XCircle } from "lucide-react";
import type { TeacherParticipationSummary } from "@shared/contracts";
import { Badge, Card } from "./ui";

export function ParticipationDashboard({
  summary,
}: {
  summary: TeacherParticipationSummary | undefined;
}) {
  if (!summary) return null;

  const hasQuestion = Boolean(summary.activeAssessmentId && summary.activePhase);
  const questionLabel =
    summary.activePhase === "followup"
      ? "Follow-up (Q2)"
      : summary.activePhase === "initial"
        ? "Baseline (Q1)"
        : "No published question";

  return (
    <Card className="p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Users className="h-4 w-4 text-[#0f6b6b]" aria-hidden="true" />
          <h2 className="text-sm font-bold text-slate-950">Classroom participation</h2>
          {summary.classroomStatus === "closed" && <Badge tone="slate">Closed</Badge>}
        </div>
        <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold">
          <Badge tone="teal">
            <span lang="ta" className="lang-ta">தமிழ்</span> {summary.countsByLanguage.ta}
          </Badge>
          <Badge tone="teal">
            <span lang="hi" className="lang-hi">हिन्दी</span> {summary.countsByLanguage.hi}
          </Badge>
          <Badge tone="teal">
            <span lang="en">English</span> {summary.countsByLanguage.en}
          </Badge>
        </div>
      </div>

      {/* Unique learner counts */}
      <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2.5">
          <p className="text-[11px] font-medium text-slate-600">Unique joined</p>
          <p className="mt-0.5 text-xl font-bold text-slate-950">{summary.totalLearners}</p>
        </div>
        <div className="rounded-xl border border-emerald-200/70 bg-emerald-50/50 px-3 py-2.5">
          <p className="flex items-center gap-1 text-[11px] font-medium text-emerald-800">
            <Wifi className="h-3 w-3" aria-hidden="true" />
            Connected
          </p>
          <p className="mt-0.5 text-xl font-bold text-emerald-900">{summary.connectedLearners}</p>
        </div>
        <div className="rounded-xl border border-amber-200/70 bg-amber-50/50 px-3 py-2.5">
          <p className="flex items-center gap-1 text-[11px] font-medium text-amber-900">
            <WifiOff className="h-3 w-3" aria-hidden="true" />
            Disconnected
          </p>
          <p className="mt-0.5 text-xl font-bold text-amber-950">{summary.disconnectedLearners}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2.5">
          <p className="text-[11px] font-medium text-slate-600">Matched Q1/Q2</p>
          <p className="mt-0.5 text-xl font-bold text-[#0b4f4f]">{summary.matchedParticipants}</p>
        </div>
      </div>

      {/* Active question response completion */}
      <div className="mt-3 rounded-xl border border-slate-200 bg-white px-3.5 py-3">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-semibold text-slate-900">
            Active question: <span className="text-[#0f6b6b]">{questionLabel}</span>
            {summary.activeConceptTag ? (
              <span className="ml-1.5 font-normal text-slate-500">· {summary.activeConceptTag}</span>
            ) : null}
          </span>
          <span className="font-bold text-slate-900">
            {hasQuestion ? `${summary.completionPercent}% complete` : "—"}
          </span>
        </div>

        {hasQuestion ? (
          <>
            <div
              className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-slate-100"
              role="progressbar"
              aria-label="Active question response completion"
              aria-valuenow={summary.completionPercent}
              aria-valuemin={0}
              aria-valuemax={100}
            >
              <div
                className="h-full rounded-full bg-[#0f6b6b] transition-all"
                style={{ width: `${Math.max(0, Math.min(100, summary.completionPercent))}%` }}
              />
            </div>

            <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-700">
              <span>
                Eligible: <strong className="text-slate-950">{summary.eligibleLearners}</strong>
              </span>
              <span>
                Answered: <strong className="text-slate-950">{summary.uniqueAnswered}</strong>
              </span>
              <span className="inline-flex items-center gap-1">
                <Clock className="h-3.5 w-3.5 text-amber-700" aria-hidden="true" />
                Yet to answer: <strong className="text-slate-950">{summary.yetToAnswer}</strong>
              </span>
              <span className="inline-flex items-center gap-1 text-emerald-800">
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                Correct: <strong>{summary.correctCount}</strong>
              </span>
              <span className="inline-flex items-center gap-1 text-red-700">
                <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                Incorrect: <strong>{summary.incorrectCount}</strong>
              </span>
            </div>
          </>
        ) : (
          <p className="mt-1.5 text-xs text-slate-500">
            Publish Q1 or Q2 in Assess &amp; Verify to track live learner responses here.
          </p>
        )}

        <p className="mt-2 text-[11px] text-slate-600">
          Counts unique joined learners (never browser tabs/reconnects). Eligibility includes late joins and disconnected learners.
        </p>
      </div>
    </Card>
  );
}
