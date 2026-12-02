import type {
  CheckIn,
  DimensionId,
  DimensionScore,
  ElementProfile,
  Evidence,
  MicroExperiment,
} from "../types";

/**
 * Feedback loop: real-world check-ins become evidence that refines the profile.
 *
 * - "Did it energize you?"      → evidence for the PASSION dimensions it tests
 * - "Did it come naturally?"    → evidence for the APTITUDE dimensions it tests
 * - "Do you want to go deeper?" → smaller extra signal for both
 * - Trying something at all      → a little evidence for openness & curiosity
 */
export function evidenceFromCheckIn(checkIn: CheckIn, experiment: MicroExperiment): Evidence[] {
  const toFactor = (v: number) => (Math.min(5, Math.max(1, v)) - 3) / 2; // 1..5 → -1..1
  const out: Evidence[] = [];
  const push = (dimension: DimensionId, factor: number, weight: number) =>
    out.push({ dimension, value: factor * weight, max: weight, source: "experiment", originId: experiment.id });

  for (const d of experiment.tests) {
    const isPassion = d.startsWith("passion.");
    push(d, toFactor(isPassion ? checkIn.energy : checkIn.ease), 2);
    push(d, toFactor(checkIn.wantMore), 1);
  }
  push("attitude.openness", 1, 1);
  push("attitude.curiosity", Math.max(0, toFactor(checkIn.wantMore)), 1);
  return out;
}

export function evidenceFromCheckIns(checkIns: CheckIn[], experiments: MicroExperiment[]): Evidence[] {
  const byId = new Map(experiments.map((e) => [e.id, e]));
  return checkIns.flatMap((c) => {
    const exp = byId.get(c.experimentId);
    return exp ? evidenceFromCheckIn(c, exp) : [];
  });
}

export interface ProfileChange {
  dimension: DimensionId;
  before: DimensionScore;
  after: DimensionScore;
  scoreDelta: number;
  confidenceDelta: number;
}

/** What moved between two versions of a profile — shown after a check-in. */
export function diffProfiles(before: ElementProfile, after: ElementProfile, minDelta = 0.02): ProfileChange[] {
  return (Object.keys(after.scores) as DimensionId[])
    .map((d) => ({
      dimension: d,
      before: before.scores[d],
      after: after.scores[d],
      scoreDelta: after.scores[d].score - before.scores[d].score,
      confidenceDelta: after.scores[d].confidence - before.scores[d].confidence,
    }))
    .filter((c) => Math.abs(c.scoreDelta) >= minDelta || Math.abs(c.confidenceDelta) >= minDelta)
    .sort((a, b) => Math.abs(b.scoreDelta) - Math.abs(a.scoreDelta));
}
