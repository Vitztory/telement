import { getPilotStore } from "@/services/pilot/server/store";
import { clientKey, hashToken, newToken, setPilotCookie } from "@/services/pilot/server/auth";
import { restoreVerifyLimiter } from "@/services/pilot/server/limits";
import { RestoreVerifySchema } from "@/services/pilot/schema";
import { readJson, reply, sameOrigin } from "../../http";

/**
 * Confirms a restore link on the device that opened it. Called only when the person presses the confirm
 * button on /restore (a POST), so email link scanners that merely open the link don't use it up.
 * Uses the token once (expired, used or unknown: the same "invalid" answer), signs this device in as a
 * new participant device, and sets the pilot cookie. The browser then reads its data with GET /api/pilot/sync.
 */
export async function POST(request: Request) {
  const store = await getPilotStore();
  if (!store) return reply("unavailable", 503);
  if (!sameOrigin(request)) return reply("invalid", 403);
  const body = await readJson(request, 500);
  if (!body.ok) return reply("invalid", body.code);
  const parsed = RestoreVerifySchema.safeParse(body.value);
  if (!parsed.success) return reply("invalid", 400, { reason: "invalidLink" });
  if (!restoreVerifyLimiter.allow(clientKey(request))) return reply("rateLimited", 429);

  try {
    const participantId = await store.consumeRestoreToken(hashToken(parsed.data.t));
    if (!participantId) return reply("invalid", 400, { reason: "invalidLink" });
    const token = newToken();
    await store.addDevice(participantId, hashToken(token));
    const res = reply("ok", 200);
    setPilotCookie(res, request, token);
    return res;
  } catch (e) {
    console.error("[pilot] restore verify failed:", (e as Error)?.name);
    return reply("error", 500);
  }
}
