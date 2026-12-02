"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { fitBand, orderNextSteps, suggestExperiments, type ElementProfile, type PathwayMatch, type UserState } from "@/domain";
import { CLUSTERS, EXPERIMENTS } from "@/content";
import { Link } from "@/i18n/navigation";
import { ArrowIcon, Badge, Button, Card, SectionTitle, buttonClass, cx } from "@/components/ui";
import { toneOf, useLabels } from "@/components/shared/labels";
import { useAnalysis, userActions } from "@/state/userStore";
import { ExperimentMeta } from "@/components/experiments/ExperimentMeta";
import { RegionSwitch } from "@/components/region/RegionSwitch";
import { RegionalPathwaySection } from "@/components/region/RegionalSections";
import { useRegion } from "@/state/useRegion";
import { useAIInsights } from "@/state/useAIInsights";
import { AIBadge } from "@/components/ai/AIConsentToggle";
import type { AIInsights } from "@/services/ai";

const clusterById = new Map(CLUSTERS.map((c) => [c.id, c]));

export function PathwaysView() {
  const { state, analysis } = useAnalysis();
  const t = useTranslations("Pathways");
  const tc = useTranslations("Common");
  const tRegion = useTranslations("Region");
  const { layer } = useRegion();
  const ai = useAIInsights();

  if (!state || !analysis) return <p className="text-center text-ink-soft">{tc("loading")}</p>;

  if (analysis.profile.answeredCount === 0) {
    return (
      <Card className="space-y-4 py-12 text-center">
        <p className="text-ink-soft">{t("empty")}</p>
        <Link href="/discover" className={buttonClass("primary")}>
          {tc("start")} <ArrowIcon />
        </Link>
      </Card>
    );
  }

  const hasExperiments = state.experiments.length > 0;

  return (
    <div className="space-y-12">
      <header>
        <h1 className="text-3xl font-bold">{t("title")}</h1>
        <p className="mt-2 max-w-2xl text-ink-soft">{t("subtitle")}</p>
        <RegionSwitch className="mt-4" />
        {layer.tracks.length === 0 && <p className="mt-2 text-sm text-ink-soft">{tRegion("globalHint")}</p>}
        {hasExperiments && (
          <Link href="/experiments" className="mt-3 inline-flex items-center gap-1 text-sm font-medium text-brand">
            {t("toExperiments")} <ArrowIcon />
          </Link>
        )}
      </header>

      <section>
        <SectionTitle title={t("coreTitle")} body={t("coreBody")} />
        <div className="space-y-4">
          {analysis.pathways.core.map((m, i) => (
            <PathwayCard key={m.clusterId} match={m} profile={analysis.profile} state={state} defaultOpen={i === 0} ai={ai.insights} />
          ))}
        </div>
      </section>

      <section>
        <SectionTitle title={t("adjacentTitle")} body={t("adjacentBody")} />
        <div className="space-y-4">
          {analysis.pathways.adjacent.map((m) => (
            <PathwayCard key={m.clusterId} match={m} profile={analysis.profile} state={state} adjacent ai={ai.insights} />
          ))}
        </div>
      </section>
    </div>
  );
}

function PathwayCard({
  match,
  profile,
  state,
  adjacent,
  defaultOpen = false,
  ai,
}: {
  match: PathwayMatch;
  profile: ElementProfile;
  state: UserState;
  adjacent?: boolean;
  defaultOpen?: boolean;
  ai: AIInsights | null;
}) {
  const t = useTranslations("Pathways");
  const tp = useTranslations(`pathways.${match.clusterId}`);
  const te = useTranslations("experiments");
  const L = useLabels();
  const { layer } = useRegion();
  const [open, setOpen] = useState(defaultOpen);
  const cluster = clusterById.get(match.clusterId)!;
  const fit = fitBand(match.fit);
  const steps = orderNextSteps(cluster, profile.context);
  const experiments = suggestExperiments(cluster, EXPERIMENTS, profile, 2);
  const aiBridge = ai?.bridges.find((b) => b.clusterId === match.clusterId)?.text;
  const aiExperiment = (id: string) => ai?.experimentPrompts.find((e) => e.experimentId === id);
  const isAdded = (id: string) => state.experiments.some((e) => e.experimentId === id);

  return (
    <Card className={cx("space-y-4", adjacent && "border-dashed")}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="mb-1 flex flex-wrap gap-2">
            <Badge tone={fit === "strong" ? "brand" : "neutral"}>{t(`fit.${fit}`)}</Badge>
            {match.kind === "hybrid" && <Badge tone="opportunity">{t("hybrid")}</Badge>}
          </div>
          <h3 className="text-xl font-semibold">{tp("name")}</h3>
          <p className="text-ink-soft">{tp("tagline")}</p>
        </div>
      </div>

      {/* Traceable "why" (+ optional AI bridge, always next to the engine's reasons) */}
      <div>
        {aiBridge && (
          <div className="mb-3 space-y-1 rounded-xl bg-brand-soft/40 p-3">
            <p className="text-sm leading-relaxed">{aiBridge}</p>
            <AIBadge />
          </div>
        )}
        {adjacent && match.bridge && !aiBridge && (
          <p className="mb-2 text-sm font-medium">
            {t("bridge", { a: L.dimension(match.bridge[0]), b: L.dimension(match.bridge[1]) })}
          </p>
        )}
        <p className="mb-2 text-sm text-ink-soft">{t("why")}</p>
        <div className="flex flex-wrap gap-2">
          {match.reasons.map((r) => (
            <Badge key={r.dimension} tone={toneOf(r.dimension)}>
              {L.dimension(r.dimension)}
            </Badge>
          ))}
        </div>
      </div>

      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="text-sm font-medium text-brand underline-offset-4 hover:underline"
      >
        {open ? t("showLess") : t("showMore")}
      </button>

      {open && (
        <div className="space-y-6 border-t border-line pt-4">
          <p>{tp("description")}</p>
          <dl className="grid gap-4 text-sm sm:grid-cols-2">
            <div>
              <dt className="font-medium">{t("studyExamples")}</dt>
              <dd className="text-ink-soft">{tp("studyExamples")}</dd>
            </div>
            <div>
              <dt className="font-medium">{t("roleExamples")}</dt>
              <dd className="text-ink-soft">{tp("roleExamples")}</dd>
            </div>
          </dl>

          <div>
            <h4 className="mb-2 font-medium">{t("nextStepsTitle")}</h4>
            <ul className="space-y-2">
              {steps.map((s) => (
                <li key={s.id} className="flex items-start gap-3 text-sm">
                  <Badge tone="neutral" className="mt-0.5 shrink-0">{t(`stepType.${s.type}`)}</Badge>
                  <span>{tp(`nextSteps.${s.id}`)}</span>
                </li>
              ))}
            </ul>
          </div>

          <RegionalPathwaySection clusterId={cluster.id} layer={layer} ctx={profile.context} />

          <div>
            <h4 className="mb-2 font-medium">{t("experimentsTitle")}</h4>
            <div className="grid gap-3 sm:grid-cols-2">
              {experiments.map((s) => {
                const exp = EXPERIMENTS.find((e) => e.id === s.experimentId)!;
                const added = isAdded(exp.id);
                return (
                  <div key={exp.id} className="flex flex-col gap-2 rounded-xl bg-paper p-4">
                    <h5 className="font-medium">{te(`${exp.id}.title`)}</h5>
                    <p className="text-sm text-ink-soft">{aiExperiment(exp.id)?.intro ?? te(`${exp.id}.summary`)}</p>
                    <ExperimentMeta experiment={exp} />
                    <Button
                      size="sm"
                      variant={added ? "secondary" : "primary"}
                      disabled={added}
                      className="mt-auto self-start"
                      onClick={() => userActions.addExperiment(exp.id, cluster.id)}
                    >
                      {added ? `✓ ${t("added")}` : t("tryIt")}
                    </Button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </Card>
  );
}
