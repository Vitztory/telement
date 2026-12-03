import "server-only";

/**
 * In-memory sliding-window limiters (single instance). They key on client IP
 * only; recipient email addresses are never stored, not even hashed.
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
/** Global cap protecting the sender's reputation: 50 reports per hour across everyone. */
export const globalLimiter = createRateLimiter({ windowMs: 60 * 60 * 1000, max: 50 });
export const GLOBAL_KEY = "__all__";
