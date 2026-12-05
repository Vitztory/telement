import type { DimensionId, ElementProfile, HypothesisRecord, Quadrant } from "../types";
import type { ProfilePatterns } from "../scoring/patterns";
import { quadrantOf, scoresIn } from "../scoring/patterns";
import { parseHypothesisId, questionedDimensions } from "./hypotheses";

/**
 * How "clear" each part of the live map is (0 = fogged, 1 = clear). Built from the
 * engine's *confidence* (how much consistent evidence there is), never from raw scores,
 * so the map shows that something is taking shape without turning into a score readout.
 */

export const CLARITY = {
  /** Mean confidence of a quadrant's top dimensions at which it counts as fully clear. */
  fullAt: 0.65,
  topN: 3,
  /** Visual nudges from hunch reactions (map only; scores are untouched). */
  spotOnBoost: 0.15,
  closeBoost: 0.05,
  /** Number of situation (context) questions behind the Opportunity quadrant. */
  contextFields: 5,
  bands: { clearing: 0.25, clear: 0.7 },
} as const;

export type ClarityBand = "veiled" | "clearing" | "clear";

export interface JourneyMap {
  clarity: Record<Quadrant, number>;
  /** Dimensions bright enough to name on the map (at least "emerging", not marked "not me"). */
  highlights: DimensionId[];
  /** Dimensions confirmed with "spot on". */
  confirmed: DimensionId[];
  /** Dimensions marked "not me". */
  questioned: DimensionId[];
}

export function clarityBand(v: number): ClarityBand {
  return v >= CLARITY.bands.clear ? "clear" : v >= CLARITY.bands.clearing ? "clearing" : "veiled";
}

const clamp = (v: number) => Math.min(1, Math.max(0, v));

export function journeyMap(profile: ElementProfile, patterns: ProfilePatterns, records: HypothesisRecord[] = []): JourneyMap {
  const fromConfidence = (q: Exclude<Quadrant, "opportunity">) => {
    const top = scoresIn(profile, q)
      .filter((s) => s.evidenceCount > 0)
      .sort((a, b) => b.confidence - a.confidence)
      .slice(0, CLARITY.topN);
    if (!top.length) return 0;
    return top.reduce((a, s) => a + s.confidence, 0) / top.length / CLARITY.fullAt;
  };
  const clarity: Record<Quadrant, number> = {
    aptitude: fromConfidence("aptitude"),
    passion: fromConfidence("passion"),
    attitude: fromConfidence("attitude"),
    opportunity: Object.values(profile.context).filter(Boolean).length / CLARITY.contextFields,
  };

  const confirmed = new Set<DimensionId>();
  for (const r of records) {
    const h = parseHypothesisId(r.id);
    if (!h || r.reaction === "notMe") continue;
    for (const d of h.dimensions) {
      clarity[quadrantOf(d)] += r.reaction === "spotOn" ? CLARITY.spotOnBoost : CLARITY.closeBoost;
      if (r.reaction === "spotOn") confirmed.add(d);
    }
  }
  const questioned = questionedDimensions(records);
  for (const d of questioned) confirmed.delete(d);

  const named = [...patterns.topAptitudes.slice(0, 2), ...patterns.topPassions.slice(0, 2)].filter((s) => s.level !== "hint").map((s) => s.dimension);
  const highlights = [...new Set([...confirmed, ...named])].filter((d) => !questioned.includes(d) && !d.startsWith("attitude."));

  for (const q of Object.keys(clarity) as Quadrant[]) clarity[q] = clamp(clarity[q]);
  return { clarity, highlights, confirmed: [...confirmed], questioned };
}

/** Everything clear: used for the finish reveal. */
export const CLEAR_MAP: Record<Quadrant, number> = { aptitude: 1, passion: 1, attitude: 1, opportunity: 1 };
