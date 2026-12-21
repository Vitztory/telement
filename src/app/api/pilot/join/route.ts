import { getPilotStore } from "@/services/pilot/server/store";
import { clientKey, hashToken, newToken, participantFrom, setPilotCookie } from "@/services/pilot/server/auth";
import { joinLimiter } from "@/services/pilot/server/limits";
import { JoinRequestSchema } from "@/services/pilot/schema";
import { readJson, reply, sameOrigin } from "../http";

/**
 * Join the pilot (explicit consent + "I'm 18 or older"). Creates a participant and an empty session,
 * and sets a random token in an httpOnly cookie; only the token's hash is stored. No IP is stored.
 * A device that is already a participant (its cookie is known) is asked again only when the consent text
 * changes: then the same participant records the new consent version instead of starting over.
 */
export async function POST(request: Request) {
  const store = await getPilotStore();
  if (!store) return reply("unavailable", 503);
  if (!sameOrigin(request)) return reply("invalid", 403);
  const body = await readJson(request, 2_000);
  if (!body.ok) return reply("invalid", body.code);
  const parsed = JoinRequestSchema.safeParse(body.value);
  if (!parsed.success) return reply("invalid", 400);
  if (!joinLimiter.allow(clientKey(request))) return reply("rateLimited", 429);

  try {
    const existing = await participantFrom(request, store);
    if (existing) {
      await store.updateConsent(existing.id, parsed.data.consentVersion);
      return reply("ok", 200, { reconsented: true, contact: Boolean(existing.contactAt) });
    }
  } catch (e) {
    console.error("[pilot] re-consent failed:", (e as Error)?.name);
    return reply("error", 500);
  }

  const token = newToken();
  try {
    await store.createParticipant({ tokenHash: hashToken(token), locale: parsed.data.locale, regionId: parsed.data.regionId, consentVersion: parsed.data.consentVersion });
  } catch (e) {
    console.error("[pilot] join failed:", (e as Error)?.name);
    return reply("error", 500);
  }
  const res = reply("ok", 200);
  setPilotCookie(res, request, token);
  return res;
}
