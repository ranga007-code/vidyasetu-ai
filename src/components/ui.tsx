import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode } from "react";
import { AlertCircle, CheckCircle2, GraduationCap, Loader2, Radio, WifiOff } from "lucide-react";
import type { LanguageCode } from "@shared/contracts";

/* --------------------------------- Button --------------------------------- */
type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";
type ButtonSize = "sm" | "md" | "lg";

export function Button({
  variant = "primary",
  size = "md",
  className = "",
  children,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant; size?: ButtonSize }) {
  const base =
    "inline-flex items-center justify-center gap-2 rounded-xl font-semibold transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0f6b6b] disabled:cursor-not-allowed disabled:opacity-55";
  const variants: Record<ButtonVariant, string> = {
    primary: "bg-[#0b4f4f] text-white shadow-sm hover:bg-[#0f6b6b]",
    secondary: "border border-slate-300 bg-white text-slate-800 shadow-xs hover:border-[#0f6b6b]/50 hover:bg-[#eef7f6]/60",
    ghost: "text-slate-700 hover:bg-slate-200/70",
    danger: "border border-red-200 bg-red-50 text-red-700 hover:bg-red-100",
  };
  const sizes: Record<ButtonSize, string> = {
    sm: "min-h-[44px] px-3.5 py-2 text-xs",
    md: "min-h-[44px] px-4 py-2 text-sm",
    lg: "min-h-[48px] px-5 py-3 text-sm sm:text-base",
  };
  return (
    <button
      type={props.type ?? "button"}
      className={`${base} ${variants[variant]} ${sizes[size]} ${className}`}
      {...props}
    >
      {children}
    </button>
  );
}

/* ---------------------------------- Card ---------------------------------- */
export function Card({
  className = "",
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={`rounded-2xl border border-slate-200/90 bg-white shadow-xs ${className}`}>
      {children}
    </div>
  );
}

/* ---------------------------------- Badge --------------------------------- */
type BadgeTone = "teal" | "emerald" | "amber" | "slate" | "red";

export function Badge({
  tone = "slate",
  children,
  className = "",
}: {
  tone?: BadgeTone;
  children: ReactNode;
  className?: string;
}) {
  const tones: Record<BadgeTone, string> = {
    teal: "border-[#0f6b6b]/20 bg-[#eef7f6] text-[#0b4f4f]",
    emerald: "border-emerald-200 bg-emerald-50 text-emerald-800",
    amber: "border-amber-200 bg-amber-50 text-amber-900",
    slate: "border-slate-200 bg-slate-100 text-slate-600",
    red: "border-red-200 bg-red-50 text-red-800",
  };
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold tracking-wide ${tones[tone]} ${className}`}
    >
      {children}
    </span>
  );
}

/* ------------------------------- StatusPill ------------------------------- */
export function StatusPill({
  state,
  label,
}: {
  state: "live" | "connected" | "reconnecting" | "stopped" | "muted";
  label?: string;
}) {
  if (state === "live") {
    return (
      <Badge tone="emerald">
        <Radio className="h-3 w-3" aria-hidden="true" />
        {label ?? "Live"}
      </Badge>
    );
  }
  if (state === "connected") {
    return (
      <Badge tone="emerald">
        <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
        {label ?? "Connected"}
      </Badge>
    );
  }
  if (state === "reconnecting") {
    return (
      <Badge tone="amber">
        <WifiOff className="h-3 w-3" aria-hidden="true" />
        {label ?? "Reconnecting…"}
      </Badge>
    );
  }
  if (state === "muted") {
    return (
      <Badge tone="amber">
        {label ?? "Muted"}
      </Badge>
    );
  }
  return <Badge tone="slate">{label ?? "Stopped"}</Badge>;
}

/* -------------------------------- AppHeader ------------------------------- */
export function AppHeader({
  onHome,
  right,
  subtitle,
  compact = false,
}: {
  onHome: () => void;
  right?: ReactNode;
  subtitle?: string;
  compact?: boolean;
}) {
  return (
    <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-[#f8f9f7]/95 backdrop-blur">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:absolute focus:left-3 focus:top-3 focus:z-50 focus:rounded-xl focus:bg-[#0b4f4f] focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white focus:shadow-lg"
      >
        Skip to main content
      </a>
      <div
        className={`mx-auto flex flex-wrap items-center justify-between gap-2 px-4 sm:px-6 ${
          compact ? "max-w-2xl py-2.5" : "max-w-6xl py-3"
        }`}
      >
        <button
          type="button"
          onClick={onHome}
          className="flex min-h-[44px] shrink-0 items-center gap-2.5 rounded-xl px-1 text-left"
        >
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#0b4f4f] text-white shadow-xs">
            <GraduationCap className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <span className="block whitespace-nowrap text-sm font-bold tracking-tight text-slate-950 sm:text-base">
              VidyaSetu AI
            </span>
            {subtitle && (
              <span className="block truncate text-[11px] font-medium text-slate-500">
                {subtitle}
              </span>
            )}
          </div>
        </button>
        {right && <div className="flex shrink-0 items-center gap-1.5 sm:gap-2.5">{right}</div>}
      </div>
    </header>
  );
}

/* ---------------------------------- Input --------------------------------- */
export function Input({
  label,
  id,
  required,
  hint,
  className = "",
  ...props
}: InputHTMLAttributes<HTMLInputElement> & {
  label: string;
  id: string;
  hint?: string;
}) {
  return (
    <div>
      <label htmlFor={id} className="block text-xs font-semibold text-slate-800">
        {label}
        {required && (
          <span className="ml-0.5 text-red-600" aria-hidden="true">
            *
          </span>
        )}
      </label>
      <input
        id={id}
        required={required}
        className={`mt-1.5 min-h-[46px] w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-500 transition focus:border-[#0f6b6b] ${className}`}
        {...props}
      />
      {hint && <p className="mt-1 text-[11px] text-slate-500">{hint}</p>}
    </div>
  );
}

/* ---------------------------- LanguageSelector ---------------------------- */
const LANG_ITEMS: Array<{ code: LanguageCode; native: string; sub: string }> = [
  { code: "ta", native: "தமிழ்", sub: "Tamil" },
  { code: "hi", native: "हिन्दी", sub: "Hindi" },
  { code: "en", native: "English", sub: "English" },
];

export function LanguageSelector({
  value,
  onChange,
  legend,
}: {
  value: LanguageCode;
  onChange: (lang: LanguageCode) => void;
  legend?: string;
}) {
  return (
    <fieldset>
      {legend && <legend className="mb-2 text-xs font-semibold text-slate-800">{legend}</legend>}
      <div className="grid grid-cols-3 gap-2">
        {LANG_ITEMS.map((item) => {
          const active = value === item.code;
          return (
            <button
              key={item.code}
              type="button"
              aria-pressed={active}
              onClick={() => onChange(item.code)}
              className={`min-h-[56px] rounded-xl border-2 px-2 py-2.5 text-center transition ${
                active
                  ? "border-[#0b4f4f] bg-[#eef7f6] text-[#0b4f4f] shadow-xs"
                  : "border-slate-200 bg-white text-slate-700 hover:border-slate-300"
              }`}
            >
              <span lang={item.code} className={`block text-[15px] font-bold lang-${item.code}`}>{item.native}</span>
              <span className="mt-0.5 block text-[11px] font-medium text-slate-500">
                {item.sub}
              </span>
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

/* ------------------------ Empty / Loading / Error ------------------------- */
export function EmptyState({
  title,
  description,
  icon,
}: {
  title: string;
  description: string;
  icon?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-slate-50/70 px-4 py-8 text-center">
      {icon && <div className="mb-2 text-slate-400">{icon}</div>}
      <p className="text-sm font-semibold text-slate-800">{title}</p>
      <p className="mt-1 max-w-sm text-xs text-slate-500">{description}</p>
    </div>
  );
}

export function LoadingState({ message = "Loading…" }: { message?: string }) {
  return (
    <div className="flex items-center justify-center gap-2.5 py-8 text-sm font-medium text-slate-600" role="status">
      <Loader2 className="h-4 w-4 animate-spin text-[#0f6b6b]" aria-hidden="true" />
      <span>{message}</span>
    </div>
  );
}

export function ErrorState({ message }: { message: string }) {
  return (
    <div
      role="alert"
      className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-3.5 py-3 text-xs leading-relaxed text-red-800 sm:text-sm"
    >
      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" aria-hidden="true" />
      <span>{message}</span>
    </div>
  );
}

/* ----------------------------- ConfirmDialog ------------------------------ */
export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  destructive = false,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 p-4 backdrop-blur-[1px]"
      onKeyDown={(e) => {
        if (e.key === "Escape") onCancel();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirm-dialog-title"
        aria-describedby="confirm-dialog-desc"
        className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-xl"
      >
        <h2 id="confirm-dialog-title" className="text-base font-bold text-slate-950">
          {title}
        </h2>
        <p id="confirm-dialog-desc" className="mt-2 text-sm leading-relaxed text-slate-600">
          {description}
        </p>
        <div className="mt-5 flex flex-wrap justify-end gap-2.5">
          <Button variant="secondary" autoFocus onClick={onCancel}>
            {cancelLabel}
          </Button>
          <Button variant={destructive ? "danger" : "primary"} onClick={onConfirm}>
            {confirmLabel}
          </Button>
        </div>
      </div>
    </div>
  );
}
