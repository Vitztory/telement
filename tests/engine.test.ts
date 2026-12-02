import { describe, expect, it } from "vitest";
import {
  analyze,
  buildExport,
  createEmptyState,
  diffProfiles,
  evidenceForAnswer,
  parseState,
  scoreDimension,
  suggestExperiments,
  SCORING,
  type AnswerMap,
  type CheckIn,
  type Question,
} from "@/domain";
import { CONTENT, QUESTIONS, CLUSTERS, EXPERIMENTS } from "@/content";

const q = (id: string) => QUESTIONS.find((x) => x.id === id)!;

/** A persona who consistently leans toward people + health. */
const carer: AnswerMap = {
  flowMoments: { kind: "multi", optionIds: ["deepTalk", "teachingSomeone"] },
  causes: { kind: "multi", optionIds: ["mentalHealth", "physicalHealth"] },
  energyCare: { kind: "energy", value: 5 },
  energyData: { kind: "energy", value: 2 },
  energyTinker: { kind: "energy", value: 1 },
  friendDecision: { kind: "single", optionId: "listen" },
  groupProject: { kind: "single", optionId: "people" },
  peopleVsThings: { kind: "tradeoff", lean: -2 },
  helpAsked: { kind: "multi", optionIds: ["advice"] },
  teamRole: { kind: "single", optionId: "glue" },
  learningStyle: { kind: "single", optionId: "withOthers" },
  contextBudget: { kind: "context", optionId: "free" },
};

/** A persona who leans toward tech + building. */
const builder: AnswerMap = {
  flowMoments: { kind: "multi", optionIds: ["fixingTech", "buildingThings", "puzzles"] },
  causes: { kind: "multi", optionIds: ["techFuture"] },
  energyTinker: { kind: "energy", value: 5 },
  energyData: { kind: "energy", value: 4 },
  energyCare: { kind: "energy", value: 2 },
  somethingBreaks: { kind: "single", optionId: "fixIt" },
  peopleVsThings: { kind: "tradeoff", lean: 2 },
  helpAsked: { kind: "multi", optionIds: ["tech", "fixing"] },
  thisIsMe: { kind: "single", optionId: "computerClass" },
};

describe("evidence", () => {
  it("counts unchosen options as a quiet 'not this time' (max but no value)", () => {
    const ev = evidenceForAnswer(q("groupProject"), { kind: "single", optionId: "plan" });
    const organizing = ev.find((e) => e.dimension === "aptitude.organizing")!;
    const creative = ev.find((e) => e.dimension === "aptitude.creative")!;
    expect(organizing.value).toBe(organizing.max);
    expect(creative.value).toBe(0);
    expect(creative.max).toBeGreaterThan(0);
  });

  it("maps energy ratings to -1..1", () => {
    const drained = evidenceForAnswer(q("energyCare"), { kind: "energy", value: 1 });
    expect(drained.every((e) => e.value === -e.max)).toBe(true);
    const neutral = evidenceForAnswer(q("energyCare"), { kind: "energy", value: 3 });
    expect(neutral.every((e) => e.value === 0)).toBe(true);
  });

  it("splits trade-off leans between both sides", () => {
    const ev = evidenceForAnswer(q("peopleVsThings"), { kind: "tradeoff", lean: 0 });
    const people = ev.find((e) => e.dimension === "aptitude.interpersonal")!;
    expect(people.value / people.max).toBeCloseTo(0.5);
  });

  it("caps multi-select at maxSelect", () => {
    const question = q("compliments") as Extract<Question, { kind: "multi" }>;
    const ev = evidenceForAnswer(question, { kind: "multi", optionIds: question.options.map((o) => o.id) });
    for (const e of ev) expect(e.value).toBeLessThanOrEqual(e.max);
  });
});

describe("scoring", () => {
  it("starts every dimension at the neutral baseline with low confidence", () => {
    const s = scoreDimension("aptitude.analytical", []);
    expect(s.score).toBeCloseTo(SCORING.baseline);
    expect(s.confidence).toBe(0);
    expect(s.level).toBe("hint");
  });

  it("is cautious with one data point and grows with consistent evidence", () => {
    const one = scoreDimension("aptitude.analytical", [
      { dimension: "aptitude.analytical", value: 2, max: 2, source: "diagnostic", originId: "x" },
    ]);
    const many = scoreDimension(
      "aptitude.analytical",
      Array.from({ length: 4 }, (_, i) => ({ dimension: "aptitude.analytical" as const, value: 2, max: 2, source: "diagnostic" as const, originId: `x${i}` })),
    );
    expect(one.score).toBeLessThan(many.score);
    expect(one.confidence).toBeLessThan(many.confidence);
    expect(many.level).toBe("clearer");
  });

  it("lowers confidence when evidence is mixed", () => {
    const mk = (v: number, i: number) => ({ dimension: "aptitude.verbal" as const, value: v, max: 2, source: "diagnostic" as const, originId: `q${i}` });
    const consistent = scoreDimension("aptitude.verbal", [mk(2, 1), mk(2, 2), mk(2, 3)]);
    const mixed = scoreDimension("aptitude.verbal", [mk(2, 1), mk(-2, 2), mk(2, 3)]);
    expect(mixed.confidence).toBeLessThan(consistent.confidence);
  });
});

describe("analysis & pathways", () => {
  it("surfaces people/health patterns and paths for the carer persona", () => {
    const { profile, patterns, pathways } = analyze({ answers: carer, checkIns: [] }, CONTENT);
    expect(patterns.topAptitudes[0].dimension).toBe("aptitude.interpersonal");
    expect(patterns.topPassions[0].dimension).toBe("passion.healthWellbeing");
    expect(pathways.core.map((m) => m.clusterId)).toContain("healthCare");
    expect(profile.context.budget).toBe("free");
  });

  it("surfaces tech/making paths for the builder persona", () => {
    const { pathways } = analyze({ answers: builder, checkIns: [] }, CONTENT);
    const core = pathways.core.map((m) => m.clusterId);
    expect(core.some((c) => c === "softwareDigital" || c === "engineeringMaking")).toBe(true);
  });

  it("returns adjacent paths distinct from core, each with a bridge", () => {
    const { pathways } = analyze({ answers: carer, checkIns: [] }, CONTENT);
    const core = new Set(pathways.core.map((m) => m.clusterId));
    expect(pathways.adjacent.length).toBe(3);
    for (const m of pathways.adjacent) {
      expect(core.has(m.clusterId)).toBe(false);
      expect(m.bridge).toBeDefined();
    }
  });

  it("explains every match with at least one aptitude and one passion", () => {
    const { pathways } = analyze({ answers: builder, checkIns: [] }, CONTENT);
    for (const m of [...pathways.core, ...pathways.adjacent]) {
      expect(m.reasons.some((r) => r.dimension.startsWith("aptitude."))).toBe(true);
      expect(m.reasons.some((r) => r.dimension.startsWith("passion."))).toBe(true);
    }
  });

  it("needs both aptitude and passion for a high fit (geometric mean)", () => {
    const { pathways } = analyze({ answers: carer, checkIns: [] }, CONTENT);
    for (const m of pathways.core) {
      expect(m.fit).toBeLessThanOrEqual(Math.max(m.aptitudeFit, m.passionFit) + 1e-9);
      expect(m.fit).toBeGreaterThanOrEqual(Math.min(m.aptitudeFit, m.passionFit) - 1e-9);
    }
  });

  it("prefers free experiments when budget is 'free'", () => {
    const { profile } = analyze({ answers: carer, checkIns: [] }, CONTENT);
    const health = CLUSTERS.find((c) => c.id === "healthCare")!;
    const suggestions = suggestExperiments(health, EXPERIMENTS, profile, 3);
    const costs = suggestions.map((s) => EXPERIMENTS.find((e) => e.id === s.experimentId)!.cost);
    expect(costs[0]).toBe("free");
    expect(costs[costs.length - 1]).toBe("low");
  });
});

describe("feedback loop", () => {
  const checkIn = (energy: number, ease: number): CheckIn => ({
    id: "c1",
    experimentId: "careVolunteer",
    createdAt: "2026-01-01",
    energy,
    ease,
    wantMore: energy,
  });

  it("raises tested dimensions after an energizing experiment, and marks them as real-world tested", () => {
    const before = analyze({ answers: carer, checkIns: [] }, CONTENT).profile;
    const after = analyze({ answers: carer, checkIns: [checkIn(5, 5)] }, CONTENT).profile;
    const d = "passion.healthWellbeing";
    expect(after.scores[d].score).toBeGreaterThan(before.scores[d].score);
    expect(after.scores[d].testedInRealWorld).toBe(true);
    expect(diffProfiles(before, after).length).toBeGreaterThan(0);
  });

  it("lowers tested dimensions after a draining experiment", () => {
    const before = analyze({ answers: carer, checkIns: [] }, CONTENT).profile;
    const after = analyze({ answers: carer, checkIns: [checkIn(1, 1)] }, CONTENT).profile;
    expect(after.scores["passion.healthWellbeing"].score).toBeLessThan(before.scores["passion.healthWellbeing"].score);
  });
});

describe("state export / import", () => {
  it("round-trips through an export file", () => {
    const state = { ...createEmptyState(), answers: carer };
    const file = JSON.stringify(buildExport(state, { note: "x" }));
    const parsed = parseState(file);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) expect(parsed.state.answers).toEqual(carer);
  });

  it("rejects bad input with a clear error code", () => {
    expect(parseState("{nope")).toEqual({ ok: false, error: "invalidJson" });
    expect(parseState({ version: 99, answers: {}, experiments: [], checkIns: [] })).toEqual({ ok: false, error: "unsupportedVersion" });
    expect(parseState({ version: 1 })).toEqual({ ok: false, error: "invalidShape" });
  });
});

describe("fit bands", () => {
  it("labels a focused persona's top path as a strong fit", async () => {
    const { fitBand } = await import("@/domain");
    const { pathways } = analyze({ answers: carer, checkIns: [] }, CONTENT);
    expect(fitBand(pathways.core[0].fit)).toBe("strong");
    expect(fitBand(0.1)).toBe("explore");
  });
});
