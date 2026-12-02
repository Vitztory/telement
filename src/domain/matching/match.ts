import type {
  AptitudeId,
  DimensionId,
  ElementProfile,
  PassionId,
  PathwayCluster,
  PathwayMatch,
  PathwayResult,
  Reason,
} from "../types";

/**
 * Pathway Translation Engine.
 *
 * The Element lives where aptitude AND passion meet, so a cluster's overall
 * fit is the geometric mean of its aptitude fit and passion fit: a path you're
 * good at but don't care about (or vice versa) can't score high.
 */

export const MATCHING = {
  coreCount: 3,
  adjacentCount: 3,
  reasonsCount: 3,
  /** Adjacent paths get a boost for bringing in strengths the core paths don't use. */
  noveltyBoost: 0.35,
  /** Hybrid clusters get a small boost in the adjacent list (they're the "surprises"). */
  hybridBoost: 0.08,
  /**
   * Soft labels shown to users instead of percentages. Calibrated on sample
   * personas: focused profiles reach ~0.45–0.6, scattered ones ~0.3–0.4.
   */
  fitBands: { strong: 0.45, good: 0.33 },
} as const;

export type FitBand = "strong" | "good" | "explore";

export function fitBand(fit: number): FitBand {
  if (fit >= MATCHING.fitBands.strong) return "strong";
  if (fit >= MATCHING.fitBands.good) return "good";
  return "explore";
}

function weightedFit(
  profile: ElementProfile,
  prefix: "aptitude" | "passion",
  weights: Partial<Record<string, number>>,
): { fit: number; reasons: Reason[] } {
  let total = 0;
  let sum = 0;
  const reasons: Reason[] = [];
  for (const [id, w] of Object.entries(weights)) {
    if (!w) continue;
    const dimension = `${prefix}.${id}` as DimensionId;
    const s = profile.scores[dimension]?.score ?? 0;
    total += w;
    sum += w * s;
    reasons.push({ dimension, contribution: w * s });
  }
  return { fit: total ? sum / total : 0, reasons };
}

export function matchCluster(profile: ElementProfile, cluster: PathwayCluster): PathwayMatch {
  const a = weightedFit(profile, "aptitude", cluster.aptitudes as Record<AptitudeId, number>);
  const p = weightedFit(profile, "passion", cluster.passions as Record<PassionId, number>);
  return {
    clusterId: cluster.id,
    kind: cluster.kind,
    fit: Math.sqrt(a.fit * p.fit),
    aptitudeFit: a.fit,
    passionFit: p.fit,
    reasons: pickReasons(a.reasons, p.reasons),
  };
}

/** Always explain with at least one aptitude AND one passion, then the next strongest. */
function pickReasons(apt: Reason[], pas: Reason[]): Reason[] {
  const byContribution = (x: Reason, y: Reason) => y.contribution - x.contribution;
  const a = [...apt].sort(byContribution);
  const p = [...pas].sort(byContribution);
  const picked = [a[0], p[0]].filter(Boolean);
  const rest = [...a.slice(1), ...p.slice(1)].sort(byContribution);
  return [...picked, ...rest].slice(0, MATCHING.reasonsCount).sort(byContribution);
}

/** Dimensions a cluster leans on most (weight ≥ 2), used to measure novelty. */
function mainDimensions(cluster: PathwayCluster): DimensionId[] {
  const apt = Object.entries(cluster.aptitudes)
    .filter(([, w]) => (w ?? 0) >= 2)
    .map(([id]) => `aptitude.${id}` as DimensionId);
  const pas = Object.entries(cluster.passions)
    .filter(([, w]) => (w ?? 0) >= 2)
    .map(([id]) => `passion.${id}` as DimensionId);
  return [...apt, ...pas];
}

export function matchPathways(profile: ElementProfile, clusters: PathwayCluster[]): PathwayResult {
  const byId = new Map(clusters.map((c) => [c.id, c]));
  const all = clusters.map((c) => matchCluster(profile, c)).sort((a, b) => b.fit - a.fit);

  const core = all.slice(0, MATCHING.coreCount);
  const coveredByCore = new Set(core.flatMap((m) => mainDimensions(byId.get(m.clusterId)!)));

  const adjacent = all
    .slice(MATCHING.coreCount)
    .map((m) => {
      const cluster = byId.get(m.clusterId)!;
      const main = mainDimensions(cluster);
      const novel = main.filter((d) => !coveredByCore.has(d)).length / Math.max(1, main.length);
      const boost = 1 + MATCHING.noveltyBoost * novel + (cluster.kind === "hybrid" ? MATCHING.hybridBoost : 0);
      return { match: m, rank: m.fit * boost };
    })
    .sort((a, b) => b.rank - a.rank)
    .slice(0, MATCHING.adjacentCount)
    .map(({ match }) => ({ ...match, bridge: bridgeFor(match) }));

  return { core, adjacent };
}

/** The strongest aptitude + strongest passion reason — "this path combines your X with your Y". */
function bridgeFor(match: PathwayMatch): [DimensionId, DimensionId] | undefined {
  const apt = match.reasons.find((r) => r.dimension.startsWith("aptitude."));
  const pas = match.reasons.find((r) => r.dimension.startsWith("passion."));
  if (apt && pas) return [apt.dimension, pas.dimension];
  if (match.reasons.length >= 2) return [match.reasons[0].dimension, match.reasons[1].dimension];
  return undefined;
}
