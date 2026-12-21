import { getPilotStore } from "@/services/pilot/server/store";
import { participantFrom } from "@/services/pilot/server/auth";
import { syncLimiter } from "@/services/pilot/server/limits";
import { reply } from "../http";

/** What this device needs to pick up where the participant left off (after a sign-in link). Cookie required. */
export async function GET(request: Request) {
  const store = await getPilotStore();
  if (!store) return reply("unavailable", 503);
  try {
    const p = await participantFrom(request, store);
    if (!p) return reply("unauthorized", 401);
    if (!syncLimiter.allow(p.id)) return reply("rateLimited", 429);
    return reply("ok", 200, { data: await store.restoreData(p.id) });
  } catch (e) {
    console.error("[pilot] restore data failed:", (e as Error)?.name);
    return reply("error", 500);
  }
}
