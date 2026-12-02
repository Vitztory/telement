"use client";

import { useTranslations } from "next-intl";
import type { MicroExperiment } from "@/domain";

/** Duration · time · cost · format line for an experiment. */
export function ExperimentMeta({ experiment }: { experiment: MicroExperiment }) {
  const t = useTranslations("Common");
  const items = [
    t("days", { count: experiment.durationDays }),
    t("hoursPerWeek", { count: experiment.hoursPerWeek }),
    experiment.cost === "free" ? t("free") : t("lowCost"),
    t(experiment.format),
  ];
  return <p className="text-xs text-ink-soft">{items.join(" · ")}</p>;
}
