"use client";

import { useTranslations } from "next-intl";
import type { BeatStatus } from "@/domain";
import { Button } from "@/components/ui";

/**
 * The optional 5–10 minute real-world check, just before the "strengths" chapter.
 * Every choice is one tap and moves on. Nothing the person notices is typed, saved or sent:
 * only whether they did it, saved it for later, or skipped it.
 */
export function RealWorldBeat({ onChoose }: { onChoose: (s: BeatStatus) => void }) {
  const t = useTranslations("Journey");
  return (
    <div className="relative overflow-hidden rounded-card border border-line bg-card shadow-lift">
      <div aria-hidden className="h-2 bg-gradient-to-r from-opportunity to-brand rtl:bg-gradient-to-l" />
      <div className="p-6 sm:p-8">
        <p className="text-sm font-semibold text-opportunity-deep">{t("beatEyebrow")}</p>
        <h1 className="mt-2 text-2xl font-extrabold leading-snug sm:text-3xl">{t("beatTitle")}</h1>
        <p className="mt-3 text-lg leading-relaxed">{t("beatBody")}</p>
        <p className="mt-3 text-sm text-ink-soft">{t("beatWhy")}</p>
        <div className="mt-6 flex flex-wrap items-center gap-3">
          <Button variant="primary" size="lg" onClick={() => onChoose("done")}>
            {t("beatDone")}
          </Button>
          <Button variant="secondary" onClick={() => onChoose("later")}>
            {t("beatLater")}
          </Button>
          <button
            type="button"
            onClick={() => onChoose("skipped")}
            className="min-h-11 px-2 text-sm font-medium text-ink-soft underline-offset-4 hover:text-ink hover:underline"
          >
            {t("beatSkip")}
          </button>
        </div>
        <p className="mt-5 text-xs text-ink-faint">{t("beatPrivacy")}</p>
      </div>
    </div>
  );
}
