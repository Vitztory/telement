import { NextResponse } from "next/server";
import { getPilotStore } from "@/services/pilot/server/store";
import { clientKey, isAdminRequest } from "@/services/pilot/server/auth";
import { exportLimiter } from "@/services/pilot/server/limits";
import { ADVISOR_COLUMNS, FEEDBACK_COLUMNS, advisorRows, SESSION_COLUMNS, feedbackRows, sessionRows, summary, toCsv } from "@/services/pilot/server/export";

/**
 * Admin export (admin session required):
 * - `?format=json`: every table, feedback included, plus a summary;
 * - `?format=csv`: one row per session; `?format=csv&dataset=feedback`: one row per feedback submission;
 *   `?format=csv&dataset=advisor`: one row per (redacted) advisor message.
 * Token hashes (pilot cookies, devices, sign-in links) are never exported.
 */
export async function GET(request: Request) {
  const noStore = { "Cache-Control": "no-store", "X-Robots-Tag": "noindex" };
  if (!isAdminRequest(request)) return NextResponse.json({ ok: false }, { status: 401, headers: noStore });
  if (!exportLimiter.allow(clientKey(request))) return NextResponse.json({ ok: false, reason: "rateLimited" }, { status: 429, headers: noStore });
  const store = await getPilotStore();
  if (!store) return NextResponse.json({ ok: false, reason: "unavailable" }, { status: 503, headers: noStore });

  const format = new URL(request.url).searchParams.get("format") === "json" ? "json" : "csv";
  const data = await store.exportData();
  const stamp = new Date().toISOString().slice(0, 10);
  if (format === "json") {
    const body = JSON.stringify({ exportedAt: new Date().toISOString(), summary: summary(data, await store.deletionCount()), ...data }, null, 2);
    return new NextResponse(body, {
      headers: { ...noStore, "Content-Type": "application/json; charset=utf-8", "Content-Disposition": `attachment; filename="pilot-${stamp}.json"` },
    });
  }
  const dataset = new URL(request.url).searchParams.get("dataset");
  if (dataset === "advisor") {
    return new NextResponse(toCsv(advisorRows(data), ADVISOR_COLUMNS), {
      headers: { ...noStore, "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="pilot-advisor-${stamp}.csv"` },
    });
  }
  if (dataset === "feedback") {
    return new NextResponse(toCsv(feedbackRows(data), FEEDBACK_COLUMNS), {
      headers: { ...noStore, "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="pilot-feedback-${stamp}.csv"` },
    });
  }
  return new NextResponse(toCsv(sessionRows(data), SESSION_COLUMNS), {
    headers: { ...noStore, "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="pilot-sessions-${stamp}.csv"` },
  });
}
