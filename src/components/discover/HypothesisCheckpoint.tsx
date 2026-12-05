"use client";

import { useRef, type KeyboardEvent, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import type { Hypothesis, HypothesisReaction } from "@/domain";
import { SparkIcon, cx } from "@/components/ui";
import { useLabels } from "@/components/shared/labels";

const REACTIONS: HypothesisReaction[] = ["spotOn", "close", "notMe"];

/**
 * A "Hypothesis Machine" checkpoint: one bold-but-fair hunch from the answers so far,
 * with quick reactions. Reactions only steer the live map and the next hunch (never scores).
 * Reactions are a radio group: arrow keys follow reading direction, Space/Enter or a tap picks.
 */
export function HypothesisCheckpoint({
  hypothesis,
  reaction,
  index,
  total,
  onReact,
  map,
}: {
  hypothesis: Hypothesis | null;
  reaction?: HypothesisReaction;
  index: number;
  total: number;
  onReact: (r: HypothesisReaction) => void;
  /** The live map, shown inside the card on smaller screens. */
  map?: ReactNode;
}) {
  const t = useTranslations("Journey");
  const L = useLabels();
  const group = useRef<HTMLDivElement>(null);
  const b = (chunks: ReactNode) => <strong className="font-extrabold text-brand">{chunks}</strong>;

  const text = (h: Hypothesis) => {
    const [d1, d2] = h.dimensions;
    if (h.kind === "pair") return t.rich("hunch.pair", { aptitude: L.dimension(d1), passion: L.dimension(d2), b });
    return t.rich(`hunch.${h.kind}`, { [h.kind]: L.dimension(d1), b });
  };

  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const rtl = getComputedStyle(e.currentTarget).direction === "rtl";
    const fwd = e.key === "ArrowDown" || e.key === (rtl ? "ArrowLeft" : "ArrowRight");
    const back = e.key === "ArrowUp" || e.key === (rtl ? "ArrowRight" : "ArrowLeft");
    if (!fwd && !back) return;
    e.preventDefault();
    const i = reaction ? REACTIONS.indexOf(reaction) : fwd ? -1 : 0;
    const next = REACTIONS[(i + (fwd ? 1 : -1) + REACTIONS.length) % REACTIONS.length];
    onReact(next);
    group.current?.querySelector<HTMLButtonElement>(`[data-reaction="${next}"]`)?.focus();
  };

  return (
    <div className="relative overflow-hidden rounded-card border border-line bg-card shadow-lift">
      <div aria-hidden className="pointer-events-none absolute -end-16 -top-16 h-48 w-48 rounded-full bg-lens opacity-20 blur-3xl" />
      <div className="relative p-6 sm:p-8">
        <p className="flex items-center gap-2 text-sm font-semibold text-brand">
          <SparkIcon /> {t("hunchEyebrow", { current: index + 1, total })}
        </p>
        {hypothesis ? (
          <>
            <h1 className="mt-3 text-2xl font-extrabold leading-snug sm:text-3xl">{text(hypothesis)}</h1>
            {map && <div className="mx-auto mt-5 w-48 lg:hidden">{map}</div>}
            <p id="hunch-question" className="mt-6 font-semibold text-ink-soft">
              {t("hunchQuestion")}
            </p>
            <div
              ref={group}
              role="radiogroup"
              aria-labelledby="hunch-question"
              onKeyDown={onKey}
              className="mt-3 grid grid-cols-3 gap-2 sm:gap-3"
            >
              {REACTIONS.map((r) => (
                <button
                  key={r}
                  type="button"
                  role="radio"
                  data-reaction={r}
                  aria-checked={reaction === r}
                  tabIndex={reaction === r || (!reaction && r === "spotOn") ? 0 : -1}
                  onClick={() => onReact(r)}
                  className={cx(
                    "min-h-14 rounded-xl border-2 px-2 text-base font-bold transition-all duration-200 active:scale-[0.97]",
                    reaction === r
                      ? "-translate-y-0.5 border-brand bg-brand-soft text-ink shadow-lift"
                      : "border-line bg-card text-ink-soft hover:-translate-y-0.5 hover:border-brand/40 hover:text-ink",
                  )}
                >
                  {t(`react.${r}`)}
                </button>
              ))}
            </div>
            <p role="status" aria-live="polite" className="mt-4 min-h-6 text-sm font-medium text-ink-soft">
              {reaction ? t(`feedback.${reaction}`) : ""}
            </p>
          </>
        ) : (
          <>
            <h1 className="mt-3 text-2xl font-extrabold leading-snug sm:text-3xl">{t("hunchNoneTitle")}</h1>
            <p className="mt-2 text-ink-soft">{t("hunchNone")}</p>
            {map && <div className="mx-auto mt-5 w-48 lg:hidden">{map}</div>}
          </>
        )}
      </div>
    </div>
  );
}
