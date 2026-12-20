/**
 * Pilot ("join the pilot") settings shared by client and server. Change CONSENT_VERSION whenever
 * the consent wording or what we store changes, so every stored consent can be traced to its text.
 */
export const CONSENT_VERSION = "2026-12-20";
/**
 * Saving the advisor chat on the server needs its own yes, asked once inside the chat, of every pilot
 * participant (including those who joined before chats could be saved). Change this when the wording
 * of that question or what it covers changes: a yes to an older version is asked again; a no is never asked again.
 * Kept apart from CONSENT_VERSION on purpose: changing that one makes joined browsers join again as new participants.
 */
export const ADVISOR_CONSENT_VERSION = "2026-12-20";
/** Pilot data is deleted automatically after this many days (the privacy page says "12 months"). */
export const RETENTION_DAYS = 365;
/** Magic-link restore: how long a link works (it also works only once). */
export const RESTORE_TOKEN_TTL_MS = 15 * 60 * 1000;
/** Server storage is for adults only; younger people use the app privately in their browser. */
export const MIN_PILOT_AGE = 18;
export const MAX_AGE = 99;
/** httpOnly cookie that identifies a pilot participant (holds a random token; only its hash is stored). */
export const PILOT_COOKIE = "ec_pilot";
export const ADMIN_COOKIE = "ec_admin";
export const SYNC_MAX_BYTES = 64_000;
export const SYNC_MAX_EVENTS = 200;
/** Pilot feedback: per text field, after trimming. */
export const FEEDBACK_MAX_CHARS = 2000;
/** The quick rating uses the same scale as the hunch reactions. */
export const FEEDBACK_RATINGS = ["spotOn", "close", "notMe"] as const;
export type FeedbackRating = (typeof FEEDBACK_RATINGS)[number];
export const FEEDBACK_TEXT_FIELDS = ["whatWorked", "whatMissed", "oneChange", "freeNote"] as const;
export type FeedbackTextField = (typeof FEEDBACK_TEXT_FIELDS)[number];
