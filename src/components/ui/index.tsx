import type { ComponentProps, ReactNode } from "react";

/** Small, dependency-free UI primitives. No domain knowledge here. */

export function cx(...classes: (string | false | null | undefined)[]) {
  return classes.filter(Boolean).join(" ");
}

export function Container({ className, ...props }: ComponentProps<"div">) {
  return <div className={cx("mx-auto w-full max-w-4xl px-4 sm:px-6", className)} {...props} />;
}

type Variant = "primary" | "secondary" | "ghost" | "danger";

const variants: Record<Variant, string> = {
  primary: "bg-brand text-white hover:bg-brand/90 shadow-sm",
  secondary: "bg-card text-ink border border-line hover:border-brand/40 hover:bg-brand-soft/40",
  ghost: "text-ink-soft hover:text-ink hover:bg-black/5",
  danger: "text-red-700 border border-red-200 hover:bg-red-50",
};

export function buttonClass(variant: Variant = "primary", size: "md" | "lg" | "sm" = "md") {
  return cx(
    "inline-flex items-center justify-center gap-2 rounded-full font-medium transition-colors disabled:opacity-40 disabled:pointer-events-none",
    size === "lg" ? "px-6 py-3 text-base" : size === "sm" ? "px-3 py-1.5 text-sm" : "px-5 py-2.5 text-sm",
    variants[variant],
  );
}

export function Button({
  variant = "primary",
  size = "md",
  className,
  ...props
}: ComponentProps<"button"> & { variant?: Variant; size?: "md" | "lg" | "sm" }) {
  return <button type="button" className={cx(buttonClass(variant, size), className)} {...props} />;
}

export function Card({ className, ...props }: ComponentProps<"div">) {
  return <div className={cx("rounded-2xl border border-line bg-card p-5 sm:p-6", className)} {...props} />;
}

export type Tone = "aptitude" | "passion" | "attitude" | "opportunity" | "brand" | "neutral";

const tones: Record<Tone, string> = {
  aptitude: "bg-aptitude-soft text-aptitude",
  passion: "bg-passion-soft text-passion",
  attitude: "bg-attitude-soft text-attitude",
  opportunity: "bg-opportunity-soft text-opportunity",
  brand: "bg-brand-soft text-brand",
  neutral: "bg-black/5 text-ink-soft",
};

export function Badge({ tone = "neutral", className, children }: { tone?: Tone; className?: string; children: ReactNode }) {
  return (
    <span className={cx("inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium", tones[tone], className)}>
      {children}
    </span>
  );
}

const barColors: Record<Tone, string> = {
  aptitude: "bg-aptitude",
  passion: "bg-passion",
  attitude: "bg-attitude",
  opportunity: "bg-opportunity",
  brand: "bg-brand",
  neutral: "bg-ink-soft",
};

/** Horizontal bar; grows from the start edge in both LTR and RTL. */
export function Meter({ value, tone = "brand", label }: { value: number; tone?: Tone; label: string }) {
  const pct = Math.round(Math.min(1, Math.max(0, value)) * 100);
  return (
    <div role="meter" aria-label={label} aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} className="h-2 w-full overflow-hidden rounded-full bg-black/5">
      <div className={cx("h-full rounded-full transition-all duration-500", barColors[tone])} style={{ width: `${pct}%` }} />
    </div>
  );
}

export function SectionTitle({ title, body }: { title: string; body?: string }) {
  return (
    <div className="mb-4">
      <h2 className="text-xl font-semibold">{title}</h2>
      {body && <p className="mt-1 text-ink-soft">{body}</p>}
    </div>
  );
}

export function ArrowIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 20 20" fill="none" aria-hidden className={cx("h-4 w-4 flip-rtl", className)}>
      <path d="M4 10h12m0 0-5-5m5 5-5 5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function BackIcon({ className }: { className?: string }) {
  return <ArrowIcon className={cx("rotate-180", className)} />;
}
