"use client";

import { useEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type PointerEvent, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { toggleWithSwap, type Answer, type MultiChoiceQuestion, type Question } from "@/domain";
import { logPilotEvent } from "@/state/pilotStore";
import { Badge, CheckIcon, cx } from "@/components/ui";

/**
 * Tactile inputs for each question kind. Pure UI: receives the current answer and
 * reports a new one. Number keys choose options (1–9) or scale points (1–5).
 */
export function QuestionInput({
  question,
  answer,
  onChange,
}: {
  question: Question;
  answer: Answer | undefined;
  onChange: (a: Answer | undefined) => void;
}) {
  const t = useTranslations(`questions.${question.id}`);

  // Keyboard shortcuts: digits pick an option / scale point.
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (target && ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName)) return;
      const n = Number(e.key);
      if (!Number.isInteger(n) || n < 1) return;
      switch (question.kind) {
        case "single":
        case "context":
          if (n <= question.options.length) onChange({ kind: question.kind, optionId: question.options[n - 1].id } as Answer);
          break;
        case "multi":
          // Handled by MultiPicker, which also announces swaps.
          break;
        case "energy":
        case "belief":
          if (n <= 5) onChange({ kind: question.kind, value: n } as Answer);
          break;
        case "tradeoff":
          if (n <= 5) onChange({ kind: "tradeoff", lean: (n - 3) as -2 | -1 | 0 | 1 | 2 });
          break;
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [question, answer, onChange]);

  switch (question.kind) {
    case "single":
    case "context": {
      const selected = answer && (answer.kind === "single" || answer.kind === "context") ? answer.optionId : undefined;
      return (
        <div role="radiogroup" aria-label={t("prompt")} className="grid gap-2.5 sm:grid-cols-2">
          {question.options.map((o, i) => (
            <OptionTile
              key={o.id}
              index={i + 1}
              role="radio"
              selected={selected === o.id}
              onClick={() => onChange({ kind: question.kind, optionId: o.id } as Answer)}
            >
              {t(`options.${o.id}`)}
            </OptionTile>
          ))}
        </div>
      );
    }

    case "multi":
      return <MultiPicker question={question} selected={answer?.kind === "multi" ? answer.optionIds : []} onChange={onChange} />;

    case "energy":
      return (
        <EnergyBattery
          value={answer?.kind === "energy" ? answer.value : undefined}
          onChange={(v) => onChange({ kind: "energy", value: v })}
        />
      );

    case "belief":
      return (
        <AgreementScale
          value={answer?.kind === "belief" ? answer.value : undefined}
          onChange={(v) => onChange({ kind: "belief", value: v })}
        />
      );

    case "tradeoff":
      return (
        <TradeoffBalance
          a={t(`options.${question.optionA.id}`)}
          b={t(`options.${question.optionB.id}`)}
          value={answer?.kind === "tradeoff" ? answer.lean : undefined}
          onChange={(l) => onChange({ kind: "tradeoff", lean: l })}
        />
      );
  }
}

function OptionTile({
  index,
  selected,
  role,
  disabled,
  nudge,
  onClick,
  children,
}: {
  index: number;
  selected: boolean;
  role: "radio" | "checkbox";
  disabled?: boolean;
  /** Changes each time this tile was just swapped out, to replay a small nudge. */
  nudge?: number;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      role={role}
      aria-checked={selected}
      data-swapped={nudge !== undefined || undefined}
      disabled={disabled}
      onClick={onClick}
      className={cx(
        "group relative flex min-h-16 w-full items-center gap-3 rounded-xl border-2 px-4 py-3 text-start transition-all duration-200 active:scale-[0.99]",
        selected
          ? "border-brand bg-brand-soft shadow-lift"
          : "border-line bg-card hover:-translate-y-0.5 hover:border-brand/40 hover:shadow-lift active:translate-y-0",
        disabled && "opacity-40 hover:translate-y-0 hover:shadow-soft",
      )}
    >
      {/* Swapped out: a brief flash (a keyed overlay, so the button itself keeps focus). */}
      {nudge !== undefined && <span key={nudge} aria-hidden className="pointer-events-none absolute inset-0 animate-swap-out rounded-xl border-2 border-brand" />}
      <kbd
        aria-hidden
        className={cx(
          "grid h-7 w-7 shrink-0 place-items-center rounded-lg border font-sans text-xs font-bold transition-colors",
          selected ? "border-brand bg-brand text-on-brand" : "border-line bg-sunken text-ink-faint group-hover:text-ink-soft",
        )}
      >
        {selected ? <CheckIcon className="animate-pop" /> : index}
      </kbd>
      <span className="flex-1 font-medium leading-snug">{children}</span>
    </button>
  );
}

/**
 * "Pick up to N" without dead ends: at the limit, a new pick swaps out the oldest one,
 * with a short visual nudge and a polite screen-reader announcement. Number keys work the same way.
 */
function MultiPicker({
  question,
  selected,
  onChange,
}: {
  question: MultiChoiceQuestion;
  selected: string[];
  onChange: (a: Answer | undefined) => void;
}) {
  const t = useTranslations(`questions.${question.id}`);
  const tDiscover = useTranslations("Discover");
  const tj = useTranslations("Journey");
  const [swap, setSwap] = useState<{ in: string; out: string; n: number } | null>(null);
  const full = selected.length >= question.maxSelect;

  const toggle = (id: string) => {
    const { next, swappedOut } = toggleWithSwap(selected, id, question.maxSelect);
    setSwap((prev) => (swappedOut ? { in: id, out: swappedOut, n: (prev?.n ?? 0) + 1 } : null));
    if (swappedOut) logPilotEvent({ type: "swap", questionId: question.id, in: id, out: swappedOut });
    onChange(next.length ? { kind: "multi", optionIds: next } : undefined);
  };
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (target && ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName)) return;
      const n = Number(e.key);
      if (!Number.isInteger(n) || n < 1 || n > question.options.length) return;
      const id = question.options[n - 1].id;
      const { next, swappedOut } = toggleWithSwap(selected, id, question.maxSelect);
      setSwap((prev) => (swappedOut ? { in: id, out: swappedOut, n: (prev?.n ?? 0) + 1 } : null));
    if (swappedOut) logPilotEvent({ type: "swap", questionId: question.id, in: id, out: swappedOut });
      onChange(next.length ? { kind: "multi", optionIds: next } : undefined);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [question, selected, onChange]);

  return (
    <div className="space-y-3">
      <p className="flex flex-wrap items-center gap-2 text-sm text-ink-soft">
        <Badge tone={full ? "brand" : "neutral"}>{tDiscover("selected", { count: selected.length })}</Badge>
        {full ? tj("swapHint") : tDiscover("pickUpTo", { count: question.maxSelect })}
      </p>
      <div role="group" aria-label={t("prompt")} className="grid gap-2.5 sm:grid-cols-2">
        {question.options.map((o, i) => (
          <OptionTile
            key={o.id}
            index={i + 1}
            role="checkbox"
            selected={selected.includes(o.id)}
            nudge={swap?.out === o.id ? swap.n : undefined}
            onClick={() => toggle(o.id)}
          >
            {t(`options.${o.id}`)}
          </OptionTile>
        ))}
      </div>
      <p role="status" aria-live="polite" className="sr-only">
        {swap ? tj("swapped", { in: t(`options.${swap.in}`), out: t(`options.${swap.out}`) }) : ""}
      </p>
    </div>
  );
}

type Five = 1 | 2 | 3 | 4 | 5;
const FIVE: Five[] = [1, 2, 3, 4, 5];

/** Move a 1–5 value with arrow keys, following reading direction. */
function useScaleKeys(value: number | undefined, onChange: (v: Five) => void) {
  return (e: KeyboardEvent<HTMLDivElement>) => {
    const rtl = getComputedStyle(e.currentTarget).direction === "rtl";
    const up = rtl ? "ArrowLeft" : "ArrowRight";
    const down = rtl ? "ArrowRight" : "ArrowLeft";
    const cur = value ?? 3;
    if (e.key === up || e.key === "ArrowUp") onChange(Math.min(5, cur + 1) as Five);
    else if (e.key === down || e.key === "ArrowDown") onChange(Math.max(1, cur - 1) as Five);
    else return;
    e.preventDefault();
  };
}

/** Energy as a battery: drains (1) → energizes (5). */
function EnergyBattery({ value, onChange }: { value?: number; onChange: (v: Five) => void }) {
  const t = useTranslations("Scales.energy");
  const onKey = useScaleKeys(value, onChange);
  const fills = ["bg-passion/70", "bg-attitude/70", "bg-ink-faint/60", "bg-opportunity/80", "bg-lens"];
  return (
    <fieldset>
      <legend className="mb-4 text-sm font-medium text-ink-soft">{t("label")}</legend>
      <div className="flex items-center gap-1.5">
        <div role="radiogroup" aria-label={t("label")} onKeyDown={onKey} className="grid flex-1 grid-cols-5 gap-1.5 rounded-xl border-2 border-line bg-card p-1.5">
          {FIVE.map((p) => {
            const on = value !== undefined && p <= value;
            return (
              <button
                key={p}
                type="button"
                role="radio"
                aria-checked={value === p}
                aria-label={t(String(p))}
                tabIndex={value === p || (value === undefined && p === 3) ? 0 : -1}
                onClick={() => onChange(p)}
                className={cx(
                  "h-14 rounded-xl transition-all duration-300 sm:h-16",
                  on ? cx(fills[(value ?? 1) - 1], "shadow-soft") : "bg-sunken hover:bg-track",
                  value === p && "ring-2 ring-brand ring-offset-2 ring-offset-card",
                )}
              />
            );
          })}
        </div>
        <span aria-hidden className="h-6 w-2 rounded-e-md bg-track" />
      </div>
      <div className="mt-3 flex items-start justify-between gap-3 text-sm">
        <span className="text-ink-faint">{t("1")}</span>
        <span aria-live="polite" className={cx("text-center text-base font-bold", value ? "text-ink" : "text-transparent")}>
          {value ? t(String(value)) : "·"}
        </span>
        <span className="text-end text-ink-faint">{t("5")}</span>
      </div>
    </fieldset>
  );
}

/** Agreement with a belief: five tactile pills. */
function AgreementScale({ value, onChange }: { value?: number; onChange: (v: Five) => void }) {
  const t = useTranslations("Scales.belief");
  const onKey = useScaleKeys(value, onChange);
  return (
    <fieldset>
      <legend className="mb-4 text-sm font-medium text-ink-soft">{t("label")}</legend>
      <div role="radiogroup" aria-label={t("label")} onKeyDown={onKey} className="grid gap-2 sm:grid-cols-5">
        {FIVE.map((p) => (
          <button
            key={p}
            type="button"
            role="radio"
            aria-checked={value === p}
            tabIndex={value === p || (value === undefined && p === 3) ? 0 : -1}
            onClick={() => onChange(p)}
            className={cx(
              "flex min-h-14 items-center gap-3 rounded-xl border-2 px-4 text-start text-sm font-semibold transition-all active:scale-[0.99] sm:flex-col sm:justify-center sm:gap-2 sm:px-2 sm:py-3 sm:text-center",
              value === p ? "-translate-y-0.5 border-brand bg-brand-soft shadow-lift" : "border-line bg-card hover:-translate-y-0.5 hover:border-brand/40",
            )}
          >
            <span aria-hidden className={cx("rounded-full transition-all", value === p ? "bg-brand" : "bg-brand/25")} style={{ width: 6 + p * 3.5, height: 6 + p * 3.5 }} />
            {t(String(p))}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

/**
 * Horizontal swipe for touch and pen (mouse keeps plain clicks). Calls back with whether the swipe
 * moved toward the reading-direction *start* (left in LTR, right in RTL). Vertical scrolling still works.
 */
export const SWIPE_THRESHOLD = 56;
function useSwipe(onSwipe: (towardStart: boolean) => void) {
  const drag = useRef<{ x: number; y: number; moved: boolean; rtl: boolean } | null>(null);
  /** Swallow only the click that the same drag gesture produces (browsers may not fire one at all). */
  const suppressUntil = useRef(0);
  const [dx, setDx] = useState(0);
  const [rtl, setRtl] = useState(false);
  const reset = () => {
    drag.current = null;
    setDx(0);
  };
  const handlers = {
    onPointerDown: (e: PointerEvent<HTMLDivElement>) => {
      suppressUntil.current = 0; // a new gesture: any click from the previous one has passed
      if (e.pointerType === "mouse") return;
      const isRtl = getComputedStyle(e.currentTarget).direction === "rtl";
      setRtl(isRtl);
      drag.current = { x: e.clientX, y: e.clientY, moved: false, rtl: isRtl };
    },
    onPointerMove: (e: PointerEvent<HTMLDivElement>) => {
      const d = drag.current;
      if (!d) return;
      const x = e.clientX - d.x;
      if (!d.moved && Math.abs(x) > 8 && Math.abs(x) > Math.abs(e.clientY - d.y)) {
        d.moved = true;
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          /* pointer already gone (e.g. synthetic or cancelled): the swipe still works without capture */
        }
      }
      if (d.moved) setDx(x);
    },
    onPointerUp: (e: PointerEvent<HTMLDivElement>) => {
      const d = drag.current;
      if (d?.moved) {
        suppressUntil.current = e.timeStamp + 400;
        const x = e.clientX - d.x;
        if (Math.abs(x) >= SWIPE_THRESHOLD) onSwipe(d.rtl ? x > 0 : x < 0);
      }
      reset();
    },
    onPointerCancel: reset,
    onClickCapture: (e: MouseEvent) => {
      if (e.timeStamp > suppressUntil.current) return;
      suppressUntil.current = 0;
      e.preventDefault();
      e.stopPropagation();
    },
  };
  const towardStart = rtl ? dx > 0 : dx < 0;
  const pull: "start" | "end" | null = Math.abs(dx) >= SWIPE_THRESHOLD / 2 ? (towardStart ? "start" : "end") : null;
  const style = dx ? { transform: `translateX(${dx * 0.35}px) rotate(${dx * 0.02}deg)`, transition: "none" } : undefined;
  return { handlers, pull, style };
}

type Lean = -2 | -1 | 0 | 1 | 2;
const LEANS: Lean[] = [-2, -1, 0, 1, 2];

/** Trade-off as a balance: the beam tilts toward the side you lean to. */
function TradeoffBalance({ a, b, value, onChange }: { a: string; b: string; value?: Lean; onChange: (l: Lean) => void }) {
  const t = useTranslations("Scales.tradeoff");
  const onKey = useScaleKeys(value === undefined ? undefined : value + 3, (v) => onChange((v - 3) as Lean));
  const label = (l: Lean) => (l === 0 ? t("equal") : `${Math.abs(l) === 2 ? t("strong") : t("lean")}: ${l < 0 ? a : b}`);
  const tj = useTranslations("Journey");
  const swipe = useSwipe((towardStart) => onChange(towardStart ? -2 : 2));
  const side = (active: boolean, pulled: boolean) =>
    cx(
      "flex min-h-24 items-center rounded-xl border-2 p-4 text-base font-bold leading-snug transition-all duration-300 active:scale-[0.99]",
      active ? "-translate-y-1 border-brand bg-brand-soft shadow-lift" : "border-line bg-card hover:border-brand/40",
      pulled && "scale-[1.03] border-brand/60",
    );
  return (
    <fieldset>
      <legend className="mb-4 text-sm font-medium text-ink-soft">{t("label")}</legend>
      <div {...swipe.handlers} className="grid touch-pan-y grid-cols-2 gap-3 transition-transform duration-300" style={swipe.style} data-testid="tradeoff-deck">
        <button type="button" onClick={() => onChange(-2)} aria-label={label(-2)} className={cx(side(value !== undefined && value < 0, swipe.pull === "start"), "justify-start text-start")}>
          {a}
        </button>
        <button type="button" onClick={() => onChange(2)} aria-label={label(2)} className={cx(side(value !== undefined && value > 0, swipe.pull === "end"), "justify-end text-end")}>
          {b}
        </button>
      </div>
      <p className="mt-2 hidden text-center text-xs text-ink-faint pointer-coarse:block">{tj("swipeHint")}</p>

      <div className="relative mx-auto mt-6 max-w-md px-2">
        <div
          aria-hidden
          className="mx-4 h-1.5 rounded-full bg-lens transition-transform duration-500"
          style={{ transform: `rotate(calc(${value ?? 0} * 3deg * var(--dir)))` }}
        />
        <div aria-hidden className="mx-auto h-0 w-0 border-x-[10px] border-b-[14px] border-x-transparent border-b-line" />
        <div role="radiogroup" aria-label={t("label")} onKeyDown={onKey} className="absolute inset-x-0 -top-4 flex items-center justify-between">
          {LEANS.map((l) => (
            <button
              key={l}
              type="button"
              role="radio"
              aria-checked={value === l}
              aria-label={label(l)}
              title={label(l)}
              tabIndex={value === l || (value === undefined && l === 0) ? 0 : -1}
              onClick={() => onChange(l)}
              className="group grid h-11 w-11 place-items-center"
            >
              <span
                className={cx(
                  "block rounded-full border-[3px] transition-all duration-300",
                  value === l ? "scale-110 border-brand bg-brand shadow-lift" : "border-brand/35 bg-card group-hover:border-brand",
                  Math.abs(l) === 2 ? "h-7 w-7" : Math.abs(l) === 1 ? "h-5 w-5" : "h-4 w-4",
                )}
              />
            </button>
          ))}
        </div>
      </div>
      <p aria-live="polite" className="mt-4 min-h-6 text-center text-sm font-semibold text-ink-soft">
        {value !== undefined ? label(value) : ""}
      </p>
    </fieldset>
  );
}
