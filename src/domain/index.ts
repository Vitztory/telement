/**
 * Public entry point of the domain engine.
 *
 *   answers ─► evidence ─► Element profile ─► patterns
 *                                  │
 *                                  └─► pathway matches ─► experiments ─► check-ins ─┐
 *                                  ▲                                                │
 *                                  └────────────── refined profile ◄────────────────┘
 */
import type {
  Chapter,
  Dimension,
  ElementProfile,
  MicroExperiment,
  PathwayCluster,
  PathwayResult,
  Question,
  UserState,
} from "./types";
import { buildProfile } from "./scoring/profile";
import { detectPatterns, type ProfilePatterns } from "./scoring/patterns";
import { matchPathways } from "./matching/match";
import { evidenceFromCheckIns } from "./feedback/checkins";

export * from "./types";
export * from "./state";
export { buildProfile, scoreDimension, SCORING } from "./scoring/profile";
export { evidenceForAnswer, collectEvidence, collectContext, collectLimitingBeliefs } from "./scoring/evidence";
export { detectPatterns, scoresIn, quadrantOf, PATTERN_RULES, type ProfilePatterns } from "./scoring/patterns";
export { matchPathways, matchCluster, fitBand, MATCHING, type FitBand } from "./matching/match";
export { suggestExperiments, orderNextSteps } from "./experiments/recommend";
export { opportunityFit, stageFit } from "./opportunity";
export {
  buildAIBrief,
  briefKey,
  evidenceRefsFor,
  hashString,
  stableStringify,
  AI_BRIEF_VERSION,
  type AIBrief,
  type AIBriefPattern,
  type AIBriefPathway,
  type EvidenceRef,
} from "./ai/brief";
export { marketOutlookFor, sortMatches, DEMAND_RANK, type ResolvedOutlook, type PathwaySort } from "./market";
export {
  resolveRegionId,
  regionalContextFor,
  regionalOverview,
  matchesStage,
  GLOBAL_REGION_ID,
  type RegionalPathwayContext,
  type RegionalOverview,
} from "./regional";
export { evidenceFromCheckIn, evidenceFromCheckIns, diffProfiles, type ProfileChange } from "./feedback/checkins";
export * from "./journey";

/** Everything the engine needs from the content layer. */
export interface ContentBundle {
  dimensions: Dimension[];
  chapters: Chapter[];
  questions: Question[];
  clusters: PathwayCluster[];
  experiments: MicroExperiment[];
}

export interface Analysis {
  profile: ElementProfile;
  patterns: ProfilePatterns;
  pathways: PathwayResult;
}

/**
 * Computes the full picture from saved state. The profile is always *derived*
 * from answers + check-ins (never stored), so it can't drift out of sync and
 * the methodology can be re-tuned at any time.
 */
export function analyze(
  state: Pick<UserState, "answers" | "checkIns">,
  content: ContentBundle,
): Analysis {
  const profile = buildProfile({
    dimensions: content.dimensions,
    questions: content.questions,
    answers: state.answers,
    extraEvidence: evidenceFromCheckIns(state.checkIns, content.experiments),
  });
  return {
    profile,
    patterns: detectPatterns(profile),
    pathways: matchPathways(profile, content.clusters),
  };
}
