import "server-only";

/**
 * AI configuration, read from server environment variables at request time.
 *   AI_PROVIDER   "anthropic" to enable; anything else (default) = no AI.
 *   AI_MODEL      default "claude-sonnet-5-5" (e.g. "claude-opus-5-5", "claude-haiku-5-5").
 *   AI_EFFORT     "low" | "medium" | "high" (default "low": short, warm writing; fast).
 *   AI_TIMEOUT_MS default 20000.
 *   ANTHROPIC_API_KEY  read by the Anthropic SDK itself; never sent to the browser.
 */
export type AIEffort = "low" | "medium" | "high";

export interface AIConfig {
  provider: "anthropic" | "none";
  model: string;
  effort: AIEffort;
  timeoutMs: number;
}

export function readAIConfig(env: Record<string, string | undefined> = process.env): AIConfig {
  const effort = env.AI_EFFORT;
  const timeout = Number(env.AI_TIMEOUT_MS);
  return {
    provider: env.AI_PROVIDER === "anthropic" ? "anthropic" : "none",
    model: env.AI_MODEL?.trim() || "claude-sonnet-5-5",
    effort: effort === "medium" || effort === "high" ? effort : "low",
    timeoutMs: Number.isFinite(timeout) && timeout >= 2000 ? timeout : 20_000,
  };
}
