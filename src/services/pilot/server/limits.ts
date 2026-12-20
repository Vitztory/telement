import "server-only";
import { createRateLimiter } from "@/services/report/server/limits";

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
/** Answering "save the advisor chat?": per participant. */
export const advisorConsentLimiter = createRateLimiter({ windowMs: 60 * 60 * 1000, max: 20 });
/** Saving and reading saved advisor chats: per participant. */
export const advisorSaveLimiter = createRateLimiter({ windowMs: 60 * 60 * 1000, max: 120 });
/** Magic-link restore. Requests per IP and per address (keyed by its hash); link confirmations per IP. */
export const restoreIpLimiter = createRateLimiter({ windowMs: 60 * 60 * 1000, max: 10 });
export const restoreEmailLimiter = createRateLimiter({ windowMs: 60 * 60 * 1000, max: 3 });
export const restoreVerifyLimiter = createRateLimiter({ windowMs: 60 * 60 * 1000, max: 20 });
export const advisorGlobalLimiter = createRateLimiter({ windowMs: 60 * 60 * 1000, max: 600 });

export function resetPilotLimitsForTests() {
  for (const l of [joinLimiter, syncLimiter, contactLimiter, deleteLimiter, adminLoginLimiter, exportLimiter, feedbackLimiter, advisorLimiter, advisorGlobalLimiter, advisorConsentLimiter, advisorSaveLimiter, restoreIpLimiter, restoreEmailLimiter, restoreVerifyLimiter]) l.reset();
}
