"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import type { DimensionScore } from "@/domain";
import { Button, ConfidenceSample, SparkIcon, cx } from "@/components/ui";
import { useLabels } from "@/components/shared/labels";

import { REVEAL_SEEN_KEY } from "@/state/uiStore";

export { REVEAL_SEEN_KEY };

export function hasSeenReveal(): boolean {
  try {
    return window.localStorage.getItem(REVEAL_SEEN_KEY) === "1";
  } catch {
    return true; // storage blocked: don't keep interrupting
  }
}

export function markRevealSeen() {
  try {
    window.localStorage.setItem(REVEAL_SEEN_KEY, "1");
  } catch {
    /* ignore */
  }
}

/**
 * A short, skippable "Wrapped-style" reveal shown on the first profile visit:
 * natural strength → what lights you up → where they meet.
 * Animations are disabled automatically under prefers-reduced-motion (globals.css).
 */
export function ProfileReveal({
  aptitude,
  passion,
  pathwayName,
  onClose,
}: {
  aptitude: DimensionScore;
  passion: DimensionScore;
  pathwayName?: string;
  onClose: () => void;
}) {
  const t = useTranslations("Reveal");
  const L = useLabels();
  const [i, setI] = useState(0);
  const nextRef = useRef<HTMLButtonElement>(null);
  const total = 3;

  const close = useCallback(() => {
    markRevealSeen();
    onClose();
  }, [onClose]);
  const next = useCallback(() => (i < total - 1 ? setI(i + 1) : close()), [i, close]);

  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);

  useEffect(() => {
    nextRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
      if (e.key === "Tab") {
        // Keep focus inside the dialog.
        const nodes = Array.from(document.querySelectorAll<HTMLElement>("[data-reveal] button"));
        const first = nodes[0];
        const last = nodes[nodes.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last?.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first?.focus();
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [i, close]);

  const cards = [
    { bg: "bg-gradient-to-br from-aptitude to-brand", eyebrow: t("card1Eyebrow"), title: L.dimension(aptitude.dimension), score: aptitude },
    { bg: "bg-gradient-to-br from-passion to-brand", eyebrow: t("card2Eyebrow"), title: L.dimension(passion.dimension), score: passion },
    { bg: "bg-lens", eyebrow: t("card3Eyebrow"), title: `${L.dimension(aptitude.dimension)} × ${L.dimension(passion.dimension)}`, score: undefined },
  ];
  const card = cards[i];

  return (
    <div data-reveal role="dialog" aria-modal="true" aria-label={t("label")} className="fixed inset-0 z-50 grid place-items-center bg-paper/85 p-4 backdrop-blur-md">
      <div className="relative w-full max-w-md">
        <div aria-hidden className="ambient-glow scale-125" />
        <div className="mb-3 flex items-center gap-3">
          <div className="flex flex-1 gap-1.5" aria-hidden>
            {cards.map((_, k) => (
              <span key={k} className="h-1.5 flex-1 overflow-hidden rounded-full bg-track">
                <span className={cx("block h-full rounded-full bg-ink transition-all duration-500", k <= i ? "w-full" : "w-0")} />
              </span>
            ))}
          </div>
          <span className="sr-only" aria-live="polite">
            {t("step", { current: i + 1, total })}
          </span>
          <Button variant="ghost" size="sm" onClick={close}>
            {t("skip")}
          </Button>
        </div>

        <button
          type="button"
          key={i}
          onClick={next}
          tabIndex={-1}
          aria-hidden
          className={cx("relative block aspect-[4/5] w-full animate-pop overflow-hidden rounded-[2rem] p-8 text-start text-on-lens shadow-lift", card.bg)}
        >
          <span aria-hidden className="absolute -end-16 -top-16 h-56 w-56 rounded-full bg-white/15 blur-2xl" />
          <span aria-hidden className="absolute -bottom-20 -start-10 h-64 w-64 rounded-full bg-black/10 blur-3xl" />
          <span className="relative flex h-full flex-col">
            <span className="flex items-center gap-2 text-sm font-semibold uppercase tracking-[0.14em] text-on-lens/85">
              <SparkIcon /> {card.eyebrow}
            </span>
            <span className="mt-auto block animate-fade-up text-4xl font-extrabold leading-tight [animation-delay:150ms] sm:text-5xl">{card.title}</span>
            {card.score && (
              <span className="mt-4 inline-flex items-center gap-2 text-base font-semibold text-on-lens/90">
                <span className="rounded-full bg-card px-2 py-1">
                  <ConfidenceSample level={card.score.level} />
                </span>
                {L.level(card.score.level)}
              </span>
            )}
            {!card.score && pathwayName && <span className="mt-4 block text-lg font-semibold text-on-lens/90">{t("card3Path", { pathway: pathwayName })}</span>}
            <span className="mt-6 block text-sm text-on-lens/75">{t("note")}</span>
          </span>
        </button>

        {/* Screen-reader version of the card */}
        <div className="sr-only" aria-live="polite">
          {card.eyebrow}: {card.title}. {card.score ? L.level(card.score.level) : pathwayName ? t("card3Path", { pathway: pathwayName }) : ""}
        </div>

        <div className="mt-4 flex justify-end">
          <Button ref={nextRef} variant={i === total - 1 ? "lens" : "primary"} size="lg" onClick={next}>
            {i === total - 1 ? t("done") : t("next")}
          </Button>
        </div>
      </div>
    </div>
  );
}
