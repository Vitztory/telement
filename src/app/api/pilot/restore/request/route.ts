import { z } from "zod";
import { getPilotStore } from "@/services/pilot/server/store";
import { clientKey, hashToken, newToken } from "@/services/pilot/server/auth";
import { restoreEmailLimiter, restoreGlobalLimiter, restoreRequestLimiter } from "@/services/pilot/server/limits";
import { emailRateKey, readRestoreConfig, restoreEmail, restoreLink } from "@/services/pilot/server/restore";
import { sendReportEmail } from "@/services/report/server/sender";
import { isValidEmail } from "@/services/report/schema";
import { RESTORE_TOKEN_MINUTES } from "@/services/pilot/constants";
import { readJson, reply, sameOrigin } from "../../http";

const RequestSchema = z.object({ email: z.string().max(254), locale: z.enum(["en", "he"]) }).strict();

/**
 * "Send me a sign-in link". The answer is the same whether or not the email belongs to a participant,
 * so this can't be used to find out who is in the pilot. The address is used only for the lookup and
 * the one email; it is never logged.
 */
export async function POST(request: Request) {
  const store = await getPilotStore();
  const config = readRestoreConfig();
  if (!store || !config.enabled || !config.appUrl) return reply("unavailable", 503);
  if (!sameOrigin(request)) return reply("invalid", 403);
  const body = await readJson(request, 1_000);
  if (!body.ok) return reply("invalid", body.code);
  const parsed = RequestSchema.safeParse(body.value);
  if (!parsed.success || !isValidEmail(parsed.data.email)) return reply("invalid", 400);
  if (!restoreRequestLimiter.allow(clientKey(request))) return reply("rateLimited", 429);
  const { email, locale } = parsed.data;

  try {
    // Too many links for one address, or for everyone: answer as usual, send nothing.
    if (!restoreEmailLimiter.allow(emailRateKey(email)) || !restoreGlobalLimiter.allow("__all__")) return reply("ok", 200);
    const [participantId] = await store.participantIdsByEmail(email);
    if (participantId) {
      const token = newToken();
      await store.createRestoreToken(participantId, hashToken(token), new Date(Date.now() + RESTORE_TOKEN_MINUTES * 60_000));
      const msg = await restoreEmail(locale, restoreLink(config.appUrl, locale, token));
      await sendReportEmail({ to: email.trim(), ...msg }, config.email);
    }
    return reply("ok", 200);
  } catch (e) {
    console.error("[pilot] restore request failed:", (e as Error)?.name);
    return reply("error", 500);
  }
}
