import type { ChapterId, DimensionId, DimensionScore, ElementProfile, HypothesisRecord } from "../types";
import type { ProfilePatterns } from "../scoring/patterns";
import { scoresIn } from "../scoring/patterns";

/**
 * The "Hypothesis Machine": picks one bold-but-fair hunch from what the engine
 * already found. Read-only: it never changes scores, and reactions only steer
 * which hunch comes next (and how the live map looks).
 */

export type HypothesisKind = "pair" | "aptitude" | "passion" | "attitude";

export interface Hypothesis {
  id: string;
  kind: HypothesisKind;
  /** pair: [aptitude, passion]; otherwise a single dimension. */
  dimensions: DimensionId[];
}

/** Hunches appear after these chapters, in this order. */
export const HUNCH_CHECKPOINTS: ChapterId[] = ["flow", "scenarios", "strengths"];

export const HYPOTHESIS_RULES = {
  /** A dimension needs at least this score (and some evidence) to be hunch-worthy. */
  minScore: 0.4,
  /** How many top aptitudes/passions to combine. */
  depth: 2,
  /** Which kind of hunch each checkpoint tries first (what that chapter tells us most about). */
  preference: {
    flow: ["passion", "pair", "aptitude", "attitude"],
    scenarios: ["pair", "aptitude", "passion", "attitude"],
    tradeoffs: ["pair", "passion", "aptitude", "attitude"],
    strengths: ["aptitude", "pair", "attitude", "passion"],
    mindset: ["attitude", "pair", "aptitude", "passion"],
  } satisfies Record<ChapterId, HypothesisKind[]>,
} as const;

const DIM = /^(aptitude|passion|attitude)\.[A-Za-z]+$/;

export function hypothesisId(kind: HypothesisKind, dims: DimensionId[]): string {
  return `${kind}:${dims.join("+")}`;
}

export function parseHypothesisId(id: string): Hypothesis | null {
  const [kind, rest] = id.split(":");
  if (!rest || !["pair", "aptitude", "passion", "attitude"].includes(kind)) return null;
  const dimensions = rest.split("+") as DimensionId[];
  if (!dimensions.every((d) => DIM.test(d))) return null;
  if (kind === "pair" ? dimensions.length !== 2 || !dimensions[0].startsWith("aptitude.") || !dimensions[1].startsWith("passion.") : dimensions.length !== 1 || !dimensions[0].startsWith(`${kind}.`))
    return null;
  return { id, kind: kind as HypothesisKind, dimensions };
}

const strong = (s: DimensionScore) => s.evidenceCount > 0 && s.score >= HYPOTHESIS_RULES.minScore;

/** Every hunch the current profile can support, strongest first within each kind. */
export function hypothesisCandidates(profile: ElementProfile, patterns: ProfilePatterns): Hypothesis[] {
  const n = HYPOTHESIS_RULES.depth;
  const apt = scoresIn(profile, "aptitude").filter(strong).slice(0, n);
  const pas = scoresIn(profile, "passion").filter(strong).slice(0, n);
  const att = (patterns.enablers.length ? patterns.enablers : scoresIn(profile, "attitude").filter(strong)).slice(0, n);
  const one = (kind: HypothesisKind, s: DimensionScore): Hypothesis => ({ id: hypothesisId(kind, [s.dimension]), kind, dimensions: [s.dimension] });
  const pairs: Hypothesis[] = [];
  for (const a of apt) for (const p of pas) pairs.push({ id: hypothesisId("pair", [a.dimension, p.dimension]), kind: "pair", dimensions: [a.dimension, p.dimension] });
  return [...pairs, ...apt.map((s) => one("aptitude", s)), ...pas.map((s) => one("passion", s)), ...att.map((s) => one("attitude", s))];
}

/** Dimensions the person said "not me" to. */
export function questionedDimensions(records: HypothesisRecord[] = []): DimensionId[] {
  const out = new Set<DimensionId>();
  for (const r of records) if (r.reaction === "notMe") parseHypothesisId(r.id)?.dimensions.forEach((d) => out.add(d));
  return [...out];
}

/**
 * The hunch for a checkpoint: the one already reacted to there (so "Back" shows the same card),
 * otherwise the best fresh candidate that wasn't shown before and avoids anything marked "not me".
 */
export function pickHypothesis(
  profile: ElementProfile,
  patterns: ProfilePatterns,
  records: HypothesisRecord[] = [],
  checkpoint: ChapterId,
): Hypothesis | null {
  const existing = records.find((r) => r.checkpoint === checkpoint);
  if (existing) return parseHypothesisId(existing.id);
  const used = new Set(records.map((r) => r.id));
  const rejected = new Set(questionedDimensions(records));
  const order = HYPOTHESIS_RULES.preference[checkpoint];
  const fresh = hypothesisCandidates(profile, patterns).filter((h) => !used.has(h.id) && !h.dimensions.some((d) => rejected.has(d)));
  // Stable sort: preferred kind first, candidates keep their strength order within a kind.
  return fresh.sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind))[0] ?? null;
}
