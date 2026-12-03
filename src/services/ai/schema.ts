import { z } from "zod";
import type { AIBrief } from "@/domain";
import { CLUSTERS, DIMENSIONS, EXPERIMENTS, MARKET, QUESTIONS, REGION_IDS } from "@/content";
import { routing } from "@/i18n/routing";

/**
 * Shared contracts for the AI layer (safe for client and server).
 *
 * - AIBriefSchema: what the browser may send. Every ID is whitelisted
 *   against our own content, so nothing unexpected can be smuggled in.
 * - AIInsights: what the UI may render. Every item is keyed by an ID the
 *   engine already produced; the AI never adds pathways or experiments.
 */

/** Bump when the prompt or output shape changes: invalidates cached insights. */
export const AI_PROMPT_VERSION = "2026-12-03.1";

/** Max request body size accepted by the API route. */
export const AI_MAX_BRIEF_BYTES = 8_000;

const DIMENSION_IDS = DIMENSIONS.map((d) => d.id) as [string, ...string[]];
const CLUSTER_IDS = CLUSTERS.map((c) => c.id) as [string, ...string[]];
const EXPERIMENT_IDS = EXPERIMENTS.map((e) => e.id) as [string, ...string[]];
const BELIEF_IDS = QUESTIONS.flatMap((q) => (q.kind === "belief" && q.limitingBeliefId ? [q.limitingBeliefId] : []));

/** All valid evidence references ("questionId" or "questionId.optionId"). */
export const VALID_EVIDENCE_REFS = new Set(
  QUESTIONS.flatMap((q) => {
    switch (q.kind) {
      case "single":
      case "multi":
        return q.options.map((o) => `${q.id}.${o.id}`);
      case "tradeoff":
        return [`${q.id}.${q.optionA.id}`, `${q.id}.${q.optionB.id}`];
      case "energy":
      case "belief":
        return [q.id];
      default:
        return [];
    }
  }),
);

const EMERGING_BY_CLUSTER = new Map(MARKET.outlooks.map((o) => [o.clusterId, new Set(o.emerging.map((e) => e.id))]));

const dimension = z.enum(DIMENSION_IDS);
const level = z.enum(["hint", "emerging", "clearer"]);

const pattern = z
  .object({
    dimension,
    level,
    tested: z.boolean(),
    evidence: z.array(z.string().refine((r) => VALID_EVIDENCE_REFS.has(r))).max(3),
  })
  .strict();

export const AIBriefSchema = z
  .object({
    v: z.literal(1),
    locale: z.enum(routing.locales),
    regionId: z.enum(REGION_IDS as [string, ...string[]]),
    aptitudes: z.array(pattern).max(3),
    passions: z.array(pattern).max(3),
    worthTesting: z.array(dimension).max(3),
    enablers: z.array(dimension).max(4),
    growthEdges: z.array(dimension).max(4),
    limitingBeliefs: z.array(z.enum(BELIEF_IDS as [string, ...string[]])).max(BELIEF_IDS.length),
    pathways: z
      .array(
        z
          .object({
            clusterId: z.enum(CLUSTER_IDS),
            group: z.enum(["core", "adjacent"]),
            hybrid: z.boolean(),
            reasons: z.array(dimension).max(3),
            bridge: z.tuple([dimension, dimension]).optional(),
            market: z
              .object({
                demand: z.enum(["steady", "growing", "highDemand", "shifting"]),
                emerging: z.array(z.string()).max(3),
              })
              .strict()
              .optional(),
          })
          .strict()
          // Emerging-track IDs must belong to this pathway's outlook in our content.
          .refine((p) => !p.market || p.market.emerging.every((id) => EMERGING_BY_CLUSTER.get(p.clusterId)?.has(id))),
      )
      .max(6),
    experimentIds: z.array(z.enum(EXPERIMENT_IDS)).max(2),
    context: z
      .object({
        stage: z.enum(["school", "gapOrService", "studying", "working"]).optional(),
        timePerWeek: z.enum(["low", "medium", "high"]).optional(),
        budget: z.enum(["free", "small", "flexible"]).optional(),
        learningFormat: z.enum(["online", "inPerson", "mixed"]).optional(),
      })
      .strict(),
  })
  .strict();

// ---------------------------------------------------------------------------
// Insights (what the UI renders)
// ---------------------------------------------------------------------------

export interface AIInsights {
  narrative: { paragraphs: string[]; beliefNotes: { beliefId: string; text: string }[] } | null;
  bridges: { clusterId: string; text: string }[];
  experimentPrompts: { experimentId: string; intro: string; steps: string[] }[];
}

export type AIFallbackReason = "disabled" | "invalidInput" | "rateLimited" | "timeout" | "refusal" | "error" | "empty";

export type AIInsightsResponse =
  | { status: "ok"; promptVersion: string; insights: AIInsights }
  | { status: "fallback"; reason: AIFallbackReason };

/**
 * The structured-output schema the model must follow, built per request so
 * IDs are restricted to exactly the ones in this brief.
 */
export function modelOutputSchema(brief: AIBrief) {
  const ids = (list: string[]) => z.enum(list as [string, ...string[]]);
  // Fields whose ID list is empty are left out entirely (rather than allowing nothing).
  const narrative = brief.limitingBeliefs.length
    ? z.object({
        paragraphs: z.array(z.string()),
        beliefNotes: z.array(z.object({ beliefId: ids(brief.limitingBeliefs), text: z.string() })),
      })
    : z.object({ paragraphs: z.array(z.string()) });
  const base = {
    narrative,
    bridges: z.array(z.object({ clusterId: ids(brief.pathways.map((p) => p.clusterId)), text: z.string() })),
  };
  return brief.experimentIds.length
    ? z.object({
        ...base,
        experimentPrompts: z.array(
          z.object({ experimentId: ids(brief.experimentIds), intro: z.string(), steps: z.array(z.string()) }),
        ),
      })
    : z.object(base);
}
