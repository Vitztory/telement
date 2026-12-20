import { z } from "zod";
import { CLUSTERS, DIMENSIONS, EXPERIMENTS } from "@/content";

/**
 * Shared contract for the Element Advisor chat (safe for client and server).
 *
 * The browser sends the chat so far plus an anonymized summary of the Discover results.
 * Every result is an ID from our own content (no free text), and unknown fields, such as a
 * name, phone or email sent by mistake, are dropped by the schema before anything else runs.
 * The only free text is what the person types, which is cleaned and scrubbed of anything
 * that looks like an email address or phone number before it reaches the model.
 */

/** User messages per conversation. The server refuses a request that holds more. */
export const ADVISOR_MAX_TURNS = 6;
/** Characters per user message, after cleaning. */
export const ADVISOR_MAX_CHARS = 500;
/** Longest advisor reply we keep (and accept back as history). */
export const ADVISOR_REPLY_MAX_CHARS = 900;
export const ADVISOR_MAX_BODY_BYTES = 24_000;
/** Bump when the system prompt or reply shape changes. */
export const ADVISOR_PROMPT_VERSION = "2026-12-20.2";

const DIMENSION_IDS = DIMENSIONS.map((d) => d.id) as [string, ...string[]];
const CLUSTER_IDS = CLUSTERS.map((c) => c.id) as [string, ...string[]];
const EXPERIMENT_IDS = EXPERIMENTS.map((e) => e.id) as [string, ...string[]];

const HunchSchema = z.object({
  id: z.string().max(120).regex(/^(pair|aptitude|passion|attitude):[A-Za-z.+]+$/),
  reaction: z.enum(["spotOn", "close", "notMe"]),
});

/** Anonymized Discover results: IDs only. Unknown keys are stripped (z.object, not strict). */
export const AdvisorContextSchema = z.object({
  topAptitudes: z.array(z.enum(DIMENSION_IDS)).max(3).default([]),
  topPassions: z.array(z.enum(DIMENSION_IDS)).max(3).default([]),
  corePathways: z.array(z.enum(CLUSTER_IDS)).max(3).default([]),
  adjacentPathways: z.array(z.enum(CLUSTER_IDS)).max(3).default([]),
  hunches: z.array(HunchSchema).max(10).default([]),
  selectedExperiments: z.array(z.enum(EXPERIMENT_IDS)).max(6).default([]),
  suggestedExperiments: z.array(z.enum(EXPERIMENT_IDS)).max(4).default([]),
});
export type AdvisorContext = z.infer<typeof AdvisorContextSchema>;

const MessageSchema = z.object({
  role: z.enum(["user", "advisor"]),
  // Raw text is capped generously; the real limits apply after cleaning.
  text: z.string().min(1).max(ADVISOR_REPLY_MAX_CHARS * 2),
});
export type AdvisorMessage = z.infer<typeof MessageSchema>;

export const AdvisorRequestSchema = z.object({
  locale: z.enum(["en", "he"]),
  /** The person confirmed they are 18 or older (the chat is only offered to adults). */
  adult: z.literal(true),
  messages: z.array(MessageSchema).min(1).max(ADVISOR_MAX_TURNS * 2 + 1),
  context: AdvisorContextSchema,
});
export type AdvisorRequest = z.infer<typeof AdvisorRequestSchema>;

export type AdvisorStatus = "ok" | "fallback" | "invalid" | "tooLong" | "turnLimit" | "rateLimited";
export type AdvisorResponse = {
  status: AdvisorStatus;
  /** Present for "ok" and "fallback". */
  reply?: string;
  /** A catalog experiment the reply suggests adopting (always one of the IDs the browser sent). */
  experimentId?: string | null;
  turnsLeft?: number;
};

/** NFC, no control or bidi-override characters (line breaks kept), trimmed, at most one blank line in a row. */
export function cleanAdvisorText(v: string): string {
  return v
    .normalize("NFC")
    .replace(/\r\n?/g, "\n")
    .replace(/[\u0000-\u0008\u000b-\u001f\u007f\u200b\u202a-\u202e\u2066-\u2069\ufeff]/g, "")
    .replace(/\t/g, " ")
    .replace(/[ \u00a0]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

const EMAIL_RE = /[\p{L}\p{N}._%+-]+@[\p{L}\p{N}.-]+\.[\p{L}]{2,}/gu;
/** 9+ digits, optionally with +, spaces, dots, dashes or brackets between them (phone-like). */
const PHONE_RE = /\+?\d(?:[\s().-]*\d){8,}/g;
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Removes personal identifiers from free text before it is sent to the model:
 * anything that looks like an email or phone number, and the given names (e.g. the
 * pilot participant's first name), matched as whole words in any letter case.
 */
export function redactPII(text: string, names: (string | null | undefined)[] = []): string {
  let out = text.replace(EMAIL_RE, "[email]").replace(PHONE_RE, "[phone]");
  for (const name of names) {
    const n = name?.trim();
    if (!n || n.length < 2) continue;
    // Hebrew words take up to two one-letter prefixes (ו, ה, ש, ל, ב, מ, כ, e.g. "ולדנה"), so allow those before the name.
    out = out.replace(new RegExp(`(^|[^\\p{L}\\p{N}])([והשלבמכ]{0,2})${escapeRe(n)}(?=$|[^\\p{L}\\p{N}])`, "giu"), "$1$2[name]");
  }
  return out;
}

export const userTurns = (messages: Pick<AdvisorMessage, "role">[]) => messages.filter((m) => m.role === "user").length;

// ---------------------------------------------------------------------------
// Saved conversations (pilot participants who said yes to saving; see ADVISOR_CONSENT_VERSION)
// ---------------------------------------------------------------------------

/** One message as saved and returned. Only advisor replies can carry a suggested catalog experiment. */
export type SavedAdvisorMessage = { role: "user" | "advisor"; text: string; experimentId: string | null };
/** The participant's open conversation. `userTurns` counts toward ADVISOR_MAX_TURNS (it carries over on continue). */
export type SavedConversation = { id: string; userTurns: number; messages: SavedAdvisorMessage[] };

export const StartConversationSchema = z.object({ locale: z.enum(["en", "he"]) }).strict();

/** New messages for the open conversation, in order. Raw text is capped generously; real limits apply after cleaning. */
export const SaveMessagesSchema = z
  .object({
    messages: z
      .array(
        z
          .object({
            role: z.enum(["user", "advisor"]),
            text: z.string().min(1).max(ADVISOR_REPLY_MAX_CHARS * 2),
            experimentId: z.enum(EXPERIMENT_IDS).nullable().optional(),
          })
          .strict(),
      )
      .min(1)
      .max(ADVISOR_MAX_TURNS * 2),
  })
  .strict();
