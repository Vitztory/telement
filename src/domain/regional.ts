import type {
  FundingAvenue,
  RegionalLayer,
  RegionalStep,
  RegionalTrack,
  TransitionFramework,
  UserContext,
} from "./types";
import { opportunityFit, stageFit } from "./opportunity";

/**
 * Regional layer logic.
 *
 * Ground rules (enforced by tests):
 *  - Regions never influence Element scores or pathway matches.
 *  - Regions never hide anything: functions return every relevant item,
 *    only ordered by fit with the person's situation.
 */

export const GLOBAL_REGION_ID = "global";

/**
 * Which regional layer to show, in priority order:
 *  1. the person's manual Global / Israel choice,
 *  2. their answer to "Where are you planning to study or work?",
 *  3. the interface language (Hebrew → Israel, otherwise global).
 */
export function resolveRegionId(input: {
  manual?: string;
  location?: UserContext["location"];
  locale: string;
  available: string[];
}): string {
  const { manual, location, locale, available } = input;
  const ok = (id: string | undefined) => (id && available.includes(id) ? id : undefined);
  return (
    ok(manual) ??
    (location === "israel" ? ok("il") : location === "elsewhere" ? GLOBAL_REGION_ID : undefined) ??
    (locale === "he" ? ok("il") : undefined) ??
    GLOBAL_REGION_ID
  );
}

const forCluster = (clusterId: string) => (item: { clusterIds: string[] | "all" }) =>
  item.clusterIds === "all" || item.clusterIds.includes(clusterId);

/** Stable sort: highest fit first, original (curated) order breaks ties. */
function rank<T>(items: T[], score: (t: T) => number): T[] {
  return items
    .map((item, i) => ({ item, i, s: score(item) }))
    .sort((a, b) => b.s - a.s || a.i - b.i)
    .map((x) => x.item);
}

export interface RegionalPathwayContext {
  tracks: RegionalTrack[];
  funding: FundingAvenue[];
  steps: RegionalStep[];
}

/** Local study/training routes, funding avenues and first steps for one pathway. */
export function regionalContextFor(
  clusterId: string,
  layer: RegionalLayer,
  ctx: UserContext,
): RegionalPathwayContext {
  return {
    tracks: rank(layer.tracks.filter(forCluster(clusterId)), (t) => opportunityFit(t, ctx)),
    // Pathway-specific funding first, then general avenues.
    funding: rank(layer.funding.filter(forCluster(clusterId)), (f) => stageFit(f.stages, ctx.stage) + (f.clusterIds === "all" ? 0 : 0.5)),
    steps: rank(layer.steps.filter(forCluster(clusterId)), (s) => opportunityFit(s, ctx)),
  };
}

export interface RegionalOverview {
  /** Frameworks for the person's stage first; the rest follow (nothing hidden). */
  frameworks: TransitionFramework[];
  /** Funding avenues that apply to any pathway. */
  generalFunding: FundingAvenue[];
}

/** Stage-level context shown on the profile ("Your situation"). */
export function regionalOverview(layer: RegionalLayer, ctx: UserContext): RegionalOverview {
  return {
    frameworks: rank(layer.frameworks, (f) => stageFit(f.stages, ctx.stage)),
    generalFunding: rank(layer.funding.filter((f) => f.clusterIds === "all"), (f) => stageFit(f.stages, ctx.stage)),
  };
}

/** True when an item is specifically designed for the person's current stage. */
export function matchesStage(item: { stages?: string[] }, ctx: UserContext): boolean {
  return Boolean(ctx.stage && item.stages?.includes(ctx.stage));
}
