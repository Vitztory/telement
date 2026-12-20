import { getPilotStore } from "@/services/pilot/server/store";
import { consentingParticipant } from "@/services/pilot/server/advisorAccess";
import { StartConversationSchema } from "@/services/advisor/schema";
import { readJson, reply, sameOrigin } from "../../http";

/**
 * Saved advisor conversations, only for pilot participants who said yes to saving (current wording).
 * GET: { status: "ok", conversation: { id, userTurns, messages } | null }, the open conversation.
 * POST { locale }: "Start a new chat". Archives the open conversation and opens an empty one: { id }.
 * The map, answers and experiments are never touched here.
 */
export async function GET(request: Request) {
  const store = await getPilotStore();
  if (!store) return reply("unavailable", 503);
  try {
    const access = await consentingParticipant(request, store);
    if (!access.ok) return reply(access.status, access.code, access.reason ? { reason: access.reason } : {});
    return reply("ok", 200, { conversation: await store.openConversation(access.participant.id) });
  } catch (e) {
    console.error("[pilot] advisor conversation read failed:", (e as Error)?.name);
    return reply("error", 500);
  }
}

export async function POST(request: Request) {
  const store = await getPilotStore();
  if (!store) return reply("unavailable", 503);
  if (!sameOrigin(request)) return reply("invalid", 403);
  const body = await readJson(request, 500);
  if (!body.ok) return reply("invalid", body.code);
  const parsed = StartConversationSchema.safeParse(body.value);
  if (!parsed.success) return reply("invalid", 400);
  try {
    const access = await consentingParticipant(request, store);
    if (!access.ok) return reply(access.status, access.code, access.reason ? { reason: access.reason } : {});
    return reply("ok", 200, await store.startConversation(access.participant.id, parsed.data.locale));
  } catch (e) {
    console.error("[pilot] advisor conversation start failed:", (e as Error)?.name);
    return reply("error", 500);
  }
}
