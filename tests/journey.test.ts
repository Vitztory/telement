import { describe, expect, it } from "vitest";
import {
  CLARITY,
  HUNCH_CHECKPOINTS,
  analyze,
  buildExport,
  buildJourney,
  clarityBand,
  createEmptyState,
  hypothesisCandidates,
  initialJourneyStep,
  journeyMap,
  parseHypothesisId,
  parseState,
  pickHypothesis,
  questionedDimensions,
  starterExperiment,
  toggleWithSwap,
  type AnswerMap,
  type HypothesisRecord,
  type Question,
  type UserState,
} from "@/domain";
import { CHAPTERS, CLUSTERS, CONTENT, EXPERIMENTS, QUESTIONS } from "@/content";

/** A full, deterministic set of answers that produces clear patterns. */
function answerAll(questions: Question[] = QUESTIONS): AnswerMap {
  const answers: AnswerMap = {};
  questions.forEach((q, i) => {
    switch (q.kind) {
      case "single":
      case "context":
        answers[q.id] = { kind: q.kind, optionId: q.options[0].id } as AnswerMap[string];
        break;
      case "multi":
        answers[q.id] = { kind: "multi", optionIds: q.options.slice(0, q.maxSelect).map((o) => o.id) };
        break;
      case "energy":
        answers[q.id] = { kind: "energy", value: i % 2 ? 5 : 2 };
        break;
      case "belief":
        answers[q.id] = { kind: "belief", value: 4 };
        break;
      case "tradeoff":
        answers[q.id] = { kind: "tradeoff", lean: -2 };
        break;
    }
  });
  return answers;
}

const stateWith = (answers: AnswerMap, extra: Partial<UserState> = {}): UserState => ({ ...createEmptyState(), answers, ...extra });
const chapterAnswers = (...ids: string[]) => {
  const all = answerAll();
  const qs = new Set(CHAPTERS.filter((c) => ids.includes(c.id)).flatMap((c) => c.questionIds));
  return Object.fromEntries(Object.entries(all).filter(([k]) => qs.has(k)));
};

describe("swap: guilt-free 'pick up to N'", () => {
  it("adds, removes, and swaps out the oldest pick at the limit", () => {
    expect(toggleWithSwap([], "a", 2)).toEqual({ next: ["a"] });
    expect(toggleWithSwap(["a"], "b", 2)).toEqual({ next: ["a", "b"] });
    expect(toggleWithSwap(["a", "b"], "a", 2)).toEqual({ next: ["b"] });
    expect(toggleWithSwap(["a", "b"], "c", 2)).toEqual({ next: ["b", "c"], swappedOut: "a" });
    expect(toggleWithSwap(["b", "c"], "d", 2)).toEqual({ next: ["c", "d"], swappedOut: "b" });
  });
});

describe("journey steps", () => {
  const steps = buildJourney(CHAPTERS);
  const types = steps.map((s) => (s.type === "hunch" ? `hunch:${s.checkpoint}` : s.type === "intro" ? `intro:${s.chapter}` : s.type));

  it("puts every question in once, in chapter order, and ends with one finish", () => {
    const qs = steps.flatMap((s) => (s.type === "question" ? [s.questionId] : []));
    expect(qs).toEqual(CHAPTERS.flatMap((c) => c.questionIds));
    expect(types.filter((t) => t === "finish")).toEqual(["finish"]);
    expect(types.at(-1)).toBe("finish");
  });

  it("places 3 hunches after chapters 1, 2 and 4, and the real-world beat right before chapter 4", () => {
    expect(HUNCH_CHECKPOINTS).toEqual(["flow", "scenarios", "strengths"]);
    expect(types.filter((t) => t.startsWith("hunch"))).toEqual(["hunch:flow", "hunch:scenarios", "hunch:strengths"]);
    expect(types.indexOf("hunch:flow")).toBe(types.indexOf("intro:scenarios") - 1);
    expect(types.indexOf("hunch:scenarios")).toBe(types.indexOf("intro:tradeoffs") - 1);
    expect(types.indexOf("hunch:strengths")).toBe(types.indexOf("intro:mindset") - 1);
    expect(types.filter((t) => t === "beat")).toHaveLength(1);
    expect(types.indexOf("beat")).toBe(types.indexOf("intro:strengths") - 1);
  });

  it("resumes like before: start, chapter intro of the next unanswered chapter, or the finish", () => {
    expect(initialJourneyStep(steps, {})).toBe(0);
    expect(steps[initialJourneyStep(steps, chapterAnswers("flow"))]).toMatchObject({ type: "intro", chapter: "scenarios" });
    const partial = { ...chapterAnswers("flow") };
    delete partial.energyOutdoors;
    expect(steps[initialJourneyStep(steps, partial)]).toMatchObject({ type: "question", questionId: "energyOutdoors" });
    expect(steps[initialJourneyStep(steps, answerAll())].type).toBe("finish");
  });
});

describe("hypothesis machine", () => {
  const full = analyze(stateWith(answerAll()), CONTENT);

  it("round-trips ids and rejects malformed ones", () => {
    expect(parseHypothesisId("pair:aptitude.verbal+passion.artsCulture")).toMatchObject({ kind: "pair", dimensions: ["aptitude.verbal", "passion.artsCulture"] });
    expect(parseHypothesisId("attitude:attitude.curiosity")?.kind).toBe("attitude");
    for (const bad of ["", "pair:aptitude.verbal", "pair:passion.artsCulture+aptitude.verbal", "aptitude:passion.artsCulture", "nope:aptitude.verbal", "aptitude:aptitude.<b>"])
      expect(parseHypothesisId(bad), bad).toBeNull();
  });

  it("has nothing to say before any answers", () => {
    const empty = analyze(createEmptyState(), CONTENT);
    expect(hypothesisCandidates(empty.profile, empty.patterns)).toEqual([]);
    expect(pickHypothesis(empty.profile, empty.patterns, [], "flow")).toBeNull();
  });

  it("only builds hunches from dimensions the engine already found", () => {
    const strong = new Set(Object.values(full.profile.scores).filter((s) => s.evidenceCount > 0 && s.score >= 0.4).map((s) => s.dimension));
    const cands = hypothesisCandidates(full.profile, full.patterns);
    expect(cands.length).toBeGreaterThan(0);
    for (const c of cands) for (const d of c.dimensions) expect(strong.has(d), d).toBe(true);
  });

  it("prefers the kind each checkpoint is best placed to guess", () => {
    expect(pickHypothesis(full.profile, full.patterns, [], "flow")?.kind).toBe("passion");
    expect(pickHypothesis(full.profile, full.patterns, [], "scenarios")?.kind).toBe("pair");
    expect(pickHypothesis(full.profile, full.patterns, [], "strengths")?.kind).toBe("aptitude");
  });

  it("keeps the same hunch at a checkpoint, never repeats one, and avoids 'not me' dimensions", () => {
    const first = pickHypothesis(full.profile, full.patterns, [], "scenarios")!;
    const records: HypothesisRecord[] = [{ checkpoint: "scenarios", id: first.id, reaction: "notMe" }];
    expect(pickHypothesis(full.profile, full.patterns, records, "scenarios")?.id).toBe(first.id);
    const next = pickHypothesis(full.profile, full.patterns, records, "strengths");
    expect(next?.id).not.toBe(first.id);
    for (const d of first.dimensions) expect(next?.dimensions).not.toContain(d);
    expect(questionedDimensions(records)).toEqual(first.dimensions);
  });
});

describe("live map clarity", () => {
  it("starts fully fogged and clears as answers come in, without exceeding 1", () => {
    const empty = analyze(createEmptyState(), CONTENT);
    const m0 = journeyMap(empty.profile, empty.patterns);
    expect(Object.values(m0.clarity)).toEqual([0, 0, 0, 0]);
    expect(m0.highlights).toEqual([]);

    const a1 = analyze(stateWith(chapterAnswers("flow")), CONTENT);
    const a2 = analyze(stateWith(answerAll()), CONTENT);
    const m1 = journeyMap(a1.profile, a1.patterns);
    const m2 = journeyMap(a2.profile, a2.patterns);
    expect(m1.clarity.passion).toBeGreaterThan(0);
    for (const q of ["aptitude", "passion", "attitude", "opportunity"] as const) {
      expect(m2.clarity[q]).toBeGreaterThanOrEqual(m1.clarity[q]);
      expect(m2.clarity[q]).toBeLessThanOrEqual(1);
    }
    expect(m2.clarity.opportunity).toBe(1);
    expect(clarityBand(m2.clarity.opportunity)).toBe("clear");
  });

  it("uses confidence, not score: the map never exposes a score", () => {
    const a = analyze(stateWith(answerAll()), CONTENT);
    const map = journeyMap(a.profile, a.patterns);
    expect(Object.keys(map)).toEqual(["clarity", "highlights", "confirmed", "questioned"]);
    expect(JSON.stringify(map)).not.toMatch(/score/);
  });

  it("reactions nudge only the map: 'spot on' clears, 'not me' un-highlights", () => {
    const a = analyze(stateWith(chapterAnswers("flow", "scenarios")), CONTENT);
    const h = pickHypothesis(a.profile, a.patterns, [], "scenarios")!;
    const base = journeyMap(a.profile, a.patterns);
    const yes = journeyMap(a.profile, a.patterns, [{ checkpoint: "scenarios", id: h.id, reaction: "spotOn" }]);
    const no = journeyMap(a.profile, a.patterns, [{ checkpoint: "scenarios", id: h.id, reaction: "notMe" }]);
    expect(yes.clarity.passion).toBeCloseTo(Math.min(1, base.clarity.passion + CLARITY.spotOnBoost));
    expect(yes.confirmed).toEqual(h.dimensions);
    for (const d of h.dimensions) expect(no.highlights).not.toContain(d);
    expect(no.questioned).toEqual(h.dimensions);
  });
});

describe("the scoring engine is untouched by journey state", () => {
  it("gives identical results with or without hunch reactions and the real-world check", () => {
    const answers = answerAll();
    const plain = analyze(stateWith(answers), CONTENT);
    const records: HypothesisRecord[] = HUNCH_CHECKPOINTS.map((checkpoint) => {
      const h = pickHypothesis(plain.profile, plain.patterns, [], checkpoint)!;
      return { checkpoint, id: h.id, reaction: "notMe" };
    });
    const withJourney = analyze(stateWith(answers, { hypotheses: records, beat: "done" }), CONTENT);
    expect(withJourney).toEqual(plain);
  });
});

describe("saved state", () => {
  it("keeps well-formed journey fields through export and import, and drops junk", () => {
    const s = stateWith({}, {
      hypotheses: [
        { checkpoint: "flow", id: "passion:passion.environment", reaction: "spotOn" },
        { checkpoint: "flow", id: "aptitude:aptitude.verbal", reaction: "close" }, // duplicate checkpoint
        { checkpoint: "nowhere" as never, id: "x", reaction: "spotOn" },
        { checkpoint: "scenarios", id: "pair:aptitude.verbal+passion.artsCulture", reaction: "meh" as never },
      ],
      beat: "later",
    });
    const parsed = parseState(JSON.stringify(buildExport(s)));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.state.hypotheses).toEqual([{ checkpoint: "flow", id: "passion:passion.environment", reaction: "spotOn" }]);
    expect(parsed.state.beat).toBe("later");
    const junk = parseState(JSON.stringify({ ...createEmptyState(), hypotheses: "x", beat: "maybe" }));
    expect(junk.ok && junk.state.hypotheses).toBeUndefined();
    expect(junk.ok && junk.state.beat).toBeUndefined();
  });
});

describe("finish: one starter experiment", () => {
  it("offers the engine's top experiment for the closest pathway, preferring a 1-week one", () => {
    const a = analyze(stateWith(answerAll()), CONTENT);
    const s = starterExperiment(a.profile, a.pathways, CLUSTERS, EXPERIMENTS);
    expect(s).not.toBeNull();
    expect(s!.clusterId).toBe(a.pathways.core[0].clusterId);
    const cluster = CLUSTERS.find((c) => c.id === s!.clusterId)!;
    expect(cluster.experimentIds).toContain(s!.experimentId);
    const has7 = cluster.experimentIds.some((id) => EXPERIMENTS.find((e) => e.id === id)?.durationDays === 7);
    if (has7) expect(s!.durationDays).toBe(7);
  });

  it("returns nothing when there is no closest pathway yet", () => {
    const a = analyze(createEmptyState(), CONTENT);
    expect(starterExperiment(a.profile, { core: [], adjacent: [] }, CLUSTERS, EXPERIMENTS)).toBeNull();
  });
});
