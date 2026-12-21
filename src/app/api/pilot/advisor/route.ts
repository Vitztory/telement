import { NextResponse } from "next/server";
import { getPilotStore, type PilotStore, type StoredAdvisorMessage } from "@/services/pilot/server/store";
import { canStoreAdvisorChats } from "@/services/pilot/constants";
import { clientKey, participantFrom } from "@/services/pilot/server/auth";
import { advisorGlobalLimiter, advisorLimiter } from "@/services/pilot/server/limits";
import {
  ADVISOR_MAX_BODY_BYTES,
  ADVISOR_MAX_CHARS,
  ADVISOR_MAX_TURNS,
  ADVISOR_PROMPT_VERSION,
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
 *   reaches it; that is used to rate-limit per participant and to redact their first name.
 * - Chats are saved only for pilot participants whose consent covers them (canStoreAdvisorChats):
 *   the redacted messages (exactly what Gemini received) and the replies. For them the saved
 *   conversation is the history and the turn count, so clearing the browser can't reset the limit.
 *   Everyone else's chat is not stored on our server.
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

  let firstName: string | null = null;
  let key = `ip:${clientKey(request)}`;
  let saver: { store: PilotStore; participantId: string } | null = null;
  let saved: { messages: StoredAdvisorMessage[]; turnCount: number } | null = null;
  try {
    const store = await getPilotStore();
    const p = store ? await participantFrom(request, store) : null;
    if (store && p) {
      key = `p:${p.id}`;
      firstName = p.firstName ?? null;
      if (canStoreAdvisorChats(p.consentVersion)) {
        saver = { store, participantId: p.id };
        const active = await store.activeConversation(p.id);
        if (active?.messages.length) saved = { messages: active.messages, turnCount: active.turnCount };
      }
    }
  } catch (e) {
    // The pilot database is optional here: without it the chat still works (keyed by IP, not saved).
    console.error("[advisor] participant lookup failed:", (e as Error)?.name);
  }

  // A saved conversation is the source of truth: its messages plus the new one, never history sent by the browser.
  const latest = messages[messages.length - 1];
  const history: AdvisorMessage[] = saved ? [...saved.messages.map(({ role, text }) => ({ role, text })), latest] : messages;
  const turns = saved ? saved.turnCount + 1 : userTurns(messages);
  if (turns > ADVISOR_MAX_TURNS) return json("turnLimit", 400, { turnsLeft: 0 });
  const turnsLeft = ADVISOR_MAX_TURNS - turns;
  if (!advisorLimiter.allow(key) || !advisorGlobalLimiter.allow("__all__")) return json("rateLimited", 429);

  const safe = history.map((m) => ({ ...m, text: redactPII(m.text, [firstName]) }));
  const config = readGeminiConfig();
  let out: { reply: string; experimentId: string | null } | null = null;
  let status: "ok" | "fallback" = "fallback";
  if (config) {
    const allowed = allowedExperimentIds(context);
    const result = await generateWithGemini(
      { system: ADVISOR_SYSTEM_PROMPT, turns: toGeminiTurns(await buildContextMessage(context, locale), safe), experimentIds: allowed },
      config,
    );
    out = result.kind === "ok" ? parseModelReply(result.text, allowed) : null;
    if (out) status = "ok";
  }
  out ??= await fallbackReply(context, locale);

  let conversationId: string | undefined;
  if (saver) {
    try {
      // New conversation: everything so far (the opening and the first message). Existing one: just the new message.
      const toAdd: StoredAdvisorMessage[] = (saved ? safe.slice(-1) : safe).map((m) => ({ role: m.role, text: m.text, experimentId: null }));
      toAdd.push({ role: "advisor", text: out.reply, experimentId: out.experimentId });
      conversationId = await saver.store.appendAdvisorExchange({
        participantId: saver.participantId,
        locale,
        promptVersion: ADVISOR_PROMPT_VERSION,
        messages: toAdd,
        turnCount: turns,
        suggestedExperimentId: out.experimentId,
      });
    } catch (e) {
      // Saving is best effort: the person still gets the reply.
      console.error("[advisor] save failed:", (e as Error)?.name);
    }
  }
  return json(status, 200, { reply: out.reply, experimentId: out.experimentId, turnsLeft, stored: Boolean(conversationId), ...(conversationId ? { conversationId } : {}) });
}
