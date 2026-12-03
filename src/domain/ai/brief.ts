import type {
  AnswerMap,
  DemandOutlook,
  ElementProfile,
  PathwayResult,
  ConfidenceLevel,
  DimensionId,
  MicroExperiment,
  PathwayCluster,
  Question,
  UserContext,
} from "../types";
import { evidenceForAnswer } from "../scoring/evidence";
import { suggestExperiments } from "../experiments/recommend";
import type { ProfilePatterns } from "../scoring/patterns";

type Analysis = { profile: ElementProfile; patterns: ProfilePatterns; pathways: PathwayResult };

/**
 * The AI brief: the ONLY data that may leave the browser for AI personalization.
 *
 * It is built from IDs and labels the engine already computed. It never contains
 * free text the person typed (check-in notes), names, dates, or raw scores.
 * The engine stays the source of truth: the AI only writes words around these facts.
 */

export const AI_BRIEF_VERSION = 1;

/** "questionId" (scale questions) or "questionId.optionId" (choice/trade-off). */
export type EvidenceRef = string;

export interface AIBriefPattern {
  dimension: DimensionId;
  level: ConfidenceLevel;
  tested: boolean;
  /** Everyday answers that most support this pattern (max 3). */
  evidence: EvidenceRef[];
}

export interface AIBriefPathway {
  clusterId: string;
  group: "core" | "adjacent";
  hybrid: boolean;
  reasons: DimensionId[];
  bridge?: [DimensionId, DimensionId];
  /** Market context (never a reason to choose): demand tag + emerging-track IDs from content. */
  market?: { demand: DemandOutlook; emerging: string[] };
}

export interface AIBrief {
  v: typeof AI_BRIEF_VERSION;
  locale: string;
  regionId: string;
  aptitudes: AIBriefPattern[];
  passions: AIBriefPattern[];
  worthTesting: DimensionId[];
  enablers: DimensionId[];
  growthEdges: DimensionId[];
  limitingBeliefs: string[];
  pathways: AIBriefPathway[];
  /** Curated experiments (chosen by the engine) the AI may tailor. Max 2. */
  experimentIds: string[];
  context: Pick<UserContext, "stage" | "timePerWeek" | "budget" | "learningFormat">;
}

const MAX_EVIDENCE = 3;

/** The answers that pushed a dimension up the most, as content references. */
export function evidenceRefsFor(dimension: DimensionId, questions: Question[], answers: AnswerMap): EvidenceRef[] {
  const scored: { ref: EvidenceRef; strength: number }[] = [];
  for (const q of questions) {
    const a = answers[q.id];
    if (!a) continue;
    const ev = evidenceForAnswer(q, a).find((e) => e.dimension === dimension && e.value > 0);
    if (!ev) continue;
    const strength = ev.value / ev.max;
    if (a.kind === "single") scored.push({ ref: `${q.id}.${a.optionId}`, strength });
    else if (a.kind === "multi" && q.kind === "multi") {
      const opt = q.options.find((o) => a.optionIds.includes(o.id) && o.signals.some((s) => s.dimension === dimension && s.weight > 0));
      if (opt) scored.push({ ref: `${q.id}.${opt.id}`, strength });
    } else if (a.kind === "tradeoff" && q.kind === "tradeoff") {
      const side = q.optionA.signals.some((s) => s.dimension === dimension) && a.lean <= 0 ? q.optionA : q.optionB;
      scored.push({ ref: `${q.id}.${side.id}`, strength });
    } else if (a.kind === "energy" || a.kind === "belief") scored.push({ ref: q.id, strength });
  }
  return scored
    .sort((x, y) => y.strength - x.strength)
    .slice(0, MAX_EVIDENCE)
    .map((s) => s.ref);
}

export function buildAIBrief(input: {
  analysis: Analysis;
  answers: AnswerMap;
  questions: Question[];
  clusters: PathwayCluster[];
  experiments: MicroExperiment[];
  locale: string;
  regionId: string;
  /** Experiments the person has started: tailored first, so the advice fits what they're actually doing. */
  activeExperimentIds?: string[];
  /** Optional market context per pathway (already resolved for the active region). */
  marketOf?: (clusterId: string) => { demand: DemandOutlook; emerging: string[] } | undefined;
}): AIBrief {
  const { analysis, answers, questions, clusters, experiments, locale, regionId, activeExperimentIds = [], marketOf } = input;
  const { profile, patterns, pathways } = analysis;
  const pattern = (s: (typeof patterns.topAptitudes)[number]): AIBriefPattern => ({
    dimension: s.dimension,
    level: s.level,
    tested: s.testedInRealWorld,
    evidence: evidenceRefsFor(s.dimension, questions, answers),
  });

  const byId = new Map(clusters.map((c) => [c.id, c]));
  // Only curated experiments may be tailored: ones the person started, then the engine's
  // top suggestion for the two strongest core paths.
  const known = new Set(experiments.map((e) => e.id));
  const experimentIds = [
    ...new Set([
      ...activeExperimentIds.filter((id) => known.has(id)),
      ...pathways.core
        .slice(0, 2)
        .flatMap((m) => suggestExperiments(byId.get(m.clusterId)!, experiments, profile, 1).map((s) => s.experimentId)),
    ]),
  ].slice(0, 2);

  const { stage, timePerWeek, budget, learningFormat } = profile.context;
  const context = Object.fromEntries(
    Object.entries({ stage, timePerWeek, budget, learningFormat }).filter(([, v]) => v !== undefined),
  ) as AIBrief["context"];

  return {
    v: AI_BRIEF_VERSION,
    locale,
    regionId,
    aptitudes: patterns.topAptitudes.map(pattern),
    passions: patterns.topPassions.map(pattern),
    worthTesting: patterns.worthTesting.map((s) => s.dimension),
    enablers: patterns.enablers.map((s) => s.dimension),
    growthEdges: patterns.growthEdges.map((s) => s.dimension),
    limitingBeliefs: [...profile.limitingBeliefs],
    pathways: [
      ...pathways.core.map((m) => ({ m, group: "core" as const })),
      ...pathways.adjacent.map((m) => ({ m, group: "adjacent" as const })),
    ].map(({ m, group }) => ({
      clusterId: m.clusterId,
      group,
      hybrid: m.kind === "hybrid",
      reasons: m.reasons.map((r) => r.dimension),
      ...(m.bridge ? { bridge: m.bridge } : {}),
      ...(marketOf?.(m.clusterId) ? { market: marketOf(m.clusterId)! } : {}),
    })),
    experimentIds,
    context,
  };
}

/** Deterministic JSON (sorted keys) so equal briefs always hash the same. */
export function stableStringify(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.keys(value)
      .sort()
      .filter((k) => (value as Record<string, unknown>)[k] !== undefined)
      .map((k) => `${JSON.stringify(k)}:${stableStringify((value as Record<string, unknown>)[k])}`)
      .join(",")}}`;
  }
  return JSON.stringify(value);
}

/** Small, fast, non-cryptographic hash (cyrb53) — only used as a cache key. */
export function hashString(str: string, seed = 0): string {
  let h1 = 0xdeadbeef ^ seed;
  let h2 = 0x41c6ce57 ^ seed;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

/** Cache key: brief (includes locale + region) + prompt version. */
export function briefKey(brief: AIBrief, promptVersion: string): string {
  return hashString(`${promptVersion}|${stableStringify(brief)}`);
}
