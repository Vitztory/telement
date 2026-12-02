import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import type { AIBrief } from "@/domain";
import { modelOutputSchema } from "../schema";
import type { AIConfig } from "./config";
import { SYSTEM_PROMPT, buildUserMessage } from "./prompt";

export type ProviderResult =
  | { kind: "ok"; raw: unknown }
  | { kind: "refusal" }
  | { kind: "empty" }
  | { kind: "timeout" }
  | { kind: "error" };

/**
 * Calls Claude with a strict structured-output schema. The result is still
 * untrusted: the route runs `sanitizeInsights` on it before anything is returned.
 */
export async function generateWithClaude(brief: AIBrief, config: AIConfig): Promise<ProviderResult> {
  const client = new Anthropic({ timeout: config.timeoutMs, maxRetries: 1 });
  try {
    const response = await client.beta.messages.parse({
      model: config.model,
      max_tokens: 8000,
      // If the model declines for policy reasons, Anthropic retries on its default fallback model.
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: config.effort, format: betaZodOutputFormat(modelOutputSchema(brief)) },
      system: [{ type: "text", text: SYSTEM_PROMPT, cache_control: { type: "ephemeral" } }],
      messages: [{ role: "user", content: await buildUserMessage(brief) }],
    });
    if (response.stop_reason === "refusal") return { kind: "refusal" };
    if (response.stop_reason === "max_tokens" || !response.parsed_output) return { kind: "empty" };
    return { kind: "ok", raw: response.parsed_output };
  } catch (error) {
    if (error instanceof Anthropic.APIConnectionTimeoutError) return { kind: "timeout" };
    if (error instanceof Anthropic.APIError) {
      // Log status only — never the brief or the response body.
      console.error(`[ai] Anthropic API error ${error.status ?? "?"}`);
      return { kind: "error" };
    }
    console.error("[ai] unexpected error", error instanceof Error ? error.name : "unknown");
    return { kind: "error" };
  }
}
