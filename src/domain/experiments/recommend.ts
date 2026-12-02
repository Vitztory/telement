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

function contextFit(
  item: { cost: "free" | "low"; format: "online" | "inPerson" | "either"; hoursPerWeek?: number },
  ctx: UserContext,
): number {
  let s = 0;
  if (ctx.budget === "free") s += item.cost === "free" ? 1 : -1;
  if (ctx.learningFormat && ctx.learningFormat !== "mixed" && item.format !== "either") {
    s += item.format === ctx.learningFormat ? 0.5 : -0.5;
  }
  if (item.hoursPerWeek !== undefined && ctx.timePerWeek) {
    const limit = { low: 3, medium: 6, high: 99 }[ctx.timePerWeek];
    s += item.hoursPerWeek <= limit ? 0.5 : -1;
  }
  return s;
}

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
