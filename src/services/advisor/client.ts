import { CLUSTERS, EXPERIMENTS } from "@/content";
import { questionedDimensions, starterExperiment, suggestExperiments, type Analysis, type UserState } from "@/domain";
import type { AdvisorContext, AdvisorMessage, AdvisorResponse } from "./schema";

/**
 * Builds the anonymized summary the advisor receives: IDs from the engine's results only.
 * Never anything typed elsewhere in the app, and never pilot contact details.
 */
export function buildAdvisorContext(analysis: Analysis, state: Pick<UserState, "hypotheses" | "experiments">): AdvisorContext {
  const { profile, patterns, pathways } = analysis;
  const questioned = questionedDimensions(state.hypotheses);
  const keep = (list: { dimension: string }[]) => list.filter((s) => !questioned.includes(s.dimension as never)).slice(0, 3).map((s) => s.dimension);

  const starter = starterExperiment(profile, pathways, CLUSTERS, EXPERIMENTS);
  const suggested: string[] = starter ? [starter.experimentId] : [];
  for (const match of pathways.core.slice(0, 2)) {
    const cluster = CLUSTERS.find((c) => c.id === match.clusterId);
    if (cluster) for (const s of suggestExperiments(cluster, EXPERIMENTS, profile, 2)) suggested.push(s.experimentId);
  }

  return {
    topAptitudes: keep(patterns.topAptitudes),
    topPassions: keep(patterns.topPassions),
    corePathways: pathways.core.slice(0, 3).map((p) => p.clusterId),
    adjacentPathways: pathways.adjacent.slice(0, 3).map((p) => p.clusterId),
    hunches: (state.hypotheses ?? []).slice(-10).map((h) => ({ id: h.id, reaction: h.reaction })),
    selectedExperiments: [...new Set(state.experiments.filter((e) => e.status !== "dropped").map((e) => e.experimentId))].slice(0, 6),
    suggestedExperiments: [...new Set(suggested)].slice(0, 4),
  };
}

/** The pathway an experiment belongs to, preferring the person's own core pathways. */
export function clusterForExperiment(experimentId: string, preferred: string[]): string | null {
  const owners = CLUSTERS.filter((c) => c.experimentIds.includes(experimentId)).map((c) => c.id);
  return preferred.find((id) => owners.includes(id)) ?? owners[0] ?? null;
}

export type AdvisorResult = AdvisorResponse & { httpOk: boolean };

export async function askAdvisor(locale: string, messages: AdvisorMessage[], context: AdvisorContext): Promise<AdvisorResult> {
  try {
    const res = await fetch("/api/pilot/advisor", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ locale: locale === "en" ? "en" : "he", adult: true, messages, context }),
    });
    const data = (await res.json().catch(() => ({}))) as AdvisorResponse;
    return { ...data, status: data.status ?? "invalid", httpOk: res.ok };
  } catch {
    return { status: "invalid", httpOk: false };
  }
}
