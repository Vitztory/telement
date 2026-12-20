import "server-only";
import { ADVISOR_CONSENT_VERSION } from "../constants";
import { participantFrom } from "./auth";
import { advisorSaveLimiter } from "./limits";
import type { Participant, PilotStore } from "./store";

/**
 * Saved advisor chats are reachable only by a pilot participant (cookie) whose yes to saving matches
 * the current ADVISOR_CONSENT_VERSION. Anything else: nothing is read or written.
 */
export async function consentingParticipant(
  request: Request,
  store: PilotStore,
): Promise<{ ok: true; participant: Participant } | { ok: false; status: "unauthorized" | "rateLimited"; code: number; reason?: string }> {
  const p = await participantFrom(request, store);
  if (!p) return { ok: false, status: "unauthorized", code: 401 };
  if (store.advisorConsentStatus(p, ADVISOR_CONSENT_VERSION) !== "accepted") return { ok: false, status: "unauthorized", code: 403, reason: "noConsent" };
  if (!advisorSaveLimiter.allow(p.id)) return { ok: false, status: "rateLimited", code: 429 };
  return { ok: true, participant: p };
}
