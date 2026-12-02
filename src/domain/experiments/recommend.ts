import { opportunityFit as contextFit } from "../opportunity";
import type {
  ElementProfile,
  ExperimentSuggestion,
  MicroExperiment,
  NextStep,
  PathwayCluster,
  UserContext,
} from "../types";

/**
 * Picks low-commitment experiments and next steps for a pathway, tailored to
 * the person's context (Opportunity) and to what we're still unsure about.
 * Context never *hides* options — it only re-orders them.
 */

export function suggestExperiments(
  cluster: PathwayCluster,
  experiments: MicroExperiment[],
  profile: ElementProfile,
  limit = 2,
): ExperimentSuggestion[] {
  const byId = new Map(experiments.map((e) => [e.id, e]));
  return cluster.experimentIds
    .map((id) => byId.get(id))
    .filter((e): e is MicroExperiment => Boolean(e))
    .map((e) => {
      // Prefer experiments that test dimensions we're still unsure about.
      const uncertainty =
        e.tests.reduce((acc, d) => acc + (1 - (profile.scores[d]?.confidence ?? 0)), 0) /
        Math.max(1, e.tests.length);
      return {
        experimentId: e.id,
        clusterId: cluster.id,
        rank: uncertainty + contextFit(e, profile.context),
      };
    })
    .sort((a, b) => b.rank - a.rank)
    .slice(0, limit);
}

export function orderNextSteps(cluster: PathwayCluster, ctx: UserContext): NextStep[] {
  return [...cluster.nextSteps].sort((a, b) => contextFit(b, ctx) - contextFit(a, ctx));
}
