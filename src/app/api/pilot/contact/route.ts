import { getPilotStore } from "@/services/pilot/server/store";
import { clearPilotCookie, participantFrom } from "@/services/pilot/server/auth";
import { contactLimiter } from "@/services/pilot/server/limits";
import { ContactRequestSchema, isUnderage, validateContact } from "@/services/pilot/schema";
import { readJson, reply, sameOrigin } from "../http";

/**
 * Contact details for pilot follow-up: first name, WhatsApp and/or email (at least one), and age.
 * Under 18: everything stored for this participant is deleted and they continue privately.
 */
export async function POST(request: Request) {
  const store = await getPilotStore();
  if (!store) return reply("unavailable", 503);
  if (!sameOrigin(request)) return reply("invalid", 403);
  const body = await readJson(request, 2_000);
  if (!body.ok) return reply("invalid", body.code);
  const parsed = ContactRequestSchema.safeParse(body.value);
  if (!parsed.success) return reply("invalid", 400);

  try {
    const p = await participantFrom(request, store);
    if (!p) return reply("unauthorized", 401);
    if (!contactLimiter.allow(p.id)) return reply("rateLimited", 429);
    if (parsed.data.age > 0 && isUnderage(parsed.data.age)) {
      await store.deleteParticipant(p.id, "underage");
      const res = reply("underage", 200);
      clearPilotCookie(res, request);
      return res;
    }
    const v = validateContact(parsed.data);
    if (!v.ok) return reply("invalid", 400, { errors: v.errors });
    await store.setContact(p.id, v.contact);
    return reply("ok", 200);
  } catch (e) {
    console.error("[pilot] contact failed:", (e as Error)?.name);
    return reply("error", 500);
  }
}
