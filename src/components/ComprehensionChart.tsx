import { ArrowDownRight, ArrowRight, ArrowUpRight } from "lucide-react";
import type { MatchedVerificationReport } from "@shared/contracts";
import { Badge, Card } from "./ui";

export function ComprehensionChart({
  report,
  simulatedLabel,
}: {
  report: MatchedVerificationReport;
  simulatedLabel?: string;
}) {
  const pre = report.initialAccuracyPercent;
  const post = report.followupAccuracyPercent;
  const delta = report.deltaPercentagePoints;

  const deltaTone =
    delta === null
      ? "slate"
      : delta > 0
        ? "emerald"
        : delta < 0
          ? "red"
          : "slate";

  const DeltaIcon =
    delta === null || delta === 0
      ? ArrowRight
      : delta > 0
        ? ArrowUpRight
        : ArrowDownRight;

  return (
    <Card className="p-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            Matched-cohort check · {report.conceptTag}
          </p>
          <p className="mt-0.5 text-sm font-bold text-slate-950">
            {report.matchedParticipants} matched learner{report.matchedParticipants === 1 ? "" : "s"}{" "}
            <span className="font-normal text-slate-500">
              (Q1: {report.initialParticipants} · Q2: {report.followupParticipants})
            </span>
          </p>
        </div>
        <div className="flex items-center gap-2">
          {simulatedLabel && <Badge tone="amber">{simulatedLabel}</Badge>}
          {delta !== null && (
            <Badge tone={deltaTone}>
              <DeltaIcon className="h-3.5 w-3.5" aria-hidden="true" />
              {delta > 0 ? `+${delta}` : delta} pp
            </Badge>
          )}
        </div>
      </div>

      {/* Aligned before / after comparison bars */}
      <div className="mt-4 space-y-3" aria-label="Before and after comprehension bars">
        <div>
          <div className="mb-1 flex justify-between text-xs font-medium">
            <span className="text-slate-600">Before correction (Q1)</span>
            <span className="font-bold text-slate-800">{pre !== null ? `${pre}%` : "—"}</span>
          </div>
          <div
            className="h-3 w-full overflow-hidden rounded-full bg-slate-100"
            role="progressbar"
            aria-label="Accuracy before correction"
            aria-valuenow={pre ?? 0}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <div
              className="h-full rounded-full bg-slate-400 transition-all"
              style={{ width: `${Math.max(0, Math.min(100, pre ?? 0))}%` }}
            />
          </div>
        </div>

        <div>
          <div className="mb-1 flex justify-between text-xs font-medium">
            <span className="text-[#0b4f4f]">After approved correction (Q2)</span>
            <span className="font-bold text-[#0b4f4f]">{post !== null ? `${post}%` : "—"}</span>
          </div>
          <div
            className="h-3 w-full overflow-hidden rounded-full bg-[#eef7f6]"
            role="progressbar"
            aria-label="Accuracy after approved correction"
            aria-valuenow={post ?? 0}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <div
              className={`h-full rounded-full transition-all ${
                delta !== null && delta < 0 ? "bg-red-500" : "bg-[#0f6b6b]"
              }`}
              style={{ width: `${Math.max(0, Math.min(100, post ?? 0))}%` }}
            />
          </div>
        </div>
      </div>

      {report.mostCommonMisconception && (
        <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50/70 px-3.5 py-2.5 text-xs text-amber-950">
          <span className="font-semibold">Most common observed misconception</span>
          {report.mostCommonWrongOption ? ` (Option ${report.mostCommonWrongOption})` : ""}:{" "}
          {report.mostCommonMisconception}
        </div>
      )}

      {report.approvedCorrection && (
        <div className="mt-2.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-700">
          <span className="font-semibold text-slate-900">Approved correction: </span>
          {report.approvedCorrection.text.en}
        </div>
      )}

      <p className="mt-3 text-[11px] leading-relaxed text-slate-500">
        {report.note} Two assessment items provide a quick session check only — not proof of long-term mastery.
      </p>
    </Card>
  );
}
