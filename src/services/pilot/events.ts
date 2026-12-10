import { z } from "zod";
import { CLUSTERS, EXPERIMENTS, QUESTIONS } from "@/content";

/**
 * Journey events: what the app records for pilot participants (and nothing more).
 * Every ID is whitelisted against our own content; there is no free text anywhere.
 */

const questionIds = QUESTIONS.map((q) => q.id) as [string, ...string[]];
const experimentIds = EXPERIMENTS.map((e) => e.id) as [string, ...string[]];
const clusterIds = CLUSTERS.map((c) => c.id) as [string, ...string[]];
const optionIds = [...new Set(QUESTIONS.flatMap((q) => ("options" in q ? q.options.map((o) => o.id) : q.kind === "tradeoff" ? [q.optionA.id, q.optionB.id] : [])))] as [string, ...string[]];
const chapterIds = ["flow", "scenarios", "tradeoffs", "strengths", "mindset"] as const;

const Rating = z.number().int().min(1).max(5);
const HypothesisId = z.string().max(120).regex(/^(pair|aptitude|passion|attitude):[A-Za-z.+]+$/);

export const AnswerSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("single"), optionId: z.enum(optionIds) }).strict(),
  z.object({ kind: z.literal("context"), optionId: z.enum(optionIds) }).strict(),
  z.object({ kind: z.literal("multi"), optionIds: z.array(z.enum(optionIds)).min(1).max(5) }).strict(),
  z.object({ kind: z.literal("energy"), value: Rating }).strict(),
  z.object({ kind: z.literal("belief"), value: Rating }).strict(),
  z.object({ kind: z.literal("tradeoff"), lean: z.number().int().min(-2).max(2) }).strict(),
]);

const EVENT_SHAPES = [
  z.object({ type: z.literal("answer"), questionId: z.enum(questionIds), answer: AnswerSchema.nullable() }),
  z.object({ type: z.literal("swap"), questionId: z.enum(questionIds), in: z.enum(optionIds), out: z.enum(optionIds) }),
  z.object({ type: z.literal("hypothesis"), checkpoint: z.enum(chapterIds), hypothesisId: HypothesisId, reaction: z.enum(["spotOn", "close", "notMe"]).nullable() }),
  z.object({ type: z.literal("beat"), status: z.enum(["done", "later", "skipped"]) }),
  z.object({ type: z.literal("experiment"), action: z.enum(["added", "dropped"]), experimentId: z.enum(experimentIds), clusterId: z.enum(clusterIds) }),
  z.object({ type: z.literal("checkIn"), experimentId: z.enum(experimentIds), energy: Rating, ease: Rating, wantMore: Rating }),
  z.object({ type: z.literal("restart") }),
  z.object({ type: z.literal("finish") }),
  z.object({ type: z.literal("finishCta"), experimentId: z.enum(experimentIds), clusterId: z.enum(clusterIds) }),
] as const;

export const JourneyEventSchema = z.discriminatedUnion(
  "type",
  EVENT_SHAPES.map((o) => o.strict()) as unknown as [(typeof EVENT_SHAPES)[number], ...(typeof EVENT_SHAPES)[number][]],
);

/** The same events with the device time attached; still strict, so no extra field (like a free-text note) gets through. */
export const TimedJourneyEventSchema = z.discriminatedUnion(
  "type",
  EVENT_SHAPES.map((o) => o.extend({ at: z.iso.datetime() }).strict()) as unknown as [z.ZodObject, ...z.ZodObject[]],
);

export type JourneyEvent = z.infer<typeof JourneyEventSchema>;
/** An event plus the moment it happened on the device (the server also records its own time). */
export type TimedJourneyEvent = JourneyEvent & { at: string };
