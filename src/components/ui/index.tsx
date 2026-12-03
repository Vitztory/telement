"use client";

import { useId, useRef, useState, type ComponentProps, type KeyboardEvent, type ReactNode } from "react";
import type { ConfidenceLevel } from "@/domain";
import { confidenceDash } from "./confidence";

/**
 * Dependency-free UI primitives. No domain logic and no hardcoded text:
 * every label comes in through props from the locale files.
 */

export function cx(...classes: (string | false | null | undefined)[]) {
  return classes.filter(Boolean).join(" ");
}

export function Container({ className, ...props }: ComponentProps<"div">) {
  return <div className={cx("mx-auto w-full max-w-5xl px-4 sm:px-6", className)} {...props} />;
}

// ---------------------------------------------------------------------------
// Buttons
// ---------------------------------------------------------------------------

type Variant = "primary" | "secondary" | "ghost" | "danger" | "lens";

const variants: Record<Variant, string> = {
  primary: "bg-brand text-on-brand shadow-soft hover:shadow-lift hover:-translate-y-px",
  lens: "bg-lens text-on-lens shadow-lift hover:-translate-y-px hover:brightness-105",
  secondary: "bg-card text-ink border border-line hover:border-brand/40 hover:bg-brand-soft/40 hover:-translate-y-px",
  ghost: "text-ink-soft hover:text-ink hover:bg-sunken",
  danger: "text-danger border border-danger/30 hover:bg-danger/10",
};

export function buttonClass(variant: Variant = "primary", size: "md" | "lg" | "sm" = "md") {
  return cx(
    "inline-flex select-none items-center justify-center gap-2 rounded-full font-semibold transition-all duration-200 active:translate-y-0 active:scale-[0.99] disabled:pointer-events-none disabled:opacity-40",
    size === "lg" ? "min-h-12 px-7 text-base" : size === "sm" ? "min-h-9 px-3.5 text-sm" : "min-h-11 px-5 text-sm",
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

// ---------------------------------------------------------------------------
// Surfaces
// ---------------------------------------------------------------------------

export function Card({ className, ...props }: ComponentProps<"div">) {
  return <div className={cx("rounded-card border border-line bg-card p-5 sm:p-7", className)} {...props} />;
}

export type Tone = "aptitude" | "passion" | "attitude" | "opportunity" | "brand" | "neutral";

const tones: Record<Tone, string> = {
  aptitude: "bg-aptitude-soft text-aptitude-deep",
  passion: "bg-passion-soft text-passion-deep",
  attitude: "bg-attitude-soft text-attitude-deep",
  opportunity: "bg-opportunity-soft text-opportunity-deep",
  brand: "bg-brand-soft text-brand",
  neutral: "bg-sunken text-ink-soft",
};

export function Badge({ tone = "neutral", className, children }: { tone?: Tone; className?: string; children: ReactNode }) {
  return (
    <span className={cx("inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold", tones[tone], className)}>
      {children}
    </span>
  );
}

export const toneDot: Record<Tone, string> = {
  aptitude: "bg-aptitude",
  passion: "bg-passion",
  attitude: "bg-attitude",
  opportunity: "bg-opportunity",
  brand: "bg-brand",
  neutral: "bg-ink-faint",
};

export const toneStroke: Record<Tone, string> = {
  aptitude: "var(--aptitude)",
  passion: "var(--passion)",
  attitude: "var(--attitude)",
  opportunity: "var(--opportunity)",
  brand: "var(--brand)",
  neutral: "var(--ink-faint)",
};

export function Eyebrow({ children, className }: { children: ReactNode; className?: string }) {
  return <p className={cx("text-xs font-semibold uppercase tracking-[0.14em] text-ink-faint", className)}>{children}</p>;
}

export function SectionTitle({ title, body, eyebrow }: { title: string; body?: string; eyebrow?: string }) {
  return (
    <div className="mb-5">
      {eyebrow && <Eyebrow className="mb-1">{eyebrow}</Eyebrow>}
      <h2 className="text-2xl font-bold">{title}</h2>
      {body && <p className="mt-1 max-w-2xl text-ink-soft">{body}</p>}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Confidence: dotted (early hint) → dashed (emerging) → solid (clearer)
// ---------------------------------------------------------------------------

export { confidenceDash };

/** Horizontal strength line whose stroke style shows confidence. Grows from the start edge. */
export function ConfidenceBar({ value, level, tone, label }: { value: number; level: ConfidenceLevel; tone: Tone; label: string }) {
  const pct = Math.round(Math.min(1, Math.max(0, value)) * 100);
  return (
    <div role="meter" aria-label={label} aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} className="relative h-3 w-full">
      <svg className="absolute inset-0 h-full w-full flip-rtl" preserveAspectRatio="none" viewBox="0 0 100 12" aria-hidden>
        <line x1="2" y1="6" x2="98" y2="6" stroke="var(--track)" strokeWidth="4" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
        <line
          x1="2"
          y1="6"
          x2={Math.max(2.5, 2 + pct * 0.96)}
          y2="6"
          stroke={toneStroke[tone]}
          strokeWidth="6"
          strokeLinecap="round"
          strokeDasharray={confidenceDash(level)}
          vectorEffect="non-scaling-stroke"
          className="transition-all duration-700"
        />
      </svg>
    </div>
  );
}

/** Small legend sample of a confidence line style. */
export function ConfidenceSample({ level, tone = "brand" }: { level: ConfidenceLevel; tone?: Tone }) {
  return (
    <svg width="28" height="8" viewBox="0 0 28 8" aria-hidden className="inline-block">
      <line x1="3" y1="4" x2="25" y2="4" stroke={toneStroke[tone]} strokeWidth="4" strokeLinecap="round" strokeDasharray={confidenceDash(level)} />
    </svg>
  );
}

/** Plain filled bar (no confidence semantics). */
export function Meter({ value, tone = "brand", label }: { value: number; tone?: Tone; label: string }) {
  const pct = Math.round(Math.min(1, Math.max(0, value)) * 100);
  return (
    <div role="meter" aria-label={label} aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} className="h-2 w-full overflow-hidden rounded-full bg-track">
      <div className={cx("h-full rounded-full transition-all duration-700", tone === "brand" ? "bg-lens" : toneDot[tone])} style={{ width: `${pct}%` }} />
    </div>
  );
}

export function ProgressRing({ value, size = 44, label, children }: { value: number; size?: number; label?: string; children?: ReactNode }) {
  const r = (size - 6) / 2;
  const c = 2 * Math.PI * r;
  const pct = Math.min(1, Math.max(0, value));
  return (
    <div className="relative grid shrink-0 place-items-center" style={{ width: size, height: size }} role={label ? "img" : undefined} aria-label={label}>
      <svg width={size} height={size} className="-rotate-90" aria-hidden>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--track)" strokeWidth="5" />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="var(--brand)"
          strokeWidth="5"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - pct)}
          className="transition-[stroke-dashoffset] duration-700"
        />
      </svg>
      {children && <span className="absolute text-xs font-bold">{children}</span>}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Progressive disclosure
// ---------------------------------------------------------------------------

/** Accessible drawer built on <details>. */
export function Disclosure({
  title,
  subtitle,
  icon,
  defaultOpen = false,
  className,
  children,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  icon?: ReactNode;
  defaultOpen?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <details open={defaultOpen} className={cx("group rounded-card border border-line bg-card transition-colors open:border-brand/25", className)}>
      <summary className="flex min-h-14 cursor-pointer items-center gap-3 rounded-card px-5 py-4 transition-colors hover:bg-sunken/70 active:scale-[0.995] sm:px-6">
        {icon}
        <div className="min-w-0 flex-1">
          <h2 className="text-base font-semibold">{title}</h2>
          {subtitle && <p className="text-sm text-ink-soft">{subtitle}</p>}
        </div>
        <ChevronIcon className="text-ink-faint transition-transform duration-200 group-open:rotate-180" />
      </summary>
      <div className="animate-fade-up px-5 pb-6 sm:px-6">{children}</div>
    </details>
  );
}

/** Accessible tabs (arrow keys follow reading direction). */
export function Tabs({
  tabs,
  label,
  className,
}: {
  tabs: { id: string; label: ReactNode; content: ReactNode }[];
  label: string;
  className?: string;
}) {
  const [active, setActive] = useState(tabs[0]?.id);
  const baseId = useId();
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const current = tabs.find((t) => t.id === active) ?? tabs[0];

  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const rtl = getComputedStyle(e.currentTarget).direction === "rtl";
    const next = rtl ? "ArrowLeft" : "ArrowRight";
    const prev = rtl ? "ArrowRight" : "ArrowLeft";
    const i = tabs.findIndex((t) => t.id === current.id);
    let j = i;
    if (e.key === next) j = (i + 1) % tabs.length;
    else if (e.key === prev) j = (i - 1 + tabs.length) % tabs.length;
    else if (e.key === "Home") j = 0;
    else if (e.key === "End") j = tabs.length - 1;
    else return;
    e.preventDefault();
    setActive(tabs[j].id);
    refs.current[j]?.focus();
  };

  return (
    <div className={className}>
      <div role="tablist" aria-label={label} onKeyDown={onKey} className="flex gap-1 overflow-x-auto rounded-xl border border-line bg-sunken p-1">
        {tabs.map((t, i) => {
          const selected = t.id === current.id;
          return (
            <button
              key={t.id}
              ref={(el) => {
                refs.current[i] = el;
              }}
              type="button"
              role="tab"
              id={`${baseId}-tab-${t.id}`}
              aria-selected={selected}
              aria-controls={`${baseId}-panel-${t.id}`}
              tabIndex={selected ? 0 : -1}
              onClick={() => setActive(t.id)}
              className={cx(
                "min-h-10 flex-1 whitespace-nowrap rounded-lg px-4 text-sm font-semibold transition-all active:scale-[0.99]",
                selected ? "bg-card text-brand shadow-soft ring-1 ring-line" : "text-ink-soft hover:bg-card/60 hover:text-ink",
              )}
            >
              {t.label}
            </button>
          );
        })}
      </div>
      <div
        key={current.id}
        role="tabpanel"
        id={`${baseId}-panel-${current.id}`}
        aria-labelledby={`${baseId}-tab-${current.id}`}
        tabIndex={0}
        className="animate-fade-up pt-5 focus-visible:outline-offset-4"
      >
        {current.content}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Icons (decorative; directional ones mirror in RTL)
// ---------------------------------------------------------------------------

export function ArrowIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 20 20" fill="none" aria-hidden className={cx("h-4 w-4 flip-rtl", className)}>
      <path d="M4 10h12m0 0-5-5m5 5-5 5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function BackIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 20 20" fill="none" aria-hidden className={cx("h-4 w-4 flip-rtl", className)}>
      <path d="M16 10H4m0 0 5-5m-5 5 5 5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function ChevronIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 20 20" fill="none" aria-hidden className={cx("h-5 w-5 shrink-0", className)}>
      <path d="m5 8 5 5 5-5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function CheckIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 16 16" fill="none" aria-hidden className={cx("h-3.5 w-3.5", className)}>
      <path d="m3.5 8.5 3 3 6-7" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function SparkIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 20 20" aria-hidden className={cx("h-4 w-4", className)} fill="currentColor">
      <path d="M10 1.5c.4 3.9 2.6 6.1 6.5 6.5v.1c-3.9.4-6.1 2.6-6.5 6.5h-.1C9.5 10.7 7.3 8.5 3.4 8.1V8C7.3 7.6 9.5 5.4 9.9 1.5h.1Z" />
      <path d="M15.5 13c.2 1.7 1 2.5 2.7 2.7-1.7.2-2.5 1-2.7 2.7-.2-1.7-1-2.5-2.7-2.7 1.7-.2 2.5-1 2.7-2.7Z" opacity=".7" />
    </svg>
  );
}
