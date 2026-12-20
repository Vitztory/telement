import "server-only";

/**
 * Minimal Gemini client over the REST generateContent API (no SDK dependency).
 *   GEMINI_API_KEY     server-only; without it the advisor answers with a built-in fallback.
 *   GEMINI_MODEL       default "gemini-3.5-flash".
 *   GEMINI_TIMEOUT_MS  default 15000.
 * The key is sent in a header, never in the URL, and is never logged.
 */
export type GeminiConfig = { apiKey: string; model: string; timeoutMs: number };

export function readGeminiConfig(env: Record<string, string | undefined> = process.env): GeminiConfig | null {
  const apiKey = env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  const model = env.GEMINI_MODEL?.trim();
  const timeout = Number(env.GEMINI_TIMEOUT_MS);
  return {
    apiKey,
    model: model && /^[a-z0-9.-]+$/i.test(model) ? model : "gemini-3.5-flash",
    timeoutMs: Number.isFinite(timeout) && timeout >= 2000 ? timeout : 15_000,
  };
}

export type GeminiTurn = { role: "user" | "model"; text: string };
export type GeminiResult = { kind: "ok"; text: string } | { kind: "blocked" } | { kind: "empty" } | { kind: "timeout" } | { kind: "error"; status?: number };

/** Structured output: a short reply plus, optionally, one experiment ID from the given list. */
export function replySchema(experimentIds: string[]) {
  return {
    type: "OBJECT",
    properties: {
      reply: { type: "STRING" },
      experimentId: experimentIds.length ? { type: "STRING", enum: experimentIds, nullable: true } : { type: "STRING", nullable: true },
    },
    required: ["reply"],
    propertyOrdering: ["reply", "experimentId"],
  };
}

export async function generateWithGemini(
  input: { system: string; turns: GeminiTurn[]; experimentIds: string[] },
  config: GeminiConfig,
  fetchImpl: typeof fetch = fetch,
): Promise<GeminiResult> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(config.model)}:generateContent`;
  const body = {
    systemInstruction: { parts: [{ text: input.system }] },
    contents: input.turns.map((t) => ({ role: t.role, parts: [{ text: t.text }] })),
    generationConfig: {
      temperature: 0.7,
      maxOutputTokens: 2048,
      responseMimeType: "application/json",
      responseSchema: replySchema(input.experimentIds),
    },
  };
  try {
    const res = await fetchImpl(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": config.apiKey },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(config.timeoutMs),
    });
    if (!res.ok) {
      // Status only: never the request (it holds the conversation) or the response body.
      console.error(`[advisor] Gemini API error ${res.status}`);
      return { kind: "error", status: res.status };
    }
    const data = (await res.json()) as {
      promptFeedback?: { blockReason?: string };
      candidates?: { finishReason?: string; content?: { parts?: { text?: string; thought?: boolean }[] } }[];
    };
    if (data.promptFeedback?.blockReason) return { kind: "blocked" };
    const cand = data.candidates?.[0];
    if (!cand) return { kind: "empty" };
    if (cand.finishReason && ["SAFETY", "PROHIBITED_CONTENT", "BLOCKLIST", "SPII", "RECITATION"].includes(cand.finishReason)) return { kind: "blocked" };
    const text = (cand.content?.parts ?? [])
      .filter((p) => !p.thought && typeof p.text === "string")
      .map((p) => p.text)
      .join("")
      .trim();
    return text ? { kind: "ok", text } : { kind: "empty" };
  } catch (e) {
    const name = (e as Error)?.name;
    if (name === "TimeoutError" || name === "AbortError") return { kind: "timeout" };
    console.error("[advisor] Gemini request failed:", name ?? "unknown");
    return { kind: "error" };
  }
}
