import type { ElementProfile, MicroExperiment, PathwayCluster, PathwayResult } from "../types";
import { suggestExperiments } from "../experiments/recommend";

/**
 * The one experiment the finish screen offers: the engine's top suggestion for the
 * closest pathway, preferring a 1-week one so "start this week" is honest.
 */
export function starterExperiment(
  profile: ElementProfile,
  pathways: PathwayResult,
  clusters: PathwayCluster[],
  experiments: MicroExperiment[],
): { experimentId: string; clusterId: string; durationDays: 7 | 14 } | null {
  const top = pathways.core[0];
  const cluster = top && clusters.find((c) => c.id === top.clusterId);
  if (!cluster) return null;
  const suggestions = suggestExperiments(cluster, experiments, profile, cluster.experimentIds.length);
  const byId = new Map(experiments.map((e) => [e.id, e]));
  const pick = suggestions.find((s) => byId.get(s.experimentId)?.durationDays === 7) ?? suggestions[0];
  if (!pick) return null;
  return { experimentId: pick.experimentId, clusterId: cluster.id, durationDays: byId.get(pick.experimentId)!.durationDays };
}
