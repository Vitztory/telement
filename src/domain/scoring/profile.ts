import type {
  AnswerMap,
  ConfidenceLevel,
  Dimension,
  DimensionId,
  DimensionScore,
  ElementProfile,
  Evidence,
  Question,
} from "../types";
import { collectContext, collectEvidence, collectLimitingBeliefs } from "./evidence";

/**
 * Tunable knobs for the scoring model. Kept in one place so the methodology
 * can be adjusted without touching the algorithm.
 */
export const SCORING = {
  /** Neutral starting point for every dimension (scores are shrunk toward it). */
  baseline: 0.3,
  /** How many "points of max evidence" the baseline is worth. Higher = more cautious. */
  priorStrength: 2,
  /** Total max-evidence needed for full coverage. */
  fullCoverageAt: 5,
  /** Real-world evidence counts more than self-report. */
  experimentMultiplier: 1.5,
  /** Confidence thresholds for the wording shown to users. */
  levels: { emerging: 0.35, clearer: 0.65 },
} as const;

function levelFor(confidence: number): ConfidenceLevel {
  if (confidence >= SCORING.levels.clearer) return "clearer";
  if (confidence >= SCORING.levels.emerging) return "emerging";
  return "hint";
}

export function scoreDimension(dimension: DimensionId, evidence: Evidence[]): DimensionScore {
  const items = evidence.filter((e) => e.dimension === dimension && e.max > 0);

  let value = 0;
  let max = 0;
  const ratios: number[] = [];
  for (const e of items) {
    const mult = e.source === "experiment" ? SCORING.experimentMultiplier : 1;
    value += e.value * mult;
    max += e.max * mult;
    ratios.push(e.value / e.max);
  }

  // Shrink toward the baseline when evidence is thin ("we don't know yet").
  const k = SCORING.priorStrength;
  const raw = (value + SCORING.baseline * k) / (max + k);
  const score = Math.min(1, Math.max(0, raw));

  // Confidence = how much evidence × how consistent it is.
  const coverage = Math.min(1, max / SCORING.fullCoverageAt);
  let consistency = 1;
  if (ratios.length > 1) {
    const mean = ratios.reduce((a, b) => a + b, 0) / ratios.length;
    const variance = ratios.reduce((a, r) => a + (r - mean) ** 2, 0) / ratios.length;
    consistency = Math.max(0, 1 - Math.sqrt(variance));
  }
  const confidence = coverage * (0.4 + 0.6 * consistency);

  return {
    dimension,
    score,
    confidence,
    level: levelFor(confidence),
    evidenceCount: items.filter((e) => e.value !== 0).length,
    testedInRealWorld: items.some((e) => e.source === "experiment"),
  };
}

export function buildProfile(input: {
  dimensions: Dimension[];
  questions: Question[];
  answers: AnswerMap;
  extraEvidence?: Evidence[];
}): ElementProfile {
  const { dimensions, questions, answers, extraEvidence = [] } = input;
  const evidence = [...collectEvidence(questions, answers), ...extraEvidence];

  const scores = Object.fromEntries(
    dimensions.map((d) => [d.id, scoreDimension(d.id, evidence)]),
  ) as Record<DimensionId, DimensionScore>;

  return {
    scores,
    context: collectContext(questions, answers),
    limitingBeliefs: collectLimitingBeliefs(questions, answers),
    answeredCount: questions.filter((q) => q.kind !== "context" && answers[q.id]).length,
  };
}
