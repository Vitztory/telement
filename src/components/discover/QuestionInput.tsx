"use client";

import { useEffect, type KeyboardEvent, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import type { Answer, Question } from "@/domain";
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
  const tDiscover = useTranslations("Discover");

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
        case "multi": {
          if (n > question.options.length) return;
          const id = question.options[n - 1].id;
          const cur = answer?.kind === "multi" ? answer.optionIds : [];
          const next = cur.includes(id) ? cur.filter((x) => x !== id) : cur.length < question.maxSelect ? [...cur, id] : cur;
          onChange(next.length ? { kind: "multi", optionIds: next } : undefined);
          break;
        }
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

    case "multi": {
      const selected = answer?.kind === "multi" ? answer.optionIds : [];
      const full = selected.length >= question.maxSelect;
      const toggle = (id: string) => {
        const next = selected.includes(id) ? selected.filter((x) => x !== id) : full ? selected : [...selected, id];
        onChange(next.length ? { kind: "multi", optionIds: next } : undefined);
      };
      return (
        <div className="space-y-3">
          <p className="flex flex-wrap items-center gap-2 text-sm text-ink-soft" aria-live="polite">
            <Badge tone={full ? "brand" : "neutral"}>{tDiscover("selected", { count: selected.length })}</Badge>
            {tDiscover("pickUpTo", { count: question.maxSelect })}
          </p>
          <div role="group" aria-label={t("prompt")} className="grid gap-2.5 sm:grid-cols-2">
            {question.options.map((o, i) => {
              const isOn = selected.includes(o.id);
              return (
                <OptionTile key={o.id} index={i + 1} role="checkbox" selected={isOn} disabled={!isOn && full} onClick={() => toggle(o.id)}>
                  {t(`options.${o.id}`)}
                </OptionTile>
              );
            })}
          </div>
        </div>
      );
    }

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
  onClick,
  children,
}: {
  index: number;
  selected: boolean;
  role: "radio" | "checkbox";
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      role={role}
      aria-checked={selected}
      disabled={disabled}
      onClick={onClick}
      className={cx(
        "group flex min-h-16 w-full items-center gap-3 rounded-2xl border-2 px-4 py-3 text-start transition-all duration-200",
        selected
          ? "-translate-y-0.5 border-brand bg-brand-soft shadow-lift"
          : "border-line bg-card shadow-soft hover:-translate-y-0.5 hover:border-brand/40 hover:shadow-lift active:translate-y-0",
        disabled && "opacity-40 hover:translate-y-0 hover:shadow-soft",
      )}
    >
      <kbd
        aria-hidden
        className={cx(
          "grid h-7 w-7 shrink-0 place-items-center rounded-lg border font-sans text-xs font-bold transition-colors",
          selected ? "border-brand bg-brand text-on-brand" : "border-line bg-sunken text-ink-faint group-hover:text-ink-soft",
        )}
      >
        {selected ? <CheckIcon /> : index}
      </kbd>
      <span className="flex-1 font-medium leading-snug">{children}</span>
    </button>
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
        <div role="radiogroup" aria-label={t("label")} onKeyDown={onKey} className="grid flex-1 grid-cols-5 gap-1.5 rounded-2xl border-2 border-line bg-card p-1.5 shadow-soft">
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
                  on ? cx(fills[(value ?? 1) - 1], "shadow-soft") : "bg-sunken hover:bg-line",
                  value === p && "ring-2 ring-brand ring-offset-2 ring-offset-card",
                )}
              />
            );
          })}
        </div>
        <span aria-hidden className="h-6 w-2 rounded-e-md bg-line" />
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
              "flex min-h-14 items-center gap-3 rounded-2xl border-2 px-4 text-start text-sm font-semibold transition-all sm:flex-col sm:justify-center sm:gap-2 sm:px-2 sm:py-3 sm:text-center",
              value === p ? "-translate-y-0.5 border-brand bg-brand-soft shadow-lift" : "border-line bg-card shadow-soft hover:-translate-y-0.5 hover:border-brand/40",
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

type Lean = -2 | -1 | 0 | 1 | 2;
const LEANS: Lean[] = [-2, -1, 0, 1, 2];

/** Trade-off as a balance: the beam tilts toward the side you lean to. */
function TradeoffBalance({ a, b, value, onChange }: { a: string; b: string; value?: Lean; onChange: (l: Lean) => void }) {
  const t = useTranslations("Scales.tradeoff");
  const onKey = useScaleKeys(value === undefined ? undefined : value + 3, (v) => onChange((v - 3) as Lean));
  const label = (l: Lean) => (l === 0 ? t("equal") : `${Math.abs(l) === 2 ? t("strong") : t("lean")}: ${l < 0 ? a : b}`);
  const side = (active: boolean) =>
    cx(
      "flex min-h-24 items-center rounded-2xl border-2 p-4 text-base font-bold leading-snug transition-all duration-300",
      active ? "-translate-y-1 border-brand bg-brand-soft shadow-lift" : "border-line bg-card shadow-soft hover:border-brand/40",
    );
  return (
    <fieldset>
      <legend className="mb-4 text-sm font-medium text-ink-soft">{t("label")}</legend>
      <div className="grid grid-cols-2 gap-3">
        <button type="button" onClick={() => onChange(-2)} aria-label={label(-2)} className={cx(side(value !== undefined && value < 0), "justify-start text-start")}>
          {a}
        </button>
        <button type="button" onClick={() => onChange(2)} aria-label={label(2)} className={cx(side(value !== undefined && value > 0), "justify-end text-end")}>
          {b}
        </button>
      </div>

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
