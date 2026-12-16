import { getPilotStore } from "@/services/pilot/server/store";
import { clientKey, participantFrom } from "@/services/pilot/server/auth";
import { feedbackLimiter } from "@/services/pilot/server/limits";
import { FeedbackRequestSchema, validateFeedback } from "@/services/pilot/schema";
import { readJson, reply, sameOrigin } from "../http";

/**
 * Pilot feedback (rating and/or short answers). Anyone may send it:
 * - pilot participants: linked to their participant row and current session (from the httpOnly cookie);
 * - everyone else ("Continue privately"): stored with no participant or session, so nothing identifies them.
 * Lives under /api/pilot because that's the only path the participant cookie is sent to.
 */
export async function POST(request: Request) {
  const store = await getPilotStore();
  if (!store) return reply("unavailable", 503);
  if (!sameOrigin(request)) return reply("invalid", 403);
  const body = await readJson(request, 20_000);
  if (!body.ok) return reply("invalid", body.code);
  const parsed = FeedbackRequestSchema.safeParse(body.value);
  if (!parsed.success) return reply("invalid", 400);
  const v = validateFeedback(parsed.data);
  if (!v.ok) return reply("invalid", 400, { errors: v.errors });

  try {
    const p = await participantFrom(request, store);
    if (!feedbackLimiter.allow(p ? `p:${p.id}` : `ip:${clientKey(request)}`)) return reply("rateLimited", 429);
    await store.addFeedback(v.feedback, p?.id);
    return reply("ok", 200, { linked: Boolean(p) });
  } catch (e) {
    console.error("[pilot] feedback failed:", (e as Error)?.name);
    return reply("error", 500);
  }
}
