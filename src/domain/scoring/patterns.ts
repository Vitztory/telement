import type { DimensionId, DimensionScore, ElementProfile, Quadrant } from "../types";

/**
 * Pattern detection: turns raw scores into a small number of readable
 * hypotheses ("this seems to energize you", "worth testing", …).
 */

export interface ProfilePatterns {
  /** Strongest emerging aptitudes (what comes naturally). */
  topAptitudes: DimensionScore[];
  /** Strongest emerging passions (what lights you up). */
  topPassions: DimensionScore[];
  /** Attitudes that are already working for the person. */
  enablers: DimensionScore[];
  /** Attitudes that may be holding them back — framed as growth edges. */
  growthEdges: DimensionScore[];
  /** Promising but uncertain — best candidates for real-world experiments. */
  worthTesting: DimensionScore[];
}

export const PATTERN_RULES = {
  topCount: 3,
  /** Minimum score to be called a "pattern" at all. */
  minPatternScore: 0.45,
  /** Attitude above this = enabler; below growthEdgeBelow = growth edge. */
  enablerAbove: 0.55,
  growthEdgeBelow: 0.35,
  /** "Worth testing" = promising score but still low confidence. */
  worthTestingMinScore: 0.4,
  worthTestingMaxConfidence: 0.5,
} as const;

export function quadrantOf(id: DimensionId): Exclude<Quadrant, "opportunity"> {
  return id.split(".")[0] as Exclude<Quadrant, "opportunity">;
}

export function scoresIn(profile: ElementProfile, quadrant: Quadrant): DimensionScore[] {
  return Object.values(profile.scores)
    .filter((s) => quadrantOf(s.dimension) === quadrant)
    .sort((a, b) => b.score - a.score);
}

export function detectPatterns(profile: ElementProfile): ProfilePatterns {
  const R = PATTERN_RULES;
  const top = (q: Quadrant) =>
    scoresIn(profile, q)
      .filter((s) => s.score >= R.minPatternScore)
      .slice(0, R.topCount);

  const attitudes = scoresIn(profile, "attitude").filter((s) => s.evidenceCount > 0);

  const worthTesting = [...scoresIn(profile, "aptitude"), ...scoresIn(profile, "passion")]
    .filter(
      (s) =>
        s.score >= R.worthTestingMinScore &&
        s.confidence < R.worthTestingMaxConfidence &&
        !s.testedInRealWorld,
    )
    .slice(0, R.topCount);

  return {
    topAptitudes: top("aptitude"),
    topPassions: top("passion"),
    enablers: attitudes.filter((s) => s.score >= R.enablerAbove),
    growthEdges: attitudes.filter((s) => s.score < R.growthEdgeBelow).reverse(),
    worthTesting,
  };
}
