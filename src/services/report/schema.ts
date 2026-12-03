import { z } from "zod";
import { CLUSTERS, DIMENSIONS, EXPERIMENTS, QUESTIONS, REGION_IDS } from "@/content";
import { routing } from "@/i18n/routing";

/** Strict whitelist schema for the report payload and the send request. No free text is accepted. */

export const REPORT_MAX_BYTES = 6_000;

const DIM = z.enum(DIMENSIONS.map((d) => d.id) as [string, ...string[]]);
const CLUSTER = z.enum(CLUSTERS.map((c) => c.id) as [string, ...string[]]);
const EXPERIMENT = z.enum(EXPERIMENTS.map((e) => e.id) as [string, ...string[]]);
const BELIEF = z.enum(
  QUESTIONS.flatMap((q) => (q.kind === "belief" && q.limitingBeliefId ? [q.limitingBeliefId] : [])) as [string, ...string[]],
);
const LEVEL = z.enum(["hint", "emerging", "clearer"]);
const DEMAND = z.enum(["steady", "growing", "highDemand", "shifting"]);

export const ReportPayloadSchema = z
  .object({
    v: z.literal(1),
    locale: z.enum(routing.locales),
    regionId: z.enum(REGION_IDS as [string, ...string[]]),
    topPair: z.object({ aptitude: DIM, passion: DIM }).strict().nullable(),
    aptitudes: z.array(z.object({ dimension: DIM, level: LEVEL }).strict()).max(3),
    passions: z.array(z.object({ dimension: DIM, level: LEVEL }).strict()).max(3),
    enablers: z.array(DIM).max(4),
    growthEdges: z.array(DIM).max(4),
    worthTesting: z.array(DIM).max(3),
    limitingBeliefs: z.array(BELIEF).max(3),
    context: z
      .object({
        stage: z.enum(["school", "gapOrService", "studying", "working"]).optional(),
        location: z.enum(["israel", "elsewhere", "undecided"]).optional(),
        timePerWeek: z.enum(["low", "medium", "high"]).optional(),
        budget: z.enum(["free", "small", "flexible"]).optional(),
        learningFormat: z.enum(["online", "inPerson", "mixed"]).optional(),
      })
      .strict(),
    core: z
      .array(z.object({ clusterId: CLUSTER, reasons: z.array(DIM).max(3), demand: DEMAND.optional(), experimentId: EXPERIMENT.optional() }).strict())
      .max(3),
    adjacent: z.array(z.object({ clusterId: CLUSTER, bridge: z.tuple([DIM, DIM]).optional(), demand: DEMAND.optional() }).strict()).max(3),
  })
  .strict();

/**
 * One plain address only: no display names, lists, spaces, line breaks or angle
 * brackets (blocks header injection and multi-recipient abuse).
 */
export function isValidEmail(value: unknown): value is string {
  if (typeof value !== "string") return false;
  // Line breaks / control characters are never valid, even at the edges (header-injection guard).
  if (/[\r\n\t\0]/.test(value)) return false;
  const v = value.trim();
  if (v.length < 6 || v.length > 254) return false;
  if (/[\s,;<>"'()\\]/.test(v)) return false;
  return /^[A-Za-z0-9.!#$%&*+/=?^_`{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$/.test(v);
}

export const SendReportRequestSchema = z
  .object({
    email: z.string().max(254),
    /** Honeypot: hidden from people, often filled by bots. Must stay empty. */
    website: z.string().max(200).optional(),
    report: ReportPayloadSchema,
  })
  .strict();

export type SendReportStatus = "sent" | "invalid" | "rateLimited" | "unavailable" | "error";
export type SendReportResponse = { status: SendReportStatus };
