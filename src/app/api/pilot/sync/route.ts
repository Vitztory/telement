import { getPilotStore } from "@/services/pilot/server/store";
import { participantFrom } from "@/services/pilot/server/auth";
import { syncLimiter } from "@/services/pilot/server/limits";
import { SyncRequestSchema } from "@/services/pilot/schema";
import { SYNC_MAX_BYTES } from "@/services/pilot/constants";
import type { AnswerMap } from "@/domain";
import type { TimedJourneyEvent } from "@/services/pilot/events";
import { readJson, reply, sameOrigin } from "../http";

/**
 * GET: this participant's latest server copy (answers, experiments, check-in ratings, hunch reactions,
 * region), for a device that was just restored with a magic link. Only their own, via the cookie.
 */
export async function GET(request: Request) {
  const store = await getPilotStore();
  if (!store) return reply("unavailable", 503);
  try {
    const p = await participantFrom(request, store);
    if (!p) return reply("unauthorized", 401);
    if (!syncLimiter.allow(p.id)) return reply("rateLimited", 429);
    return reply("ok", 200, { snapshot: await store.restoreSnapshot(p.id) });
  } catch (e) {
    console.error("[pilot] snapshot failed:", (e as Error)?.name);
    return reply("error", 500);
  }
}

/** Saves the latest answers (the profile is recomputed here) and new journey events for a participant. */
export async function POST(request: Request) {
  const store = await getPilotStore();
  if (!store) return reply("unavailable", 503);
  if (!sameOrigin(request)) return reply("invalid", 403);
  const body = await readJson(request, SYNC_MAX_BYTES);
  if (!body.ok) return reply("invalid", body.code);
  const parsed = SyncRequestSchema.safeParse(body.value);
  if (!parsed.success) return reply("invalid", 400);

  try {
    const p = await participantFrom(request, store);
    if (!p) return reply("unauthorized", 401);
    if (!syncLimiter.allow(p.id)) return reply("rateLimited", 429);
    await store.applySync(p.id, parsed.data.answers as AnswerMap, parsed.data.events as TimedJourneyEvent[]);
    if (parsed.data.regionId && parsed.data.regionId !== p.regionId) await store.touch(p.id, parsed.data.regionId);
    return reply("ok", 200);
  } catch (e) {
    console.error("[pilot] sync failed:", (e as Error)?.name);
    return reply("error", 500);
  }
}
