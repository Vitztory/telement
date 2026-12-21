import { NextResponse } from "next/server";
import { getPilotStore } from "@/services/pilot/server/store";
import { participantFrom } from "@/services/pilot/server/auth";
import type { PilotStatusResponse } from "@/services/pilot/schema";
import { CONSENT_VERSION } from "@/services/pilot/constants";
import { readRestoreConfig } from "@/services/pilot/server/restore";

/** Is the pilot available on this server, and is this browser a participant (via its httpOnly cookie)? */
export async function GET(request: Request) {
  const store = await getPilotStore();
  const body: PilotStatusResponse = { enabled: Boolean(store), joined: false, contact: false, restore: Boolean(store) && readRestoreConfig().enabled };
  if (store) {
    try {
      const p = await participantFrom(request, store);
      if (p) Object.assign(body, { joined: true, contact: Boolean(p.contactAt), consentCurrent: p.consentVersion === CONSENT_VERSION });
    } catch {
      return NextResponse.json({ ...body, enabled: false }, { headers: { "Cache-Control": "no-store" } });
    }
  }
  return NextResponse.json(body, { headers: { "Cache-Control": "no-store" } });
}
