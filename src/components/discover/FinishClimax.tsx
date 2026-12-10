"use client";

import { useEffect, useMemo, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { questionedDimensions, starterExperiment, type Analysis, type UserState } from "@/domain";
import { CLUSTERS, EXPERIMENTS } from "@/content";
import { Link, useRouter } from "@/i18n/navigation";
import { ArrowIcon, BackIcon, Button, SparkIcon, buttonClass } from "@/components/ui";
import { useLabels } from "@/components/shared/labels";
import { markRevealSeen } from "@/components/profile/ProfileReveal";
import { userActions } from "@/state/userStore";
import { logPilotEvent } from "@/state/pilotStore";
import { FogMap } from "./FogMap";

/**
 * The end of Discover: the fog lifts, the meeting point appears, and there is exactly one
 * primary action, starting a real-world experiment. Seeing this counts as the profile reveal.
 */
export function FinishClimax({
  analysis,
  state,
  onBack,
  onRestart,
}: {
  analysis: Analysis;
  state: UserState;
  onBack: () => void;
  onRestart: () => void;
}) {
  const t = useTranslations("Journey");
  const td = useTranslations("Discover");
  const tc = useTranslations("Common");
  const L = useLabels();
  const router = useRouter();
  const { profile, patterns, pathways } = analysis;
  // The headline pair skips anything the person marked "not me" (the map does the same).
  const questioned = questionedDimensions(state.hypotheses);
  const a = patterns.topAptitudes.find((s) => !questioned.includes(s.dimension));
  const p = patterns.topPassions.find((s) => !questioned.includes(s.dimension));
  // Only suggest an experiment once there is a real meeting point to test.
  const starter = useMemo(() => (a && p ? starterExperiment(profile, pathways, CLUSTERS, EXPERIMENTS) : null), [a, p, profile, pathways]);
  const b = (chunks: ReactNode) => <strong className="font-extrabold text-ink">{chunks}</strong>;
  const alreadyAdded = starter && state.experiments.some((e) => e.experimentId === starter.experimentId && e.status !== "dropped");

  useEffect(() => {
    markRevealSeen();
    logPilotEvent({ type: "finish" });
  }, []);

  const start = () => {
    if (!starter) return;
    logPilotEvent({ type: "finishCta", experimentId: starter.experimentId, clusterId: starter.clusterId });
    userActions.addExperiment(starter.experimentId, starter.clusterId);
    router.push("/experiments");
  };

  return (
    <div className="relative overflow-hidden rounded-card border border-line bg-card p-6 text-center shadow-lift sm:p-10">
      <div aria-hidden className="pointer-events-none absolute -top-24 start-1/2 h-64 w-64 -translate-x-1/2 rounded-full bg-lens opacity-25 blur-3xl rtl:translate-x-1/2" />
      <p className="relative flex items-center justify-center gap-2 text-sm font-semibold text-brand">
        <SparkIcon /> {t("finishEyebrow")}
      </p>
      <h1 className="relative mt-2 text-3xl font-extrabold sm:text-4xl">{td("finishTitle")}</h1>

      <FogMap analysis={analysis} records={state.hypotheses} variant="hero" reveal className="relative mx-auto mt-6 max-w-xs" />

      <p className="relative mx-auto mt-4 max-w-md text-lg text-ink-soft">
        {a && p ? t.rich("finishPair", { aptitude: L.dimension(a.dimension), passion: L.dimension(p.dimension), b }) : td("finishBody")}
      </p>

      <div className="relative mt-8 flex flex-col items-center gap-3">
        {starter ? (
          <>
            <Button variant="lens" size="lg" onClick={start} data-primary-cta>
              {t("finishCta", { days: String(starter.durationDays) })} <ArrowIcon />
            </Button>
            <p className="text-sm text-ink-soft">
              {t(alreadyAdded ? "finishCtaAdded" : "finishCtaWhat", { experiment: L.experiment(starter.experimentId), pathway: L.cluster(starter.clusterId) })}
            </p>
          </>
        ) : (
          <Link href="/pathways" className={buttonClass("lens", "lg")} data-primary-cta>
            {t("finishCtaFallback")} <ArrowIcon />
          </Link>
        )}
      </div>

      {state.beat === "later" && <p className="relative mx-auto mt-6 max-w-md rounded-2xl bg-opportunity-soft px-4 py-3 text-sm text-ink">{t("beatReminder")}</p>}

      <nav aria-label={t("finishMore")} className="relative mt-8 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-sm">
        <Link href="/profile" className="min-h-11 content-center font-semibold text-brand underline-offset-4 hover:underline">
          {td("finishCta")}
        </Link>
        {starter && (
          <Link href="/pathways" className="min-h-11 content-center font-semibold text-brand underline-offset-4 hover:underline">
            {t("finishPathways")}
          </Link>
        )}
      </nav>
      <div className="relative mt-4 flex flex-wrap items-center justify-center gap-3 text-sm">
        <Button variant="ghost" size="sm" onClick={onBack}>
          <BackIcon /> {tc("back")}
        </Button>
        <button type="button" className="min-h-11 text-ink-soft underline underline-offset-4 hover:text-ink" onClick={onRestart}>
          {td("restart")}
        </button>
      </div>
    </div>
  );
}
