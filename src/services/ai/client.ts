import { briefKey, type AIBrief } from "@/domain";
import { AI_PROMPT_VERSION, type AIInsights, type AIInsightsResponse } from "./schema";
import { sanitizeInsights } from "./validate";

/**
 * Browser side of the AI layer: one request per profile version, cached in
 * localStorage. Any failure resolves to `null` → the UI keeps the standard copy.
 */

const PREFIX = "element-compass:ai:";
const MAX_ENTRIES = 6;
const CLIENT_TIMEOUT_MS = 30_000;

type StorageLike = Pick<Storage, "getItem" | "setItem" | "removeItem" | "key" | "length">;

const storage = (): StorageLike | null => {
  try {
    return typeof window !== "undefined" ? window.localStorage : null;
  } catch {
    return null;
  }
};

export function insightsCacheKey(brief: AIBrief): string {
  return briefKey(brief, AI_PROMPT_VERSION);
}

interface CacheEntry {
  savedAt: number;
  insights: AIInsights;
}

export function readCachedInsights(brief: AIBrief, store: StorageLike | null = storage()): AIInsights | null {
  if (!store) return null;
  try {
    const raw = store.getItem(PREFIX + insightsCacheKey(brief));
    if (!raw) return null;
    const entry = JSON.parse(raw) as CacheEntry;
    // Re-validate: the cache lives in the browser and could have been edited.
    return sanitizeInsights(entry.insights, brief);
  } catch {
    return null;
  }
}

export function writeCachedInsights(brief: AIBrief, insights: AIInsights, store: StorageLike | null = storage()) {
  if (!store) return;
  try {
    store.setItem(PREFIX + insightsCacheKey(brief), JSON.stringify({ savedAt: Date.now(), insights } satisfies CacheEntry));
    // Keep only the most recent entries.
    const entries: { key: string; savedAt: number }[] = [];
    for (let i = 0; i < store.length; i++) {
      const key = store.key(i);
      if (!key?.startsWith(PREFIX)) continue;
      try {
        entries.push({ key, savedAt: (JSON.parse(store.getItem(key) ?? "{}") as CacheEntry).savedAt ?? 0 });
      } catch {
        entries.push({ key, savedAt: 0 });
      }
    }
    entries
      .sort((a, b) => b.savedAt - a.savedAt)
      .slice(MAX_ENTRIES)
      .forEach((e) => store.removeItem(e.key));
  } catch {
    /* storage full or blocked: the result just isn't cached */
  }
}

export function clearCachedInsights(store: StorageLike | null = storage()) {
  if (!store) return;
  const keys: string[] = [];
  for (let i = 0; i < store.length; i++) {
    const k = store.key(i);
    if (k?.startsWith(PREFIX)) keys.push(k);
  }
  keys.forEach((k) => store.removeItem(k));
}

/** Calls the server route. Returns validated insights, or null for any kind of failure. */
export async function requestInsights(
  brief: AIBrief,
  fetchImpl: typeof fetch = fetch,
  store: StorageLike | null = storage(),
): Promise<AIInsights | null> {
  const cached = readCachedInsights(brief, store);
  if (cached) return cached;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), CLIENT_TIMEOUT_MS);
  try {
    const res = await fetchImpl("/api/ai/insights", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(brief),
      signal: controller.signal,
    });
    const body = (await res.json()) as AIInsightsResponse;
    if (body.status !== "ok" || body.promptVersion !== AI_PROMPT_VERSION) return null;
    const insights = sanitizeInsights(body.insights, brief);
    if (insights) writeCachedInsights(brief, insights, store);
    return insights;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

let enabledPromise: Promise<boolean> | null = null;

/** Whether AI is configured on this server (memoized per page load). */
export function fetchAIEnabled(): Promise<boolean> {
  enabledPromise ??= fetch("/api/ai/insights")
    .then((r) => r.json() as Promise<{ enabled?: boolean }>)
    .then((b) => b.enabled === true)
    .catch(() => false);
  return enabledPromise;
}
