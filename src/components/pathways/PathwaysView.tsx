"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import {
  fitBand,
  marketOutlookFor,
  orderNextSteps,
  sortMatches,
  suggestExperiments,
  type ElementProfile,
  type PathwayMatch,
  type PathwaySort,
  type UserState,
} from "@/domain";
import { CLUSTERS, EXPERIMENTS, MARKET } from "@/content";
import { FutureOutlook, MarketChip, SortToggle } from "@/components/market/MarketPulse";
import { Link } from "@/i18n/navigation";
import { ArrowIcon, Badge, Button, Card, CheckIcon, Meter, SectionTitle, SparkIcon, Tabs, buttonClass, cx } from "@/components/ui";
import { toneOf, useLabels } from "@/components/shared/labels";
import { useAnalysis, userActions } from "@/state/userStore";
import { ExperimentMeta } from "@/components/experiments/ExperimentMeta";
import { RegionSwitch } from "@/components/region/RegionSwitch";
import { RegionalPathwaySection, regionalCount } from "@/components/region/RegionalSections";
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
  const [coreSort, setCoreSort] = useState<PathwaySort>("element");
  const [adjSort, setAdjSort] = useState<PathwaySort>("element");

  if (!state || !analysis) return <p className="py-20 text-center text-ink-soft">{tc("loading")}</p>;

  if (analysis.profile.answeredCount === 0) {
    return (
      <Card className="mx-auto max-w-2xl space-y-4 py-14 text-center">
        <p className="text-lg text-ink-soft">{t("empty")}</p>
        <Link href="/discover" className={buttonClass("lens", "lg")}>
          {tc("start")} <ArrowIcon />
        </Link>
      </Card>
    );
  }

  // Market context only re-orders within a section; Element fit and section membership never change.
  const demandOf = (id: string) => marketOutlookFor(id, MARKET, layer)?.demand;
  const core = sortMatches(analysis.pathways.core, coreSort, demandOf);
  const adjacent = sortMatches(analysis.pathways.adjacent, adjSort, demandOf);
  const visibleIds = new Set([...core, ...adjacent].map((m) => m.clusterId));
  const openPath = (clusterId: string) => {
    const el = document.getElementById(`path-card-${clusterId}`);
    el?.scrollIntoView({ behavior: "smooth", block: "start" });
    el?.focus({ preventScroll: true });
  };

  return (
    <div className="space-y-14">
      <header className="space-y-4">
        <h1 className="text-4xl font-extrabold sm:text-5xl">{t("title")}</h1>
        <p className="max-w-2xl text-lg text-ink-soft">{t("subtitle")}</p>
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
          <RegionSwitch />
          {state.experiments.length > 0 && (
            <Link href="/experiments" className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-brand">
              {t("toExperiments")} <ArrowIcon />
            </Link>
          )}
        </div>
        {layer.tracks.length === 0 && <p className="text-sm text-ink-faint">{tRegion("globalHint")}</p>}
      </header>

      <section>
        <SectionTitle title={t("coreTitle")} body={t("coreBody")} />
        <SortToggle id="sort-core" value={coreSort} onChange={setCoreSort} />
        <div className="space-y-4">
          {core.map((m) => (
            <PathwayCard
              key={m.clusterId}
              match={m}
              profile={analysis.profile}
              state={state}
              defaultOpen={m.clusterId === analysis.pathways.core[0]?.clusterId}
              ai={ai.insights}
              visibleIds={visibleIds}
              onOpenPath={openPath}
            />
          ))}
        </div>
      </section>

      <section>
        <SectionTitle title={t("adjacentTitle")} body={t("adjacentBody")} />
        <SortToggle id="sort-adjacent" value={adjSort} onChange={setAdjSort} />
        <div className="grid gap-4">
          {adjacent.map((m) => (
            <PathwayCard
              key={m.clusterId}
              match={m}
              profile={analysis.profile}
              state={state}
              adjacent
              ai={ai.insights}
              visibleIds={visibleIds}
              onOpenPath={openPath}
            />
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
  visibleIds,
  onOpenPath,
}: {
  match: PathwayMatch;
  profile: ElementProfile;
  state: UserState;
  adjacent?: boolean;
  defaultOpen?: boolean;
  ai: AIInsights | null;
  visibleIds: Set<string>;
  onOpenPath: (clusterId: string) => void;
}) {
  const t = useTranslations("Pathways");
  const tr = useTranslations("Region");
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
  const local = regionalCount(match.clusterId, layer, profile.context);
  const panelId = `path-${match.clusterId}`;
  const tm = useTranslations("Market");
  const outlook = marketOutlookFor(match.clusterId, MARKET, layer);

  const whyTab = (
    <div className="space-y-5">
      {aiBridge && (
        <div className="space-y-2 rounded-2xl bg-brand-soft/60 p-4">
          <p className="leading-relaxed">{aiBridge}</p>
          <AIBadge />
        </div>
      )}
      <p className="leading-relaxed">{tp("description")}</p>
      <div>
        <p className="mb-2 text-sm font-semibold text-ink-soft">{t("why")}</p>
        <div className="flex flex-wrap gap-2">
          {match.reasons.map((r) => (
            <Badge key={r.dimension} tone={toneOf(r.dimension)} className="px-3 py-1 text-sm">
              {L.dimension(r.dimension)}
            </Badge>
          ))}
        </div>
      </div>
      <dl className="grid gap-3 sm:grid-cols-2">
        <div className="rounded-2xl bg-sunken p-4">
          <dt className="text-sm font-bold">{t("studyExamples")}</dt>
          <dd className="mt-1 text-sm text-ink-soft">{tp("studyExamples")}</dd>
        </div>
        <div className="rounded-2xl bg-sunken p-4">
          <dt className="text-sm font-bold">{t("roleExamples")}</dt>
          <dd className="mt-1 text-sm text-ink-soft">{tp("roleExamples")}</dd>
        </div>
      </dl>
    </div>
  );

  const waysTab = (
    <div>
      <p className="mb-3 text-sm font-semibold text-ink-soft">{t("nextStepsTitle")}</p>
      <ul className="grid gap-3 sm:grid-cols-3">
        {steps.map((s) => (
          <li key={s.id} className="flex flex-col gap-2 rounded-2xl border border-line bg-card p-4 text-sm shadow-soft">
            <Badge tone="brand" className="self-start">
              {t(`stepType.${s.type}`)}
            </Badge>
            <span className="leading-relaxed">{tp(`nextSteps.${s.id}`)}</span>
          </li>
        ))}
      </ul>
    </div>
  );

  const tryTab = (
    <div>
      <p className="mb-3 text-sm font-semibold text-ink-soft">{t("experimentsTitle")}</p>
      <div className="grid gap-3 sm:grid-cols-2">
        {experiments.map((s) => {
          const exp = EXPERIMENTS.find((e) => e.id === s.experimentId)!;
          const added = isAdded(exp.id);
          return (
            <div key={exp.id} className="flex flex-col gap-2 rounded-2xl border border-line bg-card p-5 shadow-soft">
              <h4 className="font-bold">{te(`${exp.id}.title`)}</h4>
              <p className="text-sm text-ink-soft">{aiExperiment(exp.id)?.intro ?? te(`${exp.id}.summary`)}</p>
              <ExperimentMeta experiment={exp} />
              <Button
                size="sm"
                variant={added ? "secondary" : "primary"}
                disabled={added}
                className="mt-auto self-start"
                onClick={() => userActions.addExperiment(exp.id, cluster.id)}
              >
                {added ? (
                  <>
                    <CheckIcon /> {t("added")}
                  </>
                ) : (
                  t("tryIt")
                )}
              </Button>
            </div>
          );
        })}
      </div>
    </div>
  );

  const tabs = [
    { id: "why", label: t("tabWhy"), content: whyTab },
    { id: "ways", label: t("tabWays"), content: waysTab },
    { id: "try", label: t("tabTry"), content: tryTab },
    ...(outlook
      ? [
          {
            id: "outlook",
            label: tm("tab"),
            content: (
              <FutureOutlook outlook={outlook} onOpenPath={onOpenPath} canOpen={(id) => visibleIds.has(id) && id !== match.clusterId} />
            ),
          },
        ]
      : []),
    ...(local > 0 ? [{ id: "local", label: layer.id === "il" ? t("tabIsrael") : tr(`names.${layer.id}`), content: <RegionalPathwaySection clusterId={cluster.id} layer={layer} ctx={profile.context} /> }] : []),
  ];

  const body = (
    <div className="space-y-5 p-5 sm:p-7">
      <div className="flex flex-wrap items-center gap-2">
        {adjacent ? (
          <Badge tone="brand">
            <SparkIcon className="h-3 w-3" /> {t("unexpectedBadge")}
          </Badge>
        ) : (
          <Badge tone="neutral">{t("coreBadge")}</Badge>
        )}
        {match.kind === "hybrid" && <Badge tone="opportunity">{t("hybrid")}</Badge>}
      </div>

      <div className="grid gap-4 sm:grid-cols-[1fr_auto] sm:items-end">
        <div>
          <h3 className="text-2xl font-extrabold">{tp("name")}</h3>
          <p className="mt-1 text-ink-soft">{tp("tagline")}</p>
        </div>
        <div className="flex w-full flex-wrap items-end gap-x-6 gap-y-3 sm:w-auto">
          <div className="w-full sm:w-44">
            <p className="mb-1.5 text-sm font-bold">{t(`fit.${fit}`)}</p>
            {/* Scaled for display: real fits rarely exceed ~0.7 (see MATCHING.fitBands). */}
            <Meter value={match.fit / 0.7} tone="brand" label={t(`fit.${fit}`)} />
          </div>
          {/* Separately labelled market context: never blended into the fit. */}
          {outlook && <MarketChip outlook={outlook} />}
        </div>
      </div>

      {/* Bridge: the two strengths this path connects */}
      {adjacent && match.bridge ? (
        <div className="flex flex-wrap items-center gap-2 text-sm font-semibold">
          <Badge tone={toneOf(match.bridge[0])} className="px-3 py-1 text-sm">
            {L.dimension(match.bridge[0])}
          </Badge>
          <span aria-hidden className="text-ink-faint">
            +
          </span>
          <Badge tone={toneOf(match.bridge[1])} className="px-3 py-1 text-sm">
            {L.dimension(match.bridge[1])}
          </Badge>
          <span className="sr-only">{t("bridge", { a: L.dimension(match.bridge[0]), b: L.dimension(match.bridge[1]) })}</span>
        </div>
      ) : (
        !open && (
          <div className="flex flex-wrap gap-2">
            {match.reasons.map((r) => (
              <Badge key={r.dimension} tone={toneOf(r.dimension)}>
                {L.dimension(r.dimension)}
              </Badge>
            ))}
          </div>
        )
      )}

      {!open && aiBridge && <p className="border-s-4 border-brand/50 ps-3 text-sm italic text-ink-soft">{aiBridge}</p>}

      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((o) => !o)}
        className={cx(buttonClass(open ? "ghost" : "secondary", "sm"))}
      >
        {open ? t("close") : t("explore")} {!open && <ArrowIcon />}
      </button>

      {open && (
        <div id={panelId} className="animate-fade-up border-t border-line pt-5">
          <Tabs tabs={tabs} label={t("tabsLabel")} />
        </div>
      )}
    </div>
  );

  return adjacent ? (
    <article id={`path-card-${match.clusterId}`} tabIndex={-1} className="scroll-mt-24 rounded-card bg-lens p-[2px] shadow-soft transition-shadow hover:shadow-lift">
      <div className="rounded-[calc(var(--radius-card)-2px)] bg-card">{body}</div>
    </article>
  ) : (
    <article id={`path-card-${match.clusterId}`} tabIndex={-1} className="scroll-mt-24 rounded-card border border-line bg-card shadow-soft transition-shadow hover:shadow-lift">
      {body}
    </article>
  );
}

