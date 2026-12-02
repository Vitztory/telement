import { NextResponse } from "next/server";
import type { AIBrief } from "@/domain";
import { AIBriefSchema, AI_MAX_BRIEF_BYTES, AI_PROMPT_VERSION, type AIInsightsResponse } from "@/services/ai/schema";
import { sanitizeInsights } from "@/services/ai/validate";
import { readAIConfig } from "@/services/ai/server/config";
import { allowRequest } from "@/services/ai/server/rateLimit";
import { generateWithClaude } from "@/services/ai/server/anthropicProvider";

/**
 * AI insights endpoint. The API key and SDK live only here (server).
 * Every failure path returns `{ status: "fallback" }` so the UI keeps the
 * deterministic copy and never breaks.
 */

const json = (body: AIInsightsResponse | { enabled: boolean }, status = 200) =>
  NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

/** Lets the UI know whether AI personalization is configured on this server. */
export async function GET() {
  return json({ enabled: readAIConfig().provider !== "none" });
}

export async function POST(request: Request) {
  const config = readAIConfig();
  if (config.provider === "none") return json({ status: "fallback", reason: "disabled" });

  const text = await request.text();
  if (text.length > AI_MAX_BRIEF_BYTES) return json({ status: "fallback", reason: "invalidInput" }, 413);

  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return json({ status: "fallback", reason: "invalidInput" }, 400);
  }
  const result = AIBriefSchema.safeParse(parsed);
  if (!result.success) return json({ status: "fallback", reason: "invalidInput" }, 400);
  const brief = result.data as AIBrief;

  const client = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || request.headers.get("x-real-ip") || "local";
  if (!allowRequest(client)) return json({ status: "fallback", reason: "rateLimited" }, 429);

  const out = await generateWithClaude(brief, config);
  if (out.kind !== "ok") return json({ status: "fallback", reason: out.kind });

  const insights = sanitizeInsights(out.raw, brief);
  if (!insights) return json({ status: "fallback", reason: "empty" });
  return json({ status: "ok", promptVersion: AI_PROMPT_VERSION, insights });
}
