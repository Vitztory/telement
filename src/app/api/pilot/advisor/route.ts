import { NextResponse } from "next/server";
import { getPilotStore } from "@/services/pilot/server/store";
import { clientKey, participantFrom } from "@/services/pilot/server/auth";
import { advisorGlobalLimiter, advisorLimiter } from "@/services/pilot/server/limits";
import {
  ADVISOR_MAX_BODY_BYTES,
  ADVISOR_MAX_CHARS,
  ADVISOR_MAX_TURNS,
  AdvisorRequestSchema,
  cleanAdvisorText,
  redactPII,
  userTurns,
  type AdvisorMessage,
  type AdvisorResponse,
  type AdvisorStatus,
} from "@/services/advisor/schema";
import { generateWithGemini, readGeminiConfig } from "@/services/advisor/server/gemini";
import { ADVISOR_SYSTEM_PROMPT, allowedExperimentIds, buildContextMessage, cleanReply, fallbackReply, parseModelReply, toGeminiTurns } from "@/services/advisor/server/prompt";
import { readJson, sameOrigin } from "../http";

/**
 * Element Advisor chat on the Discover finish screen (optional, 18+).
 *
 * - Open to everyone, pilot or not. Lives under /api/pilot so a pilot participant's cookie
 *   reaches it; that is used only to rate-limit per participant and to redact their first
 *   name from what they type. Nothing about the chat is stored.
 * - Gemini receives IDs-only results (rendered as localized labels) and the chat text, with
 *   anything that looks like an email, phone number or the participant's name replaced.
 * - Without GEMINI_API_KEY, or when Gemini fails, the reply is a built-in fallback that still
 *   points to one small experiment, so the screen never breaks.
 */

const json = (status: AdvisorStatus, code: number, extra: Omit<AdvisorResponse, "status"> = {}) =>
  NextResponse.json({ status, ...extra } satisfies AdvisorResponse, { status: code, headers: { "Cache-Control": "no-store" } });

export async function POST(request: Request) {
  if (!sameOrigin(request)) return json("invalid", 403);
  const body = await readJson(request, ADVISOR_MAX_BODY_BYTES);
  if (!body.ok) return json("invalid", body.code);
  // Unknown fields (e.g. a name or contact details sent by mistake) are dropped here.
  const parsed = AdvisorRequestSchema.safeParse(body.value);
  if (!parsed.success) return json("invalid", 400);
  const { locale, context } = parsed.data;

  const messages: AdvisorMessage[] = [];
  for (const m of parsed.data.messages) {
    const text = m.role === "user" ? cleanAdvisorText(m.text) : cleanReply(m.text);
    if (!text) return json("invalid", 400);
    if (m.role === "user" && text.length > ADVISOR_MAX_CHARS) return json("tooLong", 400);
    messages.push({ role: m.role, text });
  }
  if (messages[messages.length - 1].role !== "user") return json("invalid", 400);
  const turns = userTurns(messages);
  if (turns > ADVISOR_MAX_TURNS) return json("turnLimit", 400, { turnsLeft: 0 });
  const turnsLeft = ADVISOR_MAX_TURNS - turns;

  let firstName: string | null = null;
  let key = `ip:${clientKey(request)}`;
  try {
    const store = await getPilotStore();
    const p = store ? await participantFrom(request, store) : null;
    if (p) {
      key = `p:${p.id}`;
      firstName = p.firstName ?? null;
    }
  } catch (e) {
    // The pilot database is optional here: without it the chat still works, keyed by IP.
    console.error("[advisor] participant lookup failed:", (e as Error)?.name);
  }
  if (!advisorLimiter.allow(key) || !advisorGlobalLimiter.allow("__all__")) return json("rateLimited", 429);

  const config = readGeminiConfig();
  if (!config) return json("fallback", 200, { ...(await fallbackReply(context, locale)), turnsLeft });

  const safe = messages.map((m) => ({ ...m, text: redactPII(m.text, [firstName]) }));
  const allowed = allowedExperimentIds(context);
  const result = await generateWithGemini(
    { system: ADVISOR_SYSTEM_PROMPT, turns: toGeminiTurns(await buildContextMessage(context, locale), safe), experimentIds: allowed },
    config,
  );
  const out = result.kind === "ok" ? parseModelReply(result.text, allowed) : null;
  if (!out) return json("fallback", 200, { ...(await fallbackReply(context, locale)), turnsLeft });
  return json("ok", 200, { reply: out.reply, experimentId: out.experimentId, turnsLeft });
}
