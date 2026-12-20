import { z } from "zod";
import { QUESTIONS, REGION_IDS } from "@/content";
import { isValidEmail } from "@/services/report/schema";
import { AnswerSchema, TimedJourneyEventSchema } from "./events";
import { ADVISOR_CONSENT_VERSION, CONSENT_VERSION, FEEDBACK_MAX_CHARS, FEEDBACK_RATINGS, FEEDBACK_TEXT_FIELDS, MAX_AGE, MIN_PILOT_AGE, SYNC_MAX_EVENTS, type FeedbackRating } from "./constants";

/** Request schemas for /api/pilot/*. Strict: unknown fields are rejected. */

const byId = new Map(QUESTIONS.map((q) => [q.id, q]));

/** Answers keyed by question ID; each answer must fit its question (kind and option IDs). */
export const AnswersSchema = z
  .record(z.string().max(40), AnswerSchema)
  .refine((answers) => Object.keys(answers).length <= QUESTIONS.length, "tooMany")
  .refine(
    (answers) =>
      Object.entries(answers).every(([id, a]) => {
        const q = byId.get(id);
        if (!q) return false;
        if (q.kind !== a.kind) return false;
        if (a.kind === "single" || a.kind === "context") return "options" in q && q.options.some((o) => o.id === a.optionId);
        if (a.kind === "multi") return q.kind === "multi" && a.optionIds.length <= q.maxSelect && new Set(a.optionIds).size === a.optionIds.length && a.optionIds.every((x) => q.options.some((o) => o.id === x));
        return true;
      }),
    "answerMismatch",
  );

export const JoinRequestSchema = z
  .object({
    consent: z.literal(true),
    adult: z.literal(true),
    consentVersion: z.literal(CONSENT_VERSION),
    locale: z.enum(["en", "he"]),
    regionId: z.enum(REGION_IDS as [string, ...string[]]).optional(),
  })
  .strict();

export const SyncRequestSchema = z
  .object({
    answers: AnswersSchema,
    events: z.array(TimedJourneyEventSchema).max(SYNC_MAX_EVENTS),
    regionId: z.enum(REGION_IDS as [string, ...string[]]).optional(),
  })
  .strict();

const CONTROL = /[\u0000-\u001f\u007f<>]/;

/** First name: any script, 1–60 characters, no markup or control characters. */
export function normalizeName(v: string): string | null {
  const s = v.normalize("NFC").replace(/\s+/g, " ").trim();
  return s.length >= 1 && s.length <= 60 && !CONTROL.test(v) && /\p{L}/u.test(s) ? s : null;
}

/** WhatsApp number: digits with an optional leading +; spaces, dashes, dots and brackets are ignored. */
export function normalizePhone(v: string): string | null {
  if (/[^\d+\s\-().]/.test(v)) return null;
  const s = v.replace(/[\s\-().]/g, "");
  return /^\+?\d{9,15}$/.test(s) ? s : null;
}

export const ContactRequestSchema = z
  .object({
    firstName: z.string().max(80),
    phone: z.string().max(40).optional().default(""),
    email: z.string().max(254).optional().default(""),
    age: z.number().int().min(0).max(MAX_AGE),
  })
  .strict();

export type ContactInput = { firstName: string; phone: string | null; email: string | null; age: number };

export type ContactResult = { ok: true; contact: ContactInput } | { ok: false; errors: ("firstName" | "phone" | "email" | "reach" | "age")[] };

/** Validates and normalizes contact details. Age below 18 is reported separately (`underage`), not as an error. */
export function validateContact(input: z.infer<typeof ContactRequestSchema>): ContactResult {
  const errors: ("firstName" | "phone" | "email" | "reach" | "age")[] = [];
  const firstName = normalizeName(input.firstName);
  if (!firstName) errors.push("firstName");
  const phoneRaw = input.phone.trim();
  const emailRaw = input.email.trim();
  const phone = phoneRaw ? normalizePhone(phoneRaw) : null;
  const email = emailRaw ? (isValidEmail(emailRaw) ? emailRaw.toLowerCase() : null) : null;
  if (phoneRaw && !phone) errors.push("phone");
  if (emailRaw && !email) errors.push("email");
  if (!phoneRaw && !emailRaw) errors.push("reach");
  if (input.age < 1) errors.push("age");
  return errors.length ? { ok: false, errors } : { ok: true, contact: { firstName: firstName!, phone, email, age: input.age } };
}

export const isUnderage = (age: number) => age < MIN_PILOT_AGE;

// ---------------------------------------------------------------------------
// Pilot feedback
// ---------------------------------------------------------------------------

/** Raw text is capped generously here; the real 2,000-character limit applies after cleaning. */
const FeedbackText = z.string().max(FEEDBACK_MAX_CHARS * 2).optional().default("");

export const FeedbackRequestSchema = z
  .object({
    locale: z.enum(["en", "he"]),
    clarityRating: z.enum(FEEDBACK_RATINGS).nullable().optional().default(null),
    whatWorked: FeedbackText,
    whatMissed: FeedbackText,
    oneChange: FeedbackText,
    freeNote: FeedbackText,
  })
  .strict();

export type FeedbackInput = {
  locale: "en" | "he";
  clarityRating: FeedbackRating | null;
  whatWorked: string | null;
  whatMissed: string | null;
  oneChange: string | null;
  freeNote: string | null;
};
export type FeedbackError = "empty" | "tooLong";

/** Cleans free text: NFC, no control characters (line breaks kept), trimmed, at most two blank lines in a row. Empty → null. */
export function cleanFeedbackText(v: string): string | null {
  const s = v
    .normalize("NFC")
    .replace(/\r\n?/g, "\n")
    .replace(/[\u0000-\u0008\u000b-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, "")
    .replace(/\t/g, " ")
    .replace(/[ \u00a0]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return s ? s : null;
}

/** At least a rating or one non-empty text field; every text field at most 2,000 characters after cleaning. */
export function validateFeedback(input: z.infer<typeof FeedbackRequestSchema>): { ok: true; feedback: FeedbackInput } | { ok: false; errors: FeedbackError[] } {
  const texts = Object.fromEntries(FEEDBACK_TEXT_FIELDS.map((f) => [f, cleanFeedbackText(input[f])])) as Record<(typeof FEEDBACK_TEXT_FIELDS)[number], string | null>;
  if (Object.values(texts).some((t) => t !== null && t.length > FEEDBACK_MAX_CHARS)) return { ok: false, errors: ["tooLong"] };
  if (!input.clarityRating && Object.values(texts).every((t) => t === null)) return { ok: false, errors: ["empty"] };
  return { ok: true, feedback: { locale: input.locale, clarityRating: input.clarityRating ?? null, ...texts } };
}

export type PilotStatusResponse = { enabled: boolean; joined: boolean; contact: boolean };
/** "Send me a link": the address typed on the new device, and the language for the email. */
export const RestoreRequestSchema = z.object({ email: z.string().max(254), locale: z.enum(["en", "he"]) }).strict();
/** The token from the link's #t= fragment (base64url, as made by newToken). */
export const RestoreVerifySchema = z.object({ t: z.string().regex(/^[A-Za-z0-9_-]{32,100}$/) }).strict();

/** What a restored device gets back: the latest server copy of this participant's own data (IDs and ratings only). */
export type RestoreSnapshot = {
  answers: Record<string, unknown>;
  regionId: string | null;
  experiments: { experimentId: string; clusterId: string; status: "active" | "completed" | "dropped"; startedAt: string }[];
  checkIns: { id: string; experimentId: string; createdAt: string; energy: number; ease: number; wantMore: number }[];
  hypotheses: { checkpoint: string; id: string; reaction: "spotOn" | "close" | "notMe" }[];
  beat: "done" | "later" | "skipped" | null;
  contact: boolean;
};

/** The participant's answer to "save the advisor chat?". Exactly this version can be accepted. */
export const AdvisorConsentRequestSchema = z.object({ accept: z.boolean(), version: z.literal(ADVISOR_CONSENT_VERSION) }).strict();
/** pending: not asked yet, or said yes to an older wording; declined: never asked again. */
export type AdvisorConsentStatus = "pending" | "accepted" | "declined";

export type PilotWriteStatus = "ok" | "invalid" | "unauthorized" | "rateLimited" | "unavailable" | "underage" | "error";
