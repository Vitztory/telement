import { NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { getPilotStore } from "@/services/pilot/server/store";
import { RETENTION_DAYS } from "@/services/pilot/constants";

/**
 * Daily retention job (Vercel Cron, see vercel.json): deletes pilot participants who joined more than
 * RETENTION_DAYS ago, with everything linked to them. Vercel sends `Authorization: Bearer $CRON_SECRET`.
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET ?? "";
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  if (secret.length < 16 || given.length !== expected.length || !timingSafeEqual(given, expected)) return NextResponse.json({ ok: false }, { status: 401 });
  const store = await getPilotStore();
  if (!store) return NextResponse.json({ ok: true, deleted: 0, reason: "disabled" });
  const purged = await store.purgeOlderThan(new Date(Date.now() - RETENTION_DAYS * 24 * 3600_000));
  return NextResponse.json({ ok: true, deleted: purged.participants, feedbackDeleted: purged.feedback }, { headers: { "Cache-Control": "no-store" } });
}
