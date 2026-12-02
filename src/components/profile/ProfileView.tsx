"use client";

import { useTranslations } from "next-intl";
import type { ContextField, DimensionScore, Quadrant } from "@/domain";
import { scoresIn } from "@/domain";
import { QUESTIONS } from "@/content";
import { Link } from "@/i18n/navigation";
import { ArrowIcon, Badge, Card, Meter, SectionTitle, buttonClass, cx } from "@/components/ui";
import { LevelBadge, toneOf, useLabels } from "@/components/shared/labels";
import { useAnalysis } from "@/state/userStore";
import { DataPanel } from "./DataPanel";
import { RegionSwitch } from "@/components/region/RegionSwitch";
import { RegionalOverviewSection } from "@/components/region/RegionalSections";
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

export function ProfileView() {
  const { state, analysis } = useAnalysis();
  const t = useTranslations("Profile");
  const tc = useTranslations("Common");
  const tq = useTranslations("questions");
  const tdq = useTranslations("dimensions.quadrants");
  const tcoach = useTranslations("coaching");
  const L = useLabels();
  const tRegion = useTranslations("Region");
  const { layer } = useRegion();
  const tai = useTranslations("AI");
  const ai = useAIInsights({ fetchIfMissing: true });

  if (!state || !analysis) return <p className="text-center text-ink-soft">{tc("loading")}</p>;

  const { profile, patterns } = analysis;
  const answered = Object.keys(state.answers).length;

  if (profile.answeredCount === 0) {
    return (
      <div className="space-y-8">
        <Card className="space-y-4 py-12 text-center">
          <h1 className="text-2xl font-bold">{t("emptyTitle")}</h1>
          <p className="text-ink-soft">{t("emptyBody")}</p>
          <Link href="/discover" className={buttonClass("primary", "lg")}>
            {t("emptyCta")} <ArrowIcon />
          </Link>
        </Card>
        <DataPanel state={state} analysis={analysis} />
      </div>
    );
  }

  const tested = Object.values(profile.scores).some((s) => s.testedInRealWorld);
  const b = (chunks: React.ReactNode) => <strong className="font-semibold text-ink">{chunks}</strong>;
  const [a1, a2] = patterns.topAptitudes;
  const [p1, p2] = patterns.topPassions;

  return (
    <div className="space-y-10">
      <header>
        <h1 className="text-3xl font-bold">{t("title")}</h1>
        <p className="mt-2 max-w-2xl text-ink-soft">{t("subtitle", { tested: tested ? "yes" : "no" })}</p>
        {answered < QUESTIONS.length && (
          <p className="mt-3 text-sm text-ink-soft">
            {t("partial", { count: answered, total: QUESTIONS.length })}{" "}
            <Link href="/discover" className="font-medium text-brand underline underline-offset-4">
              {t("partialCta")}
            </Link>
          </p>
        )}
      </header>

      <AIConsentToggle />

      {/* Patterns: AI narrative when available, otherwise deterministic hypotheses */}
      <Card className="space-y-3 border-brand/20 bg-brand-soft/40" aria-busy={ai.status === "loading"}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold">{t("patternsTitle")}</h2>
          {ai.status === "ready" && <AIBadge />}
        </div>
        {ai.status === "ready" && ai.insights?.narrative ? (
          ai.insights.narrative.paragraphs.map((p, i) => (
            <p key={i} className={i === 0 ? "text-lg leading-relaxed" : "leading-relaxed text-ink-soft"}>
              {p}
            </p>
          ))
        ) : a1 && p1 ? (
          <>
            <p className="text-lg leading-relaxed">{t.rich("patternCore", { passion: L.dimension(p1.dimension), aptitude: L.dimension(a1.dimension), b })}</p>
            {a2 && p2 && <p className="text-ink-soft">{t.rich("patternSecond", { passion: L.dimension(p2.dimension), aptitude: L.dimension(a2.dimension), b })}</p>}
          </>
        ) : (
          <p className="text-ink-soft">{t("patternNone")}</p>
        )}
        {ai.status === "loading" && (
          <p role="status" className="animate-pulse text-sm text-brand">
            ✦ {tai("loading")}
          </p>
        )}
        {ai.status === "fallback" && (
          <p role="status" className="text-sm text-ink-soft">
            {tai("fallback")}{" "}
            <button type="button" onClick={ai.retry} className="font-medium text-brand underline underline-offset-4">
              {tai("retry")}
            </button>
          </p>
        )}
      </Card>

      {/* The four quadrants */}
      <section className="grid gap-4 md:grid-cols-2">
        {(["aptitude", "passion"] as const).map((q) => (
          <QuadrantCard key={q} quadrant={q} title={tdq(`${q}.name`)} question={tdq(`${q}.question`)}>
            <ul className="space-y-3">
              {scoresIn(profile, q).map((s) => (
                <ScoreRow key={s.dimension} score={s} highlight={patterns[q === "aptitude" ? "topAptitudes" : "topPassions"].includes(s)} />
              ))}
            </ul>
          </QuadrantCard>
        ))}

        <QuadrantCard quadrant="attitude" title={tdq("attitude.name")} question={tdq("attitude.question")}>
          {patterns.enablers.length === 0 && patterns.growthEdges.length === 0 ? (
            <p className="text-sm text-ink-soft">{t("noAttitudeYet")}</p>
          ) : (
            <div className="space-y-4">
              {patterns.enablers.length > 0 && (
                <div>
                  <h4 className="mb-2 text-sm font-medium">{t("enablersTitle")}</h4>
                  <div className="flex flex-wrap gap-2">
                    {patterns.enablers.map((s) => (
                      <Badge key={s.dimension} tone="attitude">{L.dimension(s.dimension)}</Badge>
                    ))}
                  </div>
                </div>
              )}
              {patterns.growthEdges.length > 0 && (
                <div>
                  <h4 className="text-sm font-medium">{t("growthTitle")}</h4>
                  <p className="mb-2 text-xs text-ink-soft">{t("growthBody")}</p>
                  <ul className="space-y-2">
                    {patterns.growthEdges.map((s) => (
                      <li key={s.dimension} className="text-sm">
                        <span className="font-medium">{L.dimension(s.dimension)}: </span>
                        <span className="text-ink-soft">{tcoach(`attitudes.${s.dimension.split(".")[1]}`)}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </QuadrantCard>

        <QuadrantCard quadrant="opportunity" title={tdq("opportunity.name")} question={tdq("opportunity.question")}>
          {Object.keys(profile.context).length === 0 ? (
            <p className="text-sm text-ink-soft">{t("contextEmpty")}</p>
          ) : (
            <dl className="grid grid-cols-2 gap-3 text-sm">
              {CONTEXT_FIELDS.filter((c) => profile.context[c.field]).map((c) => (
                <div key={c.field}>
                  <dt className="text-ink-soft">{t(`context.${c.field}`)}</dt>
                  <dd className="font-medium">{tq(`${c.questionId}.options.${profile.context[c.field]}`)}</dd>
                </div>
              ))}
            </dl>
          )}
        </QuadrantCard>
      </section>

      {/* Optional regional context (Global / Israel) */}
      <section className="space-y-4 rounded-2xl border border-opportunity/30 p-5 sm:p-6">
        <RegionSwitch />
        {layer.frameworks.length === 0 ? (
          <p className="text-sm text-ink-soft">{tRegion("globalHint")}</p>
        ) : (
          <RegionalOverviewSection layer={layer} ctx={profile.context} />
        )}
      </section>

      {/* Worth testing */}
      {patterns.worthTesting.length > 0 && (
        <section>
          <SectionTitle title={t("worthTestingTitle")} body={t("worthTestingBody")} />
          <div className="flex flex-wrap gap-2">
            {patterns.worthTesting.map((s) => (
              <Badge key={s.dimension} tone={toneOf(s.dimension)} className="px-3 py-1 text-sm">
                {L.dimension(s.dimension)}
              </Badge>
            ))}
          </div>
        </section>
      )}

      {/* Limiting beliefs → gentle reframes */}
      {profile.limitingBeliefs.length > 0 && (
        <section>
          <SectionTitle title={t("mindsetTitle")} />
          <div className="grid gap-3 md:grid-cols-2">
            {profile.limitingBeliefs.map((id) => (
              <Card key={id} className="space-y-2 bg-attitude-soft/50">
                <h3 className="font-semibold">{tcoach(`beliefs.${id}.title`)}</h3>
                <p className="text-sm text-ink-soft">{tcoach(`beliefs.${id}.reframe`)}</p>
                <p className="text-sm font-medium">→ {tcoach(`beliefs.${id}.tryThis`)}</p>
                {ai.insights?.narrative?.beliefNotes.find((n) => n.beliefId === id) && (
                  <p className="border-t border-attitude/20 pt-2 text-sm">
                    <span className="font-medium text-brand">✦ {tai("personalNote")}: </span>
                    {ai.insights.narrative.beliefNotes.find((n) => n.beliefId === id)!.text}
                  </p>
                )}
              </Card>
            ))}
          </div>
        </section>
      )}

      <div className="flex justify-center">
        <Link href="/pathways" className={buttonClass("primary", "lg")}>
          {t("toPathways")} <ArrowIcon />
        </Link>
      </div>

      <DataPanel state={state} analysis={analysis} />
    </div>
  );
}

const quadrantBorder: Record<Quadrant, string> = {
  aptitude: "border-t-aptitude",
  passion: "border-t-passion",
  attitude: "border-t-attitude",
  opportunity: "border-t-opportunity",
};

function QuadrantCard({ quadrant, title, question, children }: { quadrant: Quadrant; title: string; question: string; children: React.ReactNode }) {
  return (
    <Card className={cx("border-t-4", quadrantBorder[quadrant])}>
      <h3 className="text-lg font-semibold">{title}</h3>
      <p className="mb-4 text-sm text-ink-soft">{question}</p>
      {children}
    </Card>
  );
}

function ScoreRow({ score, highlight }: { score: DimensionScore; highlight: boolean }) {
  const L = useLabels();
  const t = useTranslations("Profile");
  const name = L.dimension(score.dimension);
  return (
    <li>
      <div className="mb-1 flex items-center justify-between gap-2 text-sm">
        <span className={cx(highlight ? "font-semibold" : "text-ink-soft")}>
          {name}
          {score.testedInRealWorld && <span className="ms-1 text-opportunity" title={t("testedBadge")}>●</span>}
        </span>
        {highlight && <LevelBadge score={score} />}
      </div>
      <Meter value={score.score} tone={highlight ? toneOf(score.dimension) : "neutral"} label={t("scoreLabel", { name, score: Math.round(score.score * 100) })} />
    </li>
  );
}
