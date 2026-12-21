import "server-only";
import { createRateLimiter } from "@/services/report/server/limits";
import { ADVISOR_NEW_CHATS_PER_DAY } from "../constants";

/** In-memory limits per server instance. Keys are IPs or participant IDs, held in memory only. */
export const joinLimiter = createRateLimiter({ windowMs: 60 * 60 * 1000, max: 5 });
export const syncLimiter = createRateLimiter({ windowMs: 10 * 60 * 1000, max: 120 });
export const contactLimiter = createRateLimiter({ windowMs: 60 * 60 * 1000, max: 10 });
export const deleteLimiter = createRateLimiter({ windowMs: 60 * 60 * 1000, max: 10 });
export const adminLoginLimiter = createRateLimiter({ windowMs: 15 * 60 * 1000, max: 5 });
export const exportLimiter = createRateLimiter({ windowMs: 60 * 60 * 1000, max: 60 });
/** Feedback: per IP (anonymous) or per participant. Generous enough for a real person, tight enough for scripts. */
export const feedbackLimiter = createRateLimiter({ windowMs: 60 * 60 * 1000, max: 8 });

/** Advisor chat: per participant or IP (five full conversations an hour), plus a global cap that protects the API budget. */
export const advisorLimiter = createRateLimiter({ windowMs: 60 * 60 * 1000, max: 30 });
export const advisorGlobalLimiter = createRateLimiter({ windowMs: 60 * 60 * 1000, max: 600 });

/** "Start a new chat": a few a day per participant, so the per-chat message limit can't be dodged. */
export const advisorNewChatLimiter = createRateLimiter({ windowMs: 24 * 60 * 60 * 1000, max: ADVISOR_NEW_CHATS_PER_DAY });
/** Sign-in links: per IP, per email (keyed by an in-memory HMAC, never stored), and a global cap on emails sent. */
export const restoreRequestLimiter = createRateLimiter({ windowMs: 60 * 60 * 1000, max: 5 });
export const restoreEmailLimiter = createRateLimiter({ windowMs: 60 * 60 * 1000, max: 3 });
export const restoreGlobalLimiter = createRateLimiter({ windowMs: 60 * 60 * 1000, max: 100 });
export const restoreVerifyLimiter = createRateLimiter({ windowMs: 60 * 60 * 1000, max: 20 });

export function resetPilotLimitsForTests() {
  for (const l of [joinLimiter, syncLimiter, contactLimiter, deleteLimiter, adminLoginLimiter, exportLimiter, feedbackLimiter, advisorLimiter, advisorGlobalLimiter, advisorNewChatLimiter, restoreRequestLimiter, restoreEmailLimiter, restoreGlobalLimiter, restoreVerifyLimiter]) l.reset();
}
