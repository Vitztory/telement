"use client";

import { useTranslations } from "next-intl";
import { REGION_IDS } from "@/content";
import { cx } from "@/components/ui";
import { useRegion } from "@/state/useRegion";

/** Segmented Global / Israel switch. Saved with the user's progress. */
export function RegionSwitch({ className }: { className?: string }) {
  const t = useTranslations("Region");
  const { regionId, setRegion, ready } = useRegion();
  if (!ready) return null;
  return (
    <div className={cx("flex flex-wrap items-center gap-2 text-sm", className)}>
      <span className="text-ink-soft" id="region-switch-label">{t("label")}</span>
      <div role="radiogroup" aria-labelledby="region-switch-label" className="inline-flex rounded-full border border-line bg-card p-1 shadow-soft">
        {REGION_IDS.map((id) => (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={regionId === id}
            onClick={() => setRegion(id)}
            className={cx(
              "min-h-9 rounded-full px-4 font-semibold transition-colors",
              regionId === id ? "bg-opportunity-soft text-opportunity-deep" : "text-ink-soft hover:text-ink",
            )}
          >
            {t(`names.${id}`)}
          </button>
        ))}
      </div>
    </div>
  );
}
