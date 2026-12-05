"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import type { ContextField, DimensionScore } from "@/domain";
import { questionedDimensions, scoresIn } from "@/domain";
import { QUESTIONS } from "@/content";
import { Link } from "@/i18n/navigation";
import {
  ArrowIcon,
  Badge,
  Card,
  ConfidenceBar,
  ConfidenceSample,
  Disclosure,
  Eyebrow,
  ProgressRing,
  SparkIcon,
  buttonClass,
  cx,
} from "@/components/ui";
import { toneOf, useLabels } from "@/components/shared/labels";
import { useAnalysis } from "@/state/userStore";
import { DataPanel } from "./DataPanel";
import { EmailReport } from "./EmailReport";
import { ProfileReveal, hasSeenReveal } from "./ProfileReveal";
import { RegionSwitch } from "@/components/region/RegionSwitch";
import { RegionalOverviewSection } from "@/components/region/RegionalSections";
import { ElementCompass, type CompassData } from "@/components/visual/ElementCompass";
import { useRegion } from "@/state/useRegion";
import { useAIInsights } from "@/state/useAIInsights";
import { AIBadge, AIConsentToggle } from "@/components/ai/AIConsentToggle";

const CONTEXT_FIELDS: { field: ContextField; questionId: string }[] = [
  { field: "stage", questionId: "contextStage" },
  { field: "location", questionId: "contextLocation" },
  { field: "timePerWeek", questionId: "contextTime" },
  { field: "budget", questionId: "contextBudget" },
  { field: "learningFormat", questionId: "contextFormat" },
];

const dot = (color: string) => <span aria-hidden className={cx("h-3 w-3 shrink-0 rounded-full", color)} />;

export function ProfileView() {
  const { state, analysis } = useAnalysis();
  const t = useTranslations("Profile");
  const tc = useTranslations("Common");
  const tq = useTranslations("questions");
  const tdq = useTranslations("dimensions.quadrants");
  const tcoach = useTranslations("coaching");
  const tl = useTranslations("dimensions.levels");
  const tRegion = useTranslations("Region");
  const tai = useTranslations("AI");
  const tData = useTranslations("Data");
  const tReport = useTranslations("Report");
  const tp = useTranslations("pathways");
  const L = useLabels();
  const { layer } = useRegion();
  const ai = useAIInsights({ fetchIfMissing: true });
  const [revealOpen, setRevealOpen] = useState(() => (typeof window !== "undefined" ? !hasSeenReveal() : false));

  if (!state || !analysis) return <p className="py-20 text-center text-ink-soft">{tc("loading")}</p>;

  const { profile, patterns, pathways } = analysis;
  const answered = Object.keys(state.answers).length;

  if (profile.answeredCount === 0) {
    return (
      <div className="mx-auto max-w-2xl space-y-6">
        <Card className="space-y-4 py-14 text-center">
          <div className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-lens text-on-lens shadow-lift">
            <SparkIcon className="h-7 w-7" />
          </div>
          <h1 className="text-3xl font-extrabold">{t("emptyTitle")}</h1>
          <p className="text-ink-soft">{t("emptyBody")}</p>
          <Link href="/discover" className={buttonClass("lens", "lg")}>
            {t("emptyCta")} <ArrowIcon />
          </Link>
        </Card>
        <Disclosure title={t("sectionData")} subtitle={t("sectionDataSub")}>
          <DataPanel state={state} analysis={analysis} />
        </Disclosure>
      </div>
    );
  }

  const tested = Object.values(profile.scores).some((s) => s.testedInRealWorld);
  // Hunches marked "not me" in Discover: shown as worth testing in real life (never scored).
  const questioned = questionedDimensions(state.hypotheses);
  const b = (chunks: React.ReactNode) => <strong className="font-bold text-ink">{chunks}</strong>;
  const [a1, a2] = patterns.topAptitudes;
  const [p1, p2] = patterns.topPassions;
  const aptitudes = scoresIn(profile, "aptitude");
  const passions = scoresIn(profile, "passion");
  const compass: CompassData = {
    aptitudes: aptitudes.slice(0, 3),
    passions: passions.slice(0, 3),
    attitudes: scoresIn(profile, "attitude"),
    opportunityFilled: CONTEXT_FIELDS.filter((c) => profile.context[c.field]).length,
    opportunityTotal: CONTEXT_FIELDS.length,
    lensStrength: pathways.core[0]?.fit ?? 0,
  };
  const topA = a1 ?? aptitudes[0];
  const topP = p1 ?? passions[0];
  const narrative = ai.status === "ready" ? ai.insights?.narrative : null;

  return (
    <div className="space-y-10">
      {revealOpen && a1 && p1 && (
        <ProfileReveal
          aptitude={a1}
          passion={p1}
          pathwayName={pathways.core[0] ? tp(`${pathways.core[0].clusterId}.name`) : undefined}
          onClose={() => setRevealOpen(false)}
        />
      )}

      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="max-w-2xl">
          <Eyebrow>{t("compassTitle")}</Eyebrow>
          <h1 className="mt-1 text-4xl font-extrabold sm:text-5xl">{t("title")}</h1>
          <p className="mt-3 text-lg text-ink-soft">{t("subtitle", { tested: tested ? "yes" : "no" })}</p>
        </div>
        {answered < QUESTIONS.length && (
          <Link href="/discover" className="flex items-center gap-3 rounded-full border border-line bg-card py-1.5 pe-4 ps-1.5 text-sm shadow-soft hover:border-brand/40">
            <ProgressRing value={answered / QUESTIONS.length} size={40}>
              {Math.round((answered / QUESTIONS.length) * 100)}
            </ProgressRing>
            <span className="max-w-[14rem] text-ink-soft">
              {t("partial", { count: answered, total: QUESTIONS.length })} <span className="font-semibold text-brand">{t("partialCta")}</span>
            </span>
          </Link>
        )}
      </header>

      {/* Bento: compass · insight · worth testing · at a glance */}
      <section className="grid gap-4 lg:grid-cols-12">
        <Card className="relative flex flex-col justify-center gap-8 overflow-hidden lg:col-span-5 lg:row-span-2">
          <div aria-hidden className="ambient-glow" />
          <ElementCompass
            className="relative lg:max-w-md"
            data={compass}
            labels={{ aptitude: tdq("aptitude.name"), passion: tdq("passion.name"), attitude: tdq("attitude.name"), opportunity: tdq("opportunity.name") }}
            description={t("compassDescription", { aptitude: L.dimension(topA.dimension), passion: L.dimension(topP.dimension) })}
          />
          <div className="relative flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-ink-soft">
            <span>{t("compassLegend")}</span>
            {(["hint", "emerging", "clearer"] as const).map((l) => (
              <span key={l} className="inline-flex items-center gap-1.5">
                <ConfidenceSample level={l} tone="neutral" /> {tl(l)}
              </span>
            ))}
          </div>
        </Card>

        <div className="rounded-card bg-lens p-[2px] shadow-lift lg:col-span-7">
          <div className="flex h-full flex-col gap-5 rounded-[calc(var(--radius-card)-2px)] bg-card p-6 sm:p-8" aria-busy={ai.status === "loading"}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Eyebrow>{t("lensTitle")}</Eyebrow>
              {narrative && <AIBadge />}
            </div>
            <p className="text-3xl font-extrabold leading-tight sm:text-4xl">
              <span className="text-lens">
                {L.dimension(topA.dimension)} × {L.dimension(topP.dimension)}
              </span>
            </p>
            <div className="space-y-3">
              {narrative ? (
                narrative.paragraphs.map((p, i) => (
                  <p key={i} className={cx("animate-fade-up leading-relaxed", i === 0 ? "text-lg" : "text-ink-soft")} style={{ animationDelay: `${i * 120}ms` }}>
                    {p}
                  </p>
                ))
              ) : a1 && p1 ? (
                <>
                  <p className="text-lg leading-relaxed">{t.rich("patternCore", { passion: L.dimension(p1.dimension), aptitude: L.dimension(a1.dimension), b })}</p>
                  {a2 && p2 && <p className="leading-relaxed text-ink-soft">{t.rich("patternSecond", { passion: L.dimension(p2.dimension), aptitude: L.dimension(a2.dimension), b })}</p>}
                </>
              ) : (
                <p className="text-ink-soft">{t("patternNone")}</p>
              )}
              {ai.status === "loading" && (
                <p role="status" className="flex animate-pulse items-center gap-1.5 text-sm font-medium text-brand">
                  <SparkIcon /> {tai("loading")}
                </p>
              )}
              {ai.status === "fallback" && (
                <p role="status" className="text-sm text-ink-soft">
                  {tai("fallback")}{" "}
                  <button type="button" onClick={ai.retry} className="min-h-9 font-semibold text-brand underline underline-offset-4">
                    {tai("retry")}
                  </button>
                </p>
              )}
            </div>
            <AIConsentToggle className="mt-auto" />
          </div>
        </div>

        {(patterns.worthTesting.length > 0 || questioned.length > 0) && (
          <section className="rounded-card border border-dashed border-brand/40 bg-brand-soft/50 p-5 sm:p-6 lg:col-span-4">
            <h2 className="text-lg font-bold">{t("worthTestingTitle")}</h2>
            <p className="mt-1 text-sm text-ink-soft">{t("worthTestingBody")}</p>
            <div className="mt-4 flex flex-wrap gap-2">
              {patterns.worthTesting
                .filter((s) => !questioned.includes(s.dimension))
                .map((s) => (
                  <Badge key={s.dimension} tone={toneOf(s.dimension)} className="px-3 py-1.5 text-sm">
                    {L.dimension(s.dimension)}
                  </Badge>
                ))}
            </div>
            {questioned.length > 0 && (
              <div className="mt-4">
                <p className="text-sm font-semibold text-ink-soft">{t("notMeTitle")}</p>
                <p className="mt-0.5 text-xs text-ink-soft">{t("notMeBody")}</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {questioned.map((d) => (
                    <Badge key={d} tone="neutral" className="border border-dashed border-line px-3 py-1.5 text-sm">
                      {L.dimension(d)}
                    </Badge>
                  ))}
                </div>
              </div>
            )}
            <Link href="/pathways" className={cx(buttonClass("primary", "sm"), "mt-4")}>
              {t("toPathways")} <ArrowIcon />
            </Link>
          </section>
        )}

        <section className={cx("rounded-card border border-line bg-card p-5 sm:p-6", patterns.worthTesting.length > 0 || questioned.length > 0 ? "lg:col-span-3" : "lg:col-span-7")}>
          <h2 className="text-lg font-bold">{t("statsTitle")}</h2>
          <ul className="mt-4 space-y-3">
            <li className="flex items-center gap-3">
              <ProgressRing value={answered / QUESTIONS.length} size={40}>
                {answered}
              </ProgressRing>
              <span className="text-sm text-ink-soft">{t("statAnswered", { total: QUESTIONS.length })}</span>
            </li>
            <li className="flex items-center gap-3">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-opportunity-soft text-sm font-bold text-opportunity-deep">
                {state.checkIns.length}
              </span>
              <span className="text-sm text-ink-soft">{t("statExperiments")}</span>
            </li>
            <li className="flex items-center gap-3">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-brand-soft text-sm font-bold text-brand">
                {Object.values(profile.scores).filter((x) => x.testedInRealWorld).length}
              </span>
              <span className="text-sm text-ink-soft">{t("statTested")}</span>
            </li>
          </ul>
        </section>
      </section>

      {/* Progressive disclosure */}
      <section className="space-y-3">
        <Disclosure title={t("sectionDimensions")} subtitle={t("sectionDimensionsSub")} icon={dot("bg-lens")}>
          <div className="grid gap-8 md:grid-cols-2">
            {([
              ["aptitude", aptitudes, patterns.topAptitudes],
              ["passion", passions, patterns.topPassions],
            ] as const).map(([q, list, top]) => (
              <div key={q}>
                <h3 className="mb-1 flex items-center gap-2 font-bold">
                  {dot(q === "aptitude" ? "bg-aptitude" : "bg-passion")} {tdq(`${q}.name`)}
                </h3>
                <p className="mb-4 text-sm text-ink-soft">{tdq(`${q}.question`)}</p>
                <ul className="space-y-4">
                  {list.map((s) => (
                    <ScoreRow key={s.dimension} score={s} highlight={top.includes(s)} />
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </Disclosure>

        <Disclosure title={t("sectionMindset")} subtitle={t("sectionMindsetSub")} icon={dot("bg-attitude")}>
          <div className="space-y-6">
            {patterns.enablers.length === 0 && patterns.growthEdges.length === 0 && profile.limitingBeliefs.length === 0 && (
              <p className="text-sm text-ink-soft">{t("noAttitudeYet")}</p>
            )}
            {patterns.enablers.length > 0 && (
              <div>
                <h3 className="mb-2 text-sm font-bold">{t("enablersTitle")}</h3>
                <div className="flex flex-wrap gap-2">
                  {patterns.enablers.map((s) => (
                    <Badge key={s.dimension} tone="attitude" className="px-3 py-1 text-sm">
                      {L.dimension(s.dimension)}
                    </Badge>
                  ))}
                </div>
              </div>
            )}
            {patterns.growthEdges.length > 0 && (
              <div>
                <h3 className="text-sm font-bold">{t("growthTitle")}</h3>
                <p className="mb-3 text-sm text-ink-soft">{t("growthBody")}</p>
                <ul className="space-y-2">
                  {patterns.growthEdges.map((s) => (
                    <li key={s.dimension} className="rounded-2xl bg-sunken p-4 text-sm">
                      <span className="font-bold">{L.dimension(s.dimension)}: </span>
                      <span className="text-ink-soft">{tcoach(`attitudes.${s.dimension.split(".")[1]}`)}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {profile.limitingBeliefs.length > 0 && (
              <div>
                <h3 className="mb-3 text-sm font-bold">{t("mindsetTitle")}</h3>
                <div className="grid gap-3 md:grid-cols-2">
                  {profile.limitingBeliefs.map((id) => {
                    const note = ai.insights?.narrative?.beliefNotes.find((n) => n.beliefId === id);
                    return (
                      <div key={id} className="space-y-2 rounded-2xl border border-attitude/30 bg-attitude-soft/60 p-5">
                        <h4 className="font-bold">{tcoach(`beliefs.${id}.title`)}</h4>
                        <p className="text-sm text-ink-soft">{tcoach(`beliefs.${id}.reframe`)}</p>
                        <p className="text-sm font-semibold">→ {tcoach(`beliefs.${id}.tryThis`)}</p>
                        {note && (
                          <p className="border-t border-attitude/25 pt-2 text-sm">
                            <span className="font-semibold text-brand">{tai("personalNote")}: </span>
                            {note.text}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </Disclosure>

        <Disclosure title={t("sectionSituation")} subtitle={t("sectionSituationSub")} icon={dot("bg-opportunity")}>
          <div className="space-y-6">
            {Object.keys(profile.context).length === 0 ? (
              <p className="text-sm text-ink-soft">{t("contextEmpty")}</p>
            ) : (
              <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {CONTEXT_FIELDS.filter((c) => profile.context[c.field]).map((c) => (
                  <div key={c.field} className="rounded-2xl bg-sunken p-3">
                    <dt className="text-xs text-ink-soft">{t(`context.${c.field}`)}</dt>
                    <dd className="font-semibold">{tq(`${c.questionId}.options.${profile.context[c.field]}`)}</dd>
                  </div>
                ))}
              </dl>
            )}
            <RegionSwitch />
            {layer.frameworks.length === 0 ? (
              <p className="text-sm text-ink-soft">{tRegion("globalHint")}</p>
            ) : (
              <RegionalOverviewSection layer={layer} ctx={profile.context} />
            )}
          </div>
        </Disclosure>

        <Disclosure title={tReport("cardTitle")} subtitle={tReport("cardSub")} icon={dot("bg-brand")}>
          {/* Keyed to the saved profile: "Clear all data" remounts it and wipes any typed address. */}
          <EmailReport key={state.createdAt} analysis={analysis} />
        </Disclosure>

        <Disclosure title={tData("title")} subtitle={t("sectionDataSub")} icon={dot("bg-ink-faint")}>
          <DataPanel state={state} analysis={analysis} />
        </Disclosure>
      </section>

      <div className="flex flex-col items-center gap-3">
        <Link href="/pathways" className={buttonClass("lens", "lg")}>
          {t("toPathways")} <ArrowIcon />
        </Link>
        {a1 && p1 && (
          <button type="button" onClick={() => setRevealOpen(true)} className="min-h-11 text-sm font-medium text-ink-soft underline underline-offset-4 hover:text-ink">
            {t("replayReveal")}
          </button>
        )}
      </div>
    </div>
  );
}

function ScoreRow({ score, highlight }: { score: DimensionScore; highlight: boolean }) {
  const L = useLabels();
  const t = useTranslations("Profile");
  const name = L.dimension(score.dimension);
  return (
    <li>
      <div className="mb-1.5 flex items-center justify-between gap-2 text-sm">
        <span className={cx(highlight ? "font-bold" : "text-ink-soft")}>
          {name}
          {score.testedInRealWorld && (
            <span className="ms-1.5 inline-flex rounded-full bg-opportunity-soft px-1.5 text-[11px] font-semibold text-opportunity-deep">{t("testedBadge")}</span>
          )}
        </span>
        {highlight && <span className="shrink-0 text-xs font-medium text-ink-soft">{L.level(score.level)}</span>}
      </div>
      <ConfidenceBar
        value={score.score}
        level={score.level}
        tone={highlight ? toneOf(score.dimension) : "neutral"}
        label={t("scoreLabel", { name, score: Math.round(score.score * 100) })}
      />
    </li>
  );
}
