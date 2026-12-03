import type { DemandOutlook, MarketLayer, MarketOutlook, MarketSignal, PathwayMatch, RegionalLayer } from "./types";

/**
 * Market Pulse & Future Outlook.
 *
 * Ground rules (enforced by tests):
 *  - Never touches Element fit or which section a pathway is in.
 *  - Sorting only re-orders a list; it never drops anything.
 */

export interface ResolvedOutlook extends MarketOutlook {
  /** Demand after applying a regional override (if any). */
  globalDemand: DemandOutlook;
  /** True when the active region adds a note for this pathway. */
  hasRegionalNote: boolean;
  regionId?: string;
}

export function marketOutlookFor(clusterId: string, market: MarketLayer, region?: RegionalLayer): ResolvedOutlook | undefined {
  const base = market.outlooks.find((o) => o.clusterId === clusterId);
  if (!base) return undefined;
  const note = region?.market?.[clusterId];
  return {
    ...base,
    globalDemand: base.demand,
    demand: note?.demand ?? base.demand,
    hasRegionalNote: Boolean(note),
    regionId: note ? region?.id : undefined,
  };
}

/** Order used by the "Growing demand" sort. Ties keep Element-fit order. */
export const DEMAND_RANK: Record<DemandOutlook, number> = { highDemand: 3, growing: 2, steady: 1, shifting: 1 };

export type PathwaySort = "element" | "demand";

export function sortMatches(
  matches: PathwayMatch[],
  mode: PathwaySort,
  demandOf: (clusterId: string) => DemandOutlook | undefined,
): PathwayMatch[] {
  if (mode === "element") return [...matches];
  return matches
    .map((m, i) => ({ m, i, r: DEMAND_RANK[demandOf(m.clusterId) ?? "steady"] }))
    .sort((a, b) => b.r - a.r || a.i - b.i)
    .map((x) => x.m);
}

export type { DemandOutlook, MarketSignal };
