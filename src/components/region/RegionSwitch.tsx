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
      <div role="radiogroup" aria-labelledby="region-switch-label" className="inline-flex rounded-full border border-line bg-card p-0.5">
        {REGION_IDS.map((id) => (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={regionId === id}
            onClick={() => setRegion(id)}
            className={cx(
              "rounded-full px-3 py-1 transition-colors",
              regionId === id ? "bg-opportunity text-white" : "text-ink-soft hover:text-ink",
            )}
          >
            {t(`names.${id}`)}
          </button>
        ))}
      </div>
    </div>
  );
}
