import type {
  Answer,
  AnswerMap,
  ChoiceOption,
  DimensionId,
  Evidence,
  Question,
  Signal,
  UserContext,
} from "../types";

/**
 * Turns answers into Evidence items.
 *
 * For each question we emit one evidence item per dimension the question
 * *could* touch. `max` is the strongest possible signal for that dimension in
 * that question, and `value` is what the person actually chose. So picking a
 * different option still counts — as a quiet "not this time".
 */

type Acc = Map<DimensionId, { value: number; max: number }>;

function add(acc: Acc, dimension: DimensionId, value: number, max: number) {
  const cur = acc.get(dimension) ?? { value: 0, max: 0 };
  cur.value += value;
  cur.max += max;
  acc.set(dimension, cur);
}

/** Largest positive weight each dimension can get from a set of options. */
function maxPerDimension(options: ChoiceOption[], picks = 1): Map<DimensionId, number> {
  const byDim = new Map<DimensionId, number[]>();
  for (const o of options) {
    for (const s of o.signals) {
      if (s.weight <= 0) continue;
      byDim.set(s.dimension, [...(byDim.get(s.dimension) ?? []), s.weight]);
    }
  }
  const out = new Map<DimensionId, number>();
  for (const [dim, weights] of byDim) {
    const top = weights.sort((a, b) => b - a).slice(0, picks);
    out.set(dim, top.reduce((a, b) => a + b, 0));
  }
  return out;
}

function fromChosen(acc: Acc, options: ChoiceOption[], chosenIds: string[], picks: number) {
  const max = maxPerDimension(options, picks);
  const chosen = new Map<DimensionId, number>();
  for (const o of options) {
    if (!chosenIds.includes(o.id)) continue;
    for (const s of o.signals) chosen.set(s.dimension, (chosen.get(s.dimension) ?? 0) + s.weight);
  }
  for (const [dim, m] of max) add(acc, dim, Math.min(chosen.get(dim) ?? 0, m), m);
}

/** Scales signals by a factor in [-1, 1]. */
function fromScaled(acc: Acc, signals: Signal[], factor: number) {
  for (const s of signals) add(acc, s.dimension, s.weight * factor, Math.abs(s.weight));
}

export function evidenceForAnswer(question: Question, answer: Answer): Evidence[] {
  const acc: Acc = new Map();

  switch (question.kind) {
    case "single":
      if (answer.kind !== "single") return [];
      fromChosen(acc, question.options, [answer.optionId], 1);
      break;
    case "multi":
      if (answer.kind !== "multi") return [];
      fromChosen(acc, question.options, answer.optionIds.slice(0, question.maxSelect), question.maxSelect);
      break;
    case "energy":
      if (answer.kind !== "energy") return [];
      // 1 → -1 (draining), 3 → 0 (neutral), 5 → +1 (energizing)
      fromScaled(acc, question.signals, (answer.value - 3) / 2);
      break;
    case "belief":
      if (answer.kind !== "belief") return [];
      fromScaled(acc, question.signals, (answer.value - 3) / 2);
      break;
    case "tradeoff": {
      if (answer.kind !== "tradeoff") return [];
      // lean -2 → all A, +2 → all B, 0 → half of each
      const aFactor = (2 - answer.lean) / 4;
      const bFactor = (2 + answer.lean) / 4;
      fromScaled(acc, question.optionA.signals, aFactor);
      fromScaled(acc, question.optionB.signals, bFactor);
      break;
    }
    case "context":
      return [];
  }

  return [...acc].map(([dimension, { value, max }]) => ({
    dimension,
    value,
    max,
    source: "diagnostic" as const,
    originId: question.id,
  }));
}

export function collectEvidence(questions: Question[], answers: AnswerMap): Evidence[] {
  return questions.flatMap((q) => {
    const a = answers[q.id];
    return a ? evidenceForAnswer(q, a) : [];
  });
}

export function collectContext(questions: Question[], answers: AnswerMap): UserContext {
  const ctx: Record<string, string> = {};
  for (const q of questions) {
    if (q.kind !== "context") continue;
    const a = answers[q.id];
    if (a?.kind !== "context") continue;
    const opt = q.options.find((o) => o.id === a.optionId);
    if (opt) ctx[q.field] = opt.value;
  }
  return ctx as UserContext;
}

/** Beliefs the person strongly identifies with (4–5 on the scale). */
export function collectLimitingBeliefs(questions: Question[], answers: AnswerMap): string[] {
  return questions.flatMap((q) => {
    if (q.kind !== "belief" || !q.limitingBeliefId) return [];
    const a = answers[q.id];
    return a?.kind === "belief" && a.value >= 4 ? [q.limitingBeliefId] : [];
  });
}
