import "server-only";

/**
 * Minimal in-memory rate limit per client (sliding window).
 * Good enough for a single instance; swap for a shared store (e.g. Redis)
 * when running multiple instances.
 */
const WINDOW_MS = 10 * 60 * 1000;
const MAX_REQUESTS = 8;
const hits = new Map<string, number[]>();

export function allowRequest(clientKey: string, now = Date.now()): boolean {
  const recent = (hits.get(clientKey) ?? []).filter((t) => now - t < WINDOW_MS);
  if (recent.length >= MAX_REQUESTS) {
    hits.set(clientKey, recent);
    return false;
  }
  recent.push(now);
  hits.set(clientKey, recent);
  if (hits.size > 10_000) hits.clear(); // keep memory bounded
  return true;
}

export function resetRateLimit() {
  hits.clear();
}
