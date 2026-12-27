/**
 * Pilot ("join the pilot") settings shared by client and server. Change CONSENT_VERSION whenever
 * the consent wording or what we store changes, so every stored consent can be traced to its text.
 */
export const CONSENT_VERSION = "2026-12-20.2";
/** The date part of CONSENT_VERSION ("Last updated" on /privacy). */
export const CONSENT_DATE = CONSENT_VERSION.slice(0, 10);
/**
 * Advisor chats are stored on the server only for participants who accepted a consent text that covers them
 * (this version or later; versions compare as strings, "YYYY-MM-DD" with an optional ".N").
 */
export const ADVISOR_STORAGE_SINCE = "2026-12-20.2";
export const canStoreAdvisorChats = (consentVersion: string) => consentVersion >= ADVISOR_STORAGE_SINCE;
/** One-time sign-in links ("restore on another device") expire after this many minutes. */
export const RESTORE_TOKEN_MINUTES = 15;
/** "Start a new chat" at most this many times a day per participant, so the 6-message limit can't be dodged. */
export const ADVISOR_NEW_CHATS_PER_DAY = 5;
/** Pilot data is deleted automatically after this many days (the privacy page says "12 months"). */
export const RETENTION_DAYS = 365;
/** Server storage is for adults only; younger people use the app privately in their browser. */
export const MIN_PILOT_AGE = 18;
export const MAX_AGE = 99;
/** httpOnly cookie that identifies a pilot participant (holds a random token; only its hash is stored). */
export const PILOT_COOKIE = "ec_pilot";
export const ADMIN_COOKIE = "ec_admin";
/**
 * The public site. When a request comes in on it or a subdomain (telement.me, www.telement.me), the admin cookie is
 * set for the whole site, so signing in on one host also counts on the other. Anywhere else (localhost, previews)
 * the cookie stays on the exact host.
 */
export const SITE_DOMAIN = "telement.me";
export const SYNC_MAX_BYTES = 64_000;
export const SYNC_MAX_EVENTS = 200;
/** Pilot feedback: per text field, after trimming. */
export const FEEDBACK_MAX_CHARS = 2000;
/** The quick rating uses the same scale as the hunch reactions. */
export const FEEDBACK_RATINGS = ["spotOn", "close", "notMe"] as const;
export type FeedbackRating = (typeof FEEDBACK_RATINGS)[number];
export const FEEDBACK_TEXT_FIELDS = ["whatWorked", "whatMissed", "oneChange", "freeNote"] as const;
export type FeedbackTextField = (typeof FEEDBACK_TEXT_FIELDS)[number];
