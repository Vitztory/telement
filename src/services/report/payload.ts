import {
  marketOutlookFor,
  scoresIn,
  suggestExperiments,
  type Analysis,
  type ConfidenceLevel,
  type DemandOutlook,
  type DimensionId,
  type UserContext,
} from "@/domain";
import { CLUSTERS, EXPERIMENTS, MARKET, getRegion } from "@/content";

/**
 * The report payload: everything the emailed/downloaded report shows, as IDs and
 * labels only. No free text (no AI reflection, no notes), so the report can only
 * ever contain our own localized content.
 */
export interface ReportPayload {
  v: 1;
  locale: string;
  regionId: string;
  topPair: { aptitude: DimensionId; passion: DimensionId } | null;
  aptitudes: { dimension: DimensionId; level: ConfidenceLevel }[];
  passions: { dimension: DimensionId; level: ConfidenceLevel }[];
  enablers: DimensionId[];
  growthEdges: DimensionId[];
  worthTesting: DimensionId[];
  limitingBeliefs: string[];
  context: Pick<UserContext, "stage" | "location" | "timePerWeek" | "budget" | "learningFormat">;
  core: { clusterId: string; reasons: DimensionId[]; demand?: DemandOutlook; experimentId?: string }[];
  adjacent: { clusterId: string; bridge?: [DimensionId, DimensionId]; demand?: DemandOutlook }[];
}

export function buildReportPayload(analysis: Analysis, locale: string, regionId: string): ReportPayload {
  const { profile, patterns, pathways } = analysis;
  const region = getRegion(regionId);
  const demand = (id: string) => marketOutlookFor(id, MARKET, region)?.demand;
  const byId = new Map(CLUSTERS.map((c) => [c.id, c]));
  const lvl = (s: { dimension: DimensionId; level: ConfidenceLevel }) => ({ dimension: s.dimension, level: s.level });
  const a1 = patterns.topAptitudes[0];
  const p1 = patterns.topPassions[0];
  const { stage, location, timePerWeek, budget, learningFormat } = profile.context;
  const context = Object.fromEntries(
    Object.entries({ stage, location, timePerWeek, budget, learningFormat }).filter(([, v]) => v !== undefined),
  ) as ReportPayload["context"];

  return {
    v: 1,
    locale,
    regionId,
    topPair: a1 && p1 ? { aptitude: a1.dimension, passion: p1.dimension } : null,
    aptitudes: scoresIn(profile, "aptitude").slice(0, 3).map(lvl),
    passions: scoresIn(profile, "passion").slice(0, 3).map(lvl),
    enablers: patterns.enablers.map((s) => s.dimension),
    growthEdges: patterns.growthEdges.map((s) => s.dimension),
    worthTesting: patterns.worthTesting.map((s) => s.dimension),
    limitingBeliefs: [...profile.limitingBeliefs],
    context,
    core: pathways.core.map((m) => {
      const exp = suggestExperiments(byId.get(m.clusterId)!, EXPERIMENTS, profile, 1)[0];
      const d = demand(m.clusterId);
      return {
        clusterId: m.clusterId,
        reasons: m.reasons.map((r) => r.dimension),
        ...(d ? { demand: d } : {}),
        ...(exp ? { experimentId: exp.experimentId } : {}),
      };
    }),
    adjacent: pathways.adjacent.map((m) => {
      const d = demand(m.clusterId);
      return { clusterId: m.clusterId, ...(m.bridge ? { bridge: m.bridge } : {}), ...(d ? { demand: d } : {}) };
    }),
  };
}
