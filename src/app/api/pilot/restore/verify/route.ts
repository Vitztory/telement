import { z } from "zod";
import { getPilotStore } from "@/services/pilot/server/store";
import { clientKey, hashToken, newToken, setPilotCookie } from "@/services/pilot/server/auth";
import { restoreVerifyLimiter } from "@/services/pilot/server/limits";
import { readJson, reply, sameOrigin } from "../../http";

const VerifySchema = z.object({ token: z.string().min(20).max(100).regex(/^[A-Za-z0-9_-]+$/) }).strict();

/**
 * Uses a sign-in link: the token must be unused and less than 15 minutes old. This device then gets its own
 * random cookie token (only its hash is stored, in device_tokens); the device that joined keeps working.
 * POST only, after a button press, so email link scanners that open the page can't use the link up.
 */
export async function POST(request: Request) {
  const store = await getPilotStore();
  if (!store) return reply("unavailable", 503);
  if (!sameOrigin(request)) return reply("invalid", 403);
  if (!restoreVerifyLimiter.allow(clientKey(request))) return reply("rateLimited", 429);
  const body = await readJson(request, 500);
  if (!body.ok) return reply("invalid", body.code);
  const parsed = VerifySchema.safeParse(body.value);
  if (!parsed.success) return reply("invalid", 400);

  try {
    const participantId = await store.consumeRestoreToken(hashToken(parsed.data.token));
    if (!participantId) return reply("invalid", 400, { reason: "expired" });
    const token = newToken();
    await store.addDeviceToken(participantId, hashToken(token));
    const res = reply("ok", 200);
    setPilotCookie(res, request, token);
    return res;
  } catch (e) {
    console.error("[pilot] restore verify failed:", (e as Error)?.name);
    return reply("error", 500);
  }
}
