import { getPilotStore } from "@/services/pilot/server/store";
import { participantFrom } from "@/services/pilot/server/auth";
import { advisorConsentLimiter } from "@/services/pilot/server/limits";
import { ADVISOR_CONSENT_VERSION } from "@/services/pilot/constants";
import { AdvisorConsentRequestSchema } from "@/services/pilot/schema";
import { readJson, reply, sameOrigin } from "../../http";

/**
 * "Save the advisor chat?" for pilot participants, asked once inside the chat.
 * GET: { status: "ok", consent: "pending" | "accepted" | "declined", version }.
 * POST { accept, version }: records the answer. Either answer is kept, so the question is not asked again.
 * Nothing about the chat itself is stored here.
 */
export async function GET(request: Request) {
  const store = await getPilotStore();
  if (!store) return reply("unavailable", 503);
  try {
    const p = await participantFrom(request, store);
    if (!p) return reply("unauthorized", 401);
    return reply("ok", 200, { consent: store.advisorConsentStatus(p, ADVISOR_CONSENT_VERSION), version: ADVISOR_CONSENT_VERSION });
  } catch (e) {
    console.error("[pilot] advisor consent read failed:", (e as Error)?.name);
    return reply("error", 500);
  }
}

export async function POST(request: Request) {
  const store = await getPilotStore();
  if (!store) return reply("unavailable", 503);
  if (!sameOrigin(request)) return reply("invalid", 403);
  const body = await readJson(request, 500);
  if (!body.ok) return reply("invalid", body.code);
  const parsed = AdvisorConsentRequestSchema.safeParse(body.value);
  if (!parsed.success) return reply("invalid", 400);
  try {
    const p = await participantFrom(request, store);
    if (!p) return reply("unauthorized", 401);
    if (!advisorConsentLimiter.allow(p.id)) return reply("rateLimited", 429);
    await store.setAdvisorConsent(p.id, parsed.data.accept, parsed.data.version);
    return reply("ok", 200, { consent: parsed.data.accept ? "accepted" : "declined", version: ADVISOR_CONSENT_VERSION });
  } catch (e) {
    console.error("[pilot] advisor consent write failed:", (e as Error)?.name);
    return reply("error", 500);
  }
}
