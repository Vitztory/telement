"use client";

import { useTranslations } from "next-intl";
import type { Answer, Question } from "@/domain";
import { cx } from "@/components/ui";

/**
 * Renders the right input for each question kind. Pure UI: it receives the
 * current answer and reports a new one; it doesn't know about scoring.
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

  switch (question.kind) {
    case "single":
    case "context": {
      const selected = answer && (answer.kind === "single" || answer.kind === "context") ? answer.optionId : undefined;
      return (
        <div role="radiogroup" aria-label={t("prompt")} className="grid gap-2">
          {question.options.map((o) => (
            <OptionButton
              key={o.id}
              role="radio"
              selected={selected === o.id}
              onClick={() => onChange({ kind: question.kind, optionId: o.id } as Answer)}
            >
              {t(`options.${o.id}`)}
            </OptionButton>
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
        <div>
          <p className="mb-3 text-sm text-ink-soft" aria-live="polite">
            {tDiscover("pickUpTo", { count: question.maxSelect })} · {tDiscover("selected", { count: selected.length })}
          </p>
          <div className="grid gap-2 sm:grid-cols-2">
            {question.options.map((o) => {
              const isOn = selected.includes(o.id);
              return (
                <OptionButton
                  key={o.id}
                  role="checkbox"
                  selected={isOn}
                  disabled={!isOn && full}
                  onClick={() => toggle(o.id)}
                >
                  {t(`options.${o.id}`)}
                </OptionButton>
              );
            })}
          </div>
        </div>
      );
    }

    case "energy":
    case "belief": {
      const value = answer && (answer.kind === "energy" || answer.kind === "belief") ? answer.value : undefined;
      return <FivePointScale kind={question.kind} value={value} onChange={(v) => onChange({ kind: question.kind, value: v } as Answer)} />;
    }

    case "tradeoff": {
      const lean = answer?.kind === "tradeoff" ? answer.lean : undefined;
      return (
        <TradeoffScale
          a={t(`options.${question.optionA.id}`)}
          b={t(`options.${question.optionB.id}`)}
          value={lean}
          onChange={(l) => onChange({ kind: "tradeoff", lean: l })}
        />
      );
    }
  }
}

function OptionButton({
  selected,
  role,
  disabled,
  onClick,
  children,
}: {
  selected: boolean;
  role: "radio" | "checkbox";
  disabled?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      role={role}
      aria-checked={selected}
      disabled={disabled}
      onClick={onClick}
      className={cx(
        "flex w-full items-center gap-3 rounded-xl border px-4 py-3 text-start transition-all",
        selected ? "border-brand bg-brand-soft shadow-sm" : "border-line bg-card hover:border-brand/40",
        disabled && "opacity-40",
      )}
    >
      <span
        aria-hidden
        className={cx(
          "grid h-5 w-5 shrink-0 place-items-center border-2",
          role === "radio" ? "rounded-full" : "rounded-md",
          selected ? "border-brand bg-brand text-white" : "border-line",
        )}
      >
        {selected && (
          <svg viewBox="0 0 12 12" className="h-3 w-3">
            <path d="M2.5 6.5 5 9l4.5-6" stroke="currentColor" strokeWidth="2" fill="none" strokeLinecap="round" />
          </svg>
        )}
      </span>
      <span>{children}</span>
    </button>
  );
}

type Five = 1 | 2 | 3 | 4 | 5;

function FivePointScale({ kind, value, onChange }: { kind: "energy" | "belief"; value?: number; onChange: (v: Five) => void }) {
  const t = useTranslations(`Scales.${kind}`);
  const points: Five[] = [1, 2, 3, 4, 5];
  return (
    <fieldset>
      <legend className="mb-3 text-sm text-ink-soft">{t("label")}</legend>
      <div role="radiogroup" className="grid grid-cols-5 gap-2">
        {points.map((p) => (
          <button
            key={p}
            type="button"
            role="radio"
            aria-checked={value === p}
            onClick={() => onChange(p)}
            className={cx(
              "flex flex-col items-center gap-2 rounded-xl border px-1 py-3 text-center text-xs transition-all sm:text-sm",
              value === p ? "border-brand bg-brand-soft font-medium shadow-sm" : "border-line bg-card hover:border-brand/40",
            )}
          >
            <span
              aria-hidden
              className={cx("rounded-full", value === p ? "bg-brand" : "bg-brand/20")}
              style={{ width: 8 + p * 4, height: 8 + p * 4 }}
            />
            {t(String(p))}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

type Lean = -2 | -1 | 0 | 1 | 2;

function TradeoffScale({ a, b, value, onChange }: { a: string; b: string; value?: Lean; onChange: (l: Lean) => void }) {
  const t = useTranslations("Scales.tradeoff");
  const leans: Lean[] = [-2, -1, 0, 1, 2];
  const label = (l: Lean) => (l === 0 ? t("equal") : Math.abs(l) === 2 ? `${t("strong")}: ${l < 0 ? a : b}` : `${t("lean")}: ${l < 0 ? a : b}`);
  return (
    <fieldset>
      <legend className="mb-3 text-sm text-ink-soft">{t("label")}</legend>
      <div className="grid grid-cols-2 gap-3">
        <div className={cx("rounded-xl border p-4 font-medium transition-all", value !== undefined && value < 0 ? "border-brand bg-brand-soft" : "border-line bg-card")}>{a}</div>
        <div className={cx("rounded-xl border p-4 text-end font-medium transition-all", value !== undefined && value > 0 ? "border-brand bg-brand-soft" : "border-line bg-card")}>{b}</div>
      </div>
      <div role="radiogroup" className="mt-4 flex items-center justify-between gap-1 px-2">
        {leans.map((l) => (
          <button
            key={l}
            type="button"
            role="radio"
            aria-checked={value === l}
            aria-label={label(l)}
            title={label(l)}
            onClick={() => onChange(l)}
            className="group grid h-11 w-11 place-items-center"
          >
            <span
              className={cx(
                "block rounded-full border-2 transition-all",
                value === l ? "border-brand bg-brand" : "border-brand/30 bg-card group-hover:border-brand",
                Math.abs(l) === 2 ? "h-8 w-8" : Math.abs(l) === 1 ? "h-6 w-6" : "h-4 w-4",
              )}
            />
          </button>
        ))}
      </div>
      <div className="mt-1 flex justify-between px-2 text-xs text-ink-soft">
        <span>{t("strong")}</span>
        <span>{t("equal")}</span>
        <span>{t("strong")}</span>
      </div>
    </fieldset>
  );
}
