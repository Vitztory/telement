import { createHash } from "node:crypto";
import { getPilotStore } from "@/services/pilot/server/store";
import { clientKey, hashToken, newToken } from "@/services/pilot/server/auth";
import { restoreEmailLimiter, restoreIpLimiter } from "@/services/pilot/server/limits";
import { restoreMailConfig, sendRestoreEmailLater } from "@/services/pilot/server/restoreMail";
import { RESTORE_TOKEN_TTL_MS } from "@/services/pilot/constants";
import { RestoreRequestSchema } from "@/services/pilot/schema";
import { readJson, reply, sameOrigin } from "../../http";

/**
 * "Send me a link" (magic-link restore on another device).
 * The answer is the same whether or not the address belongs to a participant, so this can't be used to
 * find out who is in the pilot. If it does, a single-use link token is created (only its hash is stored,
 * valid for RESTORE_TOKEN_TTL_MS) and emailed after the response as APP_URL/<locale>/restore#t=<token>.
 * Limited per IP and per address; neither is stored (the address key is a hash, held in memory only).
 */
export async function POST(request: Request) {
  const store = await getPilotStore();
  const mail = restoreMailConfig();
  if (!store || !mail) return reply("unavailable", 503);
  if (!sameOrigin(request)) return reply("invalid", 403);
  const body = await readJson(request, 1_000);
  if (!body.ok) return reply("invalid", body.code);
  const parsed = RestoreRequestSchema.safeParse(body.value);
  if (!parsed.success) return reply("invalid", 400);
  const email = parsed.data.email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return reply("invalid", 400, { errors: ["email"] });

  const emailKey = createHash("sha256").update(email).digest("hex");
  if (!restoreIpLimiter.allow(clientKey(request)) || !restoreEmailLimiter.allow(emailKey)) return reply("rateLimited", 429);

  try {
    const p = await store.participantForRestoreEmail(email);
    if (p) {
      const token = newToken();
      await store.createRestoreToken(p.id, hashToken(token), RESTORE_TOKEN_TTL_MS);
      sendRestoreEmailLater({ to: email, locale: parsed.data.locale, link: `${mail.appUrl}/${parsed.data.locale}/restore#t=${token}` });
    }
  } catch (e) {
    console.error("[pilot] restore request failed:", (e as Error)?.name);
    // Still the same answer: an error must not reveal that the address was found.
  }
  return reply("ok", 200);
}
