import { Pause, Play, Volume2 } from "lucide-react";

function formatTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return "0:00";
  const whole = Math.floor(sec);
  const m = Math.floor(whole / 60);
  const s = whole % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

export interface AudioPreviewPlayerProps {
  id: string;
  label: string;
  buttonLabel: string;
  transcript: string;
  langClass?: string;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  fallbackDurationSec: number;
  error: string | null;
  onToggle: (id: string) => void;
  variant?: "source" | "translated";
}

export function AudioPreviewPlayer({
  id,
  label,
  buttonLabel,
  transcript,
  langClass = "",
  isPlaying,
  currentTime,
  duration,
  fallbackDurationSec,
  error,
  onToggle,
  variant = "translated",
}: AudioPreviewPlayerProps) {
  const effectiveDuration = duration > 0 ? duration : fallbackDurationSec;
  const pct = effectiveDuration > 0 ? Math.min(100, (currentTime / effectiveDuration) * 100) : 0;

  return (
    <div
      className={`rounded-xl p-3 transition ${
        variant === "source"
          ? `border ${isPlaying ? "border-[#0b4f4f] bg-[#eef7f6]/50" : "border-slate-200 bg-slate-50"}`
          : `border border-l-4 border-l-[#0f6b6b] shadow-xs ${
              isPlaying ? "border-[#0b4f4f]/50 bg-[#eef7f6]/40" : "border-slate-200 bg-white"
            }`
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <span
          className={`flex items-center gap-1.5 text-[11px] font-semibold ${
            variant === "source" ? "uppercase tracking-wide text-slate-600" : "text-[#0b4f4f]"
          }`}
        >
          {isPlaying && <Volume2 className="h-3.5 w-3.5 text-[#0b4f4f]" aria-hidden="true" />}
          {label}
        </span>
        <span className="shrink-0 text-[10px] font-medium tabular-nums text-slate-500">
          {formatTime(currentTime)} / {formatTime(effectiveDuration)}
        </span>
      </div>

      <p
        lang={id === "ta" || id === "hi" || id === "en" ? id : undefined}
        className={`mt-1.5 text-xs leading-relaxed text-slate-800 ${langClass}`}
      >
        {transcript}
      </p>

      <div className="mt-2.5 flex items-center gap-2.5">
        <button
          type="button"
          onClick={() => onToggle(id)}
          aria-pressed={isPlaying}
          aria-label={isPlaying ? `Pause ${buttonLabel}` : `Play ${buttonLabel}`}
          className={`inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0f6b6b] ${
            isPlaying
              ? "bg-[#0b4f4f] text-white hover:bg-[#0f6b6b]"
              : "border border-slate-300 bg-white text-slate-800 hover:border-[#0f6b6b] hover:bg-[#eef7f6]"
          }`}
        >
          {isPlaying ? (
            <>
              <Pause className="h-3 w-3 fill-current" aria-hidden="true" />
              Pause
            </>
          ) : (
            <>
              <Play className="h-3 w-3 fill-current" aria-hidden="true" />
              Play
            </>
          )}
        </button>

        <div
          className="h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-slate-200"
          role="progressbar"
          aria-label={`${buttonLabel} playback progress`}
          aria-valuenow={Math.round(pct)}
          aria-valuemin={0}
          aria-valuemax={100}
        >
          <div
            className="h-full rounded-full bg-[#0f6b6b] transition-all duration-100"
            style={{ width: `${pct}%` }}
          />
        </div>
      </div>

      {error && (
        <p role="alert" className="mt-1.5 text-[11px] font-medium text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}
