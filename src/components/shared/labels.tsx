"use client";

import { useTranslations } from "next-intl";
import type { ConfidenceLevel, DimensionId, DimensionScore } from "@/domain";
import { quadrantOf } from "@/domain";
import { Badge, type Tone } from "@/components/ui";

/** Shared helpers to turn domain IDs into localized labels. */
export function useLabels() {
  const td = useTranslations("dimensions");
  const tp = useTranslations("pathways");
  const te = useTranslations("experiments");
  return {
    dimension: (id: DimensionId) => td(`${id}.name`),
    dimensionShort: (id: DimensionId) => td(`${id}.short`),
    level: (level: ConfidenceLevel | string) => td(`levels.${level}`),
    levelExplain: (level: ConfidenceLevel) => td(`levelExplain.${level}`),
    cluster: (id: string) => tp(`${id}.name`),
    experiment: (id: string) => te(`${id}.title`),
  };
}

export function toneOf(id: DimensionId): Tone {
  return quadrantOf(id);
}

export function LevelBadge({ score }: { score: DimensionScore }) {
  const L = useLabels();
  const tone: Tone = score.level === "clearer" ? "brand" : "neutral";
  return (
    <Badge tone={tone} className="whitespace-nowrap">
      <span title={L.levelExplain(score.level)}>{L.level(score.level)}</span>
    </Badge>
  );
}
