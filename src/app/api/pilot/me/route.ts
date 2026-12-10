import { getPilotStore } from "@/services/pilot/server/store";
import { clearPilotCookie, clientKey, participantFrom } from "@/services/pilot/server/auth";
import { deleteLimiter } from "@/services/pilot/server/limits";
import { reply, sameOrigin } from "../http";

/**
 * "Delete my data": removes the participant and everything linked to them, and clears the cookie.
 * `?reason=underage` (the age step) only changes the label in the deletions log.
 */
export async function DELETE(request: Request) {
  const store = await getPilotStore();
  if (!store) return reply("unavailable", 503);
  if (!sameOrigin(request)) return reply("invalid", 403);
  if (!deleteLimiter.allow(clientKey(request))) return reply("rateLimited", 429);
  try {
    const p = await participantFrom(request, store);
    const reason = new URL(request.url).searchParams.get("reason") === "underage" ? "underage" : "user";
    if (p) await store.deleteParticipant(p.id, reason);
    // Nothing on file is also "deleted": the answer is the same, and the cookie is cleared either way.
    const res = reply("ok", 200, { deleted: Boolean(p) });
    clearPilotCookie(res, request);
    return res;
  } catch (e) {
    console.error("[pilot] delete failed:", (e as Error)?.name);
    return reply("error", 500);
  }
}
