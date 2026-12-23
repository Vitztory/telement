import "server-only";

import { createHmac, randomBytes } from "node:crypto";

/**
 * In-memory sliding-window limiters (single instance, lost on every restart or deploy).
 * Recipient addresses are never stored or logged: the per-recipient limiter keys on an
 * HMAC of the address with a random secret that exists only in this process's memory,
 * so the key can't be turned back into the address, and it's forgotten after the window.
 */
export function createRateLimiter({ windowMs, max }: { windowMs: number; max: number }) {
  const hits = new Map<string, number[]>();
  return {
    allow(key: string, now = Date.now()): boolean {
      const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
      if (recent.length >= max) {
        hits.set(key, recent);
        return false;
      }
      recent.push(now);
      hits.set(key, recent);
      if (hits.size > 10_000) hits.clear();
      return true;
    },
    reset() {
      hits.clear();
    },
  };
}

/** 3 reports per IP per 10 minutes. */
export const perIpLimiter = createRateLimiter({ windowMs: 10 * 60 * 1000, max: 3 });
/** 3 reports to the same address per 24 hours, whatever the IP: stops repeated mail to one inbox. */
export const perRecipientLimiter = createRateLimiter({ windowMs: 24 * 60 * 60 * 1000, max: 3 });
const RECIPIENT_SECRET = randomBytes(32);
export const recipientKey = (email: string) => createHmac("sha256", RECIPIENT_SECRET).update(email.trim().toLowerCase()).digest("base64url");
/** Global cap protecting the sender's reputation: 50 reports per hour across everyone. */
export const globalLimiter = createRateLimiter({ windowMs: 60 * 60 * 1000, max: 50 });
export const GLOBAL_KEY = "__all__";
