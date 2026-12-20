import { getPilotStore } from "@/services/pilot/server/store";
import { consentingParticipant } from "@/services/pilot/server/advisorAccess";
import { ADVISOR_MAX_BODY_BYTES, ADVISOR_MAX_CHARS, ADVISOR_MAX_TURNS, SaveMessagesSchema, cleanAdvisorText, redactPII, type SavedAdvisorMessage } from "@/services/advisor/schema";
import { cleanReply } from "@/services/advisor/server/prompt";
import { readJson, reply, sameOrigin } from "../../../../http";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Saves new messages to the participant's open advisor conversation (only with their yes to saving).
 * Every message goes through the same filter as the chat itself: cleaned, then anything that looks like
 * an email, a phone number or the participant's first name is replaced, before it reaches Postgres.
 * The per-conversation cap (ADVISOR_MAX_TURNS user messages) is enforced here too.
 */
export async function POST(request: Request, ctx: RouteContext<"/api/pilot/advisor/conversations/[id]/messages">) {
  const store = await getPilotStore();
  if (!store) return reply("unavailable", 503);
  if (!sameOrigin(request)) return reply("invalid", 403);
  const { id } = await ctx.params;
  if (!UUID.test(id)) return reply("invalid", 404);
  const body = await readJson(request, ADVISOR_MAX_BODY_BYTES);
  if (!body.ok) return reply("invalid", body.code);
  const parsed = SaveMessagesSchema.safeParse(body.value);
  if (!parsed.success) return reply("invalid", 400);

  try {
    const access = await consentingParticipant(request, store);
    if (!access.ok) return reply(access.status, access.code, access.reason ? { reason: access.reason } : {});
    const names = [access.participant.firstName];

    const clean: SavedAdvisorMessage[] = [];
    for (const m of parsed.data.messages) {
      const text = m.role === "user" ? cleanAdvisorText(m.text) : cleanReply(m.text);
      if (!text || (m.role === "user" && text.length > ADVISOR_MAX_CHARS)) return reply("invalid", 400);
      if (m.role === "user" && m.experimentId) return reply("invalid", 400);
      clean.push({ role: m.role, text: redactPII(text, names), experimentId: m.role === "advisor" ? (m.experimentId ?? null) : null });
    }

    const r = await store.appendMessages(access.participant.id, id, clean, ADVISOR_MAX_TURNS);
    if (r.status === "notFound") return reply("invalid", 404, { reason: "notFound" });
    if (r.status === "turnLimit") return reply("invalid", 409, { reason: "turnLimit" });
    return reply("ok", 200, { userTurns: r.userTurns });
  } catch (e) {
    console.error("[pilot] advisor messages save failed:", (e as Error)?.name);
    return reply("error", 500);
  }
}
