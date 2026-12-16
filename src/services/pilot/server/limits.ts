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

export function resetPilotLimitsForTests() {
  for (const l of [joinLimiter, syncLimiter, contactLimiter, deleteLimiter, adminLoginLimiter, exportLimiter, feedbackLimiter]) l.reset();
}
