import { NextResponse } from "next/server";
import { getPilotStore } from "@/services/pilot/server/store";
import { participantFrom } from "@/services/pilot/server/auth";
import { advisorNewChatLimiter } from "@/services/pilot/server/limits";
import { canStoreAdvisorChats } from "@/services/pilot/constants";
import { readJson, sameOrigin } from "../../http";

/**
 * The saved advisor chat, for pilot participants whose consent covers chats.
 * GET: the active conversation (or null). POST {action: "new"}: archive it, so the next message starts a new one.
 * Everyone else gets `stored: false`; their chat lives only in their browser.
 */
const json = (body: Record<string, unknown>, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

async function who(request: Request) {
  const store = await getPilotStore();
  const p = store ? await participantFrom(request, store) : null;
  return store && p && canStoreAdvisorChats(p.consentVersion) ? { store, p } : null;
}

export async function GET(request: Request) {
  try {
    const w = await who(request);
    if (!w) return json({ status: "ok", stored: false, conversation: null });
    const c = await w.store.activeConversation(w.p.id);
    return json({
      status: "ok",
      stored: true,
      conversation: c && { id: c.id, turnCount: c.turnCount, suggestedExperimentId: c.suggestedExperimentId, updatedAt: c.updatedAt.toISOString(), messages: c.messages },
    });
  } catch (e) {
    console.error("[advisor] load failed:", (e as Error)?.name);
    return json({ status: "error" }, 500);
  }
}

export async function POST(request: Request) {
  if (!sameOrigin(request)) return json({ status: "invalid" }, 403);
  const body = await readJson(request, 200);
  if (!body.ok || (body.value as { action?: unknown })?.action !== "new") return json({ status: "invalid" }, 400);
  try {
    const w = await who(request);
    if (!w) return json({ status: "ok", stored: false });
    if (!advisorNewChatLimiter.allow(w.p.id)) return json({ status: "rateLimited" }, 429);
    await w.store.archiveActiveConversation(w.p.id);
    return json({ status: "ok", stored: true });
  } catch (e) {
    console.error("[advisor] new chat failed:", (e as Error)?.name);
    return json({ status: "error" }, 500);
  }
}
