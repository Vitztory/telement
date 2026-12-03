"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import {
  matchesStage,
  regionalContextFor,
  regionalOverview,
  type FundingAvenue,
  type RegionalLayer,
  type RegionalTrack,
  type TransitionFramework,
  type UserContext,
} from "@/domain";
import { Badge, ChevronIcon } from "@/components/ui";

/** Count of regional items for a pathway (used to decide whether to show the "In Israel" tab). */
export function regionalCount(clusterId: string, layer: RegionalLayer, ctx: UserContext) {
  const { tracks, funding, steps } = regionalContextFor(clusterId, layer, ctx);
  return tracks.length + funding.length + steps.length;
}

/** Regional context for one pathway ("In Israel"), as three small drawers. */
export function RegionalPathwaySection({ clusterId, layer, ctx }: { clusterId: string; layer: RegionalLayer; ctx: UserContext }) {
  const t = useTranslations("Region");
  const tr = useTranslations(`regions.${layer.id}`);
  const { tracks, funding, steps } = regionalContextFor(clusterId, layer, ctx);
  if (!tracks.length && !funding.length && !steps.length) return null;

  return (
    <div className="space-y-3">
      <p className="text-sm text-ink-soft">{t("sectionIntro")}</p>
      {tracks.length > 0 && (
        <SubDrawer title={t("tracksTitle")} count={tracks.length} defaultOpen>
          <ul className="grid gap-3 sm:grid-cols-2">
            {tracks.map((track) => (
              <TrackItem key={track.id} track={track} layerId={layer.id} ctx={ctx} />
            ))}
          </ul>
        </SubDrawer>
      )}
      {funding.length > 0 && (
        <SubDrawer title={t("fundingTitle")} count={funding.length}>
          <ul className="space-y-2">
            {funding.map((f) => (
              <FundingItem key={f.id} item={f} layerId={layer.id} ctx={ctx} />
            ))}
          </ul>
        </SubDrawer>
      )}
      {steps.length > 0 && (
        <SubDrawer title={t("stepsTitle")} count={steps.length}>
          <ul className="space-y-2">
            {steps.map((s) => (
              <li key={s.id} className="flex items-start gap-3 rounded-2xl bg-card p-3 text-sm">
                <Badge tone="opportunity" className="mt-0.5 shrink-0">
                  {t(`cost.${s.cost}`)}
                </Badge>
                <span>{tr(`steps.${s.id}`)}</span>
              </li>
            ))}
          </ul>
        </SubDrawer>
      )}
      <VerifyNote layer={layer} />
    </div>
  );
}

function SubDrawer({ title, count, defaultOpen, children }: { title: string; count: number; defaultOpen?: boolean; children: React.ReactNode }) {
  return (
    <details open={defaultOpen} className="group rounded-2xl border border-opportunity/25 bg-opportunity-soft/40">
      <summary className="flex min-h-12 cursor-pointer items-center gap-2 px-4 text-sm font-bold">
        <span className="flex-1">{title}</span>
        <span className="rounded-full bg-card px-2 py-0.5 text-xs text-ink-soft">{count}</span>
        <ChevronIcon className="text-ink-faint transition-transform group-open:rotate-180" />
      </summary>
      <div className="px-3 pb-3">{children}</div>
    </details>
  );
}

const FRAMEWORKS_PREVIEW = 3;

/** Stage-level frameworks + general funding, shown on the profile. */
export function RegionalOverviewSection({ layer, ctx }: { layer: RegionalLayer; ctx: UserContext }) {
  const t = useTranslations("Region");
  const { frameworks, generalFunding } = regionalOverview(layer, ctx);
  const [showAll, setShowAll] = useState(false);
  if (!frameworks.length && !generalFunding.length) return null;
  // Frameworks arrive stage-matching first; show the top few, the rest on request.
  const visible = showAll ? frameworks : frameworks.slice(0, FRAMEWORKS_PREVIEW);
  const hidden = frameworks.length - FRAMEWORKS_PREVIEW;
  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-xl font-semibold">{t("overviewTitle")}</h2>
        <p className="mt-1 text-ink-soft">{t("overviewIntro")}</p>
      </div>
      <div>
        <h3 className="mb-2 font-semibold">{t("frameworksTitle")}</h3>
        <ul className="grid gap-3 md:grid-cols-2">
          {visible.map((f) => (
            <FrameworkItem key={f.id} item={f} layerId={layer.id} ctx={ctx} />
          ))}
        </ul>
        {hidden > 0 && (
          <button
            type="button"
            aria-expanded={showAll}
            onClick={() => setShowAll((v) => !v)}
            className="mt-3 min-h-11 text-sm font-semibold text-opportunity-deep underline underline-offset-4"
          >
            {showAll ? t("showLess") : t("showMore", { count: hidden })}
          </button>
        )}
      </div>
      {generalFunding.length > 0 && (
        <div>
          <h3 className="mb-2 font-semibold">{t("generalFundingTitle")}</h3>
          <ul className="space-y-2">
            {generalFunding.map((f) => (
              <FundingItem key={f.id} item={f} layerId={layer.id} ctx={ctx} />
            ))}
          </ul>
        </div>
      )}
      <VerifyNote layer={layer} />
    </div>
  );
}

function TrackItem({ track, layerId, ctx }: { track: RegionalTrack; layerId: string; ctx: UserContext }) {
  const t = useTranslations("Region");
  const tr = useTranslations(`regions.${layerId}.tracks.${track.id}`);
  return (
    <li className="flex flex-col gap-2 rounded-2xl border border-line bg-card p-4">
      <div className="flex flex-wrap gap-1">
        <Badge tone="opportunity">{t(`kind.${track.kind}`)}</Badge>
        {matchesStage(track, ctx) && <Badge tone="brand">{t("forYourStage")}</Badge>}
      </div>
      <h4 className="font-semibold">{tr("name")}</h4>
      <p className="text-sm text-ink-soft">{tr("description")}</p>
      <p className="text-xs text-ink-soft">
        <span className="font-medium">{t("examples")}: </span>
        {tr("examples")}
      </p>
      <div className="flex flex-wrap gap-1">
        <Badge>{t(`entry.${track.entry}`)}</Badge>
        <Badge>{t(`cost.${track.cost}`)}</Badge>
        <AudienceBadges audiences={track.audiences} />
      </div>
      <OfficialSite site={track.officialSite} />
    </li>
  );
}

function FundingItem({ item, layerId, ctx }: { item: FundingAvenue; layerId: string; ctx: UserContext }) {
  const t = useTranslations("Region");
  const tr = useTranslations(`regions.${layerId}.funding.${item.id}`);
  return (
    <li className="rounded-2xl border border-line bg-card p-4 text-sm">
      <div className="mb-1 flex flex-wrap items-center gap-1">
        <span className="me-1 font-medium">{tr("name")}</span>
        <Badge tone="attitude">{t(`fundingCategory.${item.category}`)}</Badge>
        {matchesStage(item, ctx) && <Badge tone="brand">{t("forYourStage")}</Badge>}
        <AudienceBadges audiences={item.audiences} />
      </div>
      <p className="text-ink-soft">{tr("description")}</p>
      <OfficialSite site={item.officialSite} />
    </li>
  );
}

function FrameworkItem({ item, layerId, ctx }: { item: TransitionFramework; layerId: string; ctx: UserContext }) {
  const t = useTranslations("Region");
  const tr = useTranslations(`regions.${layerId}.frameworks.${item.id}`);
  return (
    <li className="space-y-1 rounded-2xl border border-line bg-card p-4 text-sm">
      <div className="flex flex-wrap items-center gap-1">
        <span className="me-1 font-medium">{tr("name")}</span>
        {matchesStage(item, ctx) && <Badge tone="brand">{t("forYourStage")}</Badge>}
        <AudienceBadges audiences={item.audiences} />
      </div>
      <p className="text-ink-soft">{tr("description")}</p>
      <OfficialSite site={item.officialSite} />
    </li>
  );
}

function AudienceBadges({ audiences }: { audiences?: string[] }) {
  const t = useTranslations("Region");
  return (
    <>
      {audiences?.map((a) => (
        <Badge key={a} tone="passion">
          {t(`audience.${a}`)}
        </Badge>
      ))}
    </>
  );
}

function OfficialSite({ site }: { site?: string }) {
  const t = useTranslations("Region");
  if (!site) return null;
  return (
    <p className="text-xs">
      <a href={`https://${site}`} target="_blank" rel="noopener noreferrer" className="font-semibold text-opportunity-deep underline underline-offset-2">
        {t("officialSite", { site })}
      </a>
    </p>
  );
}

function VerifyNote({ layer }: { layer: RegionalLayer }) {
  const t = useTranslations("Region");
  return (
    <p className="text-xs text-ink-soft">
      ⓘ {t("verifyNote")}
      {layer.lastReviewed && <> · {t("lastReviewed", { date: layer.lastReviewed })}</>}
    </p>
  );
}
