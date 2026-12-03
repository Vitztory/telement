"use client";

import { useTranslations } from "next-intl";
import type { DemandOutlook, PathwaySort, ResolvedOutlook } from "@/domain";
import { MARKET } from "@/content";
import { Badge, cx } from "@/components/ui";
import { useLabels } from "@/components/shared/labels";

/**
 * Market Pulse & Future Outlook UI. Always shown as context *next to* Element fit,
 * with its own label and color, so the two never read as one score.
 */

function DemandIcon({ demand, className }: { demand: DemandOutlook; className?: string }) {
  const paths: Record<DemandOutlook, string> = {
    highDemand: "M4 14 9 9l3 3 4-6m0 0h-4m4 0v4", // steep up
    growing: "M4 13l5-4 3 2 4-4m0 0h-3.5m3.5 0v3.5",
    steady: "M4 10h12m0 0-3-3m3 3-3 3",
    shifting: "M4 7h10m0 0-2.5-2.5M14 7l-2.5 2.5M16 13H6m0 0 2.5-2.5M6 13l2.5 2.5",
  };
  return (
    <svg viewBox="0 0 20 20" fill="none" aria-hidden className={cx("h-4 w-4 flip-rtl", className)}>
      <path d={paths[demand]} stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** Compact chip for the collapsed pathway card. */
export function MarketChip({ outlook }: { outlook: ResolvedOutlook }) {
  const t = useTranslations("Market");
  return (
    <div>
      <p className="mb-1.5 text-sm font-bold">{t("pulseLabel")}</p>
      <span
        className="inline-flex items-center gap-1.5 rounded-full border border-opportunity/30 bg-opportunity-soft px-2.5 py-1 text-xs font-semibold text-opportunity-deep"
        title={t(`demandExplain.${outlook.demand}`)}
      >
        <DemandIcon demand={outlook.demand} />
        {t(`demand.${outlook.demand}`)}
      </span>
    </div>
  );
}

/** "Future outlook" tab content. */
export function FutureOutlook({
  outlook,
  onOpenPath,
  canOpen = () => false,
}: {
  outlook: ResolvedOutlook;
  onOpenPath?: (clusterId: string) => void;
  /** Only pathways shown on the page can be jumped to. */
  canOpen?: (clusterId: string) => boolean;
}) {
  const t = useTranslations("Market");
  const tm = useTranslations(`market.${outlook.clusterId}`);
  const tr = useTranslations("regions");
  const L = useLabels();

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start gap-3">
        <Badge tone="opportunity" className="px-3 py-1 text-sm">
          <DemandIcon demand={outlook.demand} /> {t(`demand.${outlook.demand}`)}
        </Badge>
        <span className="text-sm text-ink-soft">
          {t("signalLabel")}: <span className="font-semibold text-ink">{t(`signal.${outlook.signal}`)}</span>
        </span>
        <span className="text-sm text-ink-faint">· {t("horizon")}</span>
      </div>
      <p className="leading-relaxed">{tm("summary")}</p>

      <div className="grid gap-3 sm:grid-cols-2">
        <section className="rounded-2xl border border-dashed border-line bg-sunken/60 p-4">
          <h4 className="mb-2 text-sm font-bold text-ink-soft">{t("automatingTitle")}</h4>
          <ul className="space-y-1.5 text-sm text-ink-soft">
            {outlook.automating.map((id) => (
              <li key={id} className="flex gap-2">
                <span aria-hidden className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-ink-faint" />
                {tm(`automating.${id}`)}
              </li>
            ))}
          </ul>
        </section>
        <section className="rounded-2xl border border-opportunity/30 bg-opportunity-soft/50 p-4">
          <h4 className="mb-2 text-sm font-bold text-opportunity-deep">{t("humanTitle")}</h4>
          <ul className="space-y-1.5 text-sm">
            {outlook.humanCritical.map((id) => (
              <li key={id} className="flex gap-2">
                <span aria-hidden className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-opportunity" />
                {tm(`humanCritical.${id}`)}
              </li>
            ))}
          </ul>
        </section>
      </div>

      <div>
        <h4 className="mb-2 text-sm font-bold">{t("emergingTitle")}</h4>
        <ul className="flex flex-wrap gap-2">
          {outlook.emerging.map((e) => (
            <li key={e.id}>
              {e.relatedClusterId && onOpenPath && canOpen(e.relatedClusterId) ? (
                <button
                  type="button"
                  onClick={() => onOpenPath(e.relatedClusterId!)}
                  title={t("relatedPath", { name: L.cluster(e.relatedClusterId) })}
                  className="min-h-9 rounded-full border border-brand/30 bg-brand-soft px-3 text-sm font-semibold text-brand hover:border-brand"
                >
                  {tm(`emerging.${e.id}`)} ↗<span className="sr-only"> ({t("relatedPath", { name: L.cluster(e.relatedClusterId) })})</span>
                </button>
              ) : (
                <span className="inline-flex min-h-9 items-center rounded-full bg-sunken px-3 text-sm font-semibold">{tm(`emerging.${e.id}`)}</span>
              )}
            </li>
          ))}
        </ul>
      </div>

      {outlook.hasRegionalNote && outlook.regionId && (
        <div className="rounded-2xl border border-opportunity/25 bg-card p-4 text-sm">
          <h4 className="mb-1 font-bold">{t("regionalTitle")}</h4>
          <p className="text-ink-soft">{tr(`${outlook.regionId}.market.${outlook.clusterId}`)}</p>
        </div>
      )}

      <div className="rounded-2xl bg-attitude-soft/70 p-4 text-sm">
        <h4 className="mb-1 font-bold text-attitude-deep">{t("realityTitle")}</h4>
        <p>{tm("realityCheck")}</p>
      </div>

      <div className="space-y-1 border-t border-line pt-3 text-xs text-ink-faint">
        <p className="font-medium text-ink-soft">{t("notAReason")}</p>
        <p>{t("basis")}</p>
        <p>
          ⓘ {t("verify")} · {t("reviewed", { date: MARKET.lastReviewed })}
        </p>
      </div>
    </div>
  );
}

/** Per-section sort: Element fit (default) | Growing demand. */
export function SortToggle({ value, onChange, id }: { value: PathwaySort; onChange: (v: PathwaySort) => void; id: string }) {
  const t = useTranslations("Market");
  return (
    <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
      <span id={`${id}-label`} className="text-ink-soft">
        {t("sortLabel")}
      </span>
      <div role="radiogroup" aria-labelledby={`${id}-label`} className="inline-flex rounded-full border border-line bg-card p-1 shadow-soft">
        {(["element", "demand"] as const).map((m) => (
          <button
            key={m}
            type="button"
            role="radio"
            aria-checked={value === m}
            onClick={() => onChange(m)}
            className={cx("min-h-9 rounded-full px-3.5 font-semibold transition-colors", value === m ? "bg-ink text-paper" : "text-ink-soft hover:text-ink")}
          >
            {m === "element" ? t("sortElement") : t("sortDemand")}
          </button>
        ))}
      </div>
      <span className="text-xs text-ink-faint">{t("sortNote")}</span>
    </div>
  );
}
