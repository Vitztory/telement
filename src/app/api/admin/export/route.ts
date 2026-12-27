import { NextResponse } from "next/server";
import { getPilotStore } from "@/services/pilot/server/store";
import { clientKey, isAdminRequest } from "@/services/pilot/server/auth";
import { exportLimiter } from "@/services/pilot/server/limits";
import { recordAdminRead } from "@/services/pilot/server/adminLog";
import { ADVISOR_COLUMNS, FEEDBACK_COLUMNS, SESSION_COLUMNS, advisorRows, feedbackRows, sessionRows, summary, toCsv } from "@/services/pilot/server/export";

/**
 * Admin export (admin session required):
 * - `?format=json`: every table, feedback and saved advisor conversations included, plus a summary;
 * - `?format=csv`: one row per session; `&dataset=feedback`: one row per feedback submission;
 *   `&dataset=advisor`: one row per saved advisor message.
 * Every export is logged in admin_reads (kind and row count only, never the content).
 */
export async function GET(request: Request) {
  const noStore = { "Cache-Control": "no-store", "X-Robots-Tag": "noindex" };
  if (!isAdminRequest(request)) return NextResponse.json({ ok: false }, { status: 401, headers: noStore });
  if (!exportLimiter.allow(clientKey(request))) return NextResponse.json({ ok: false, reason: "rateLimited" }, { status: 429, headers: noStore });
  const store = await getPilotStore();
  if (!store) return NextResponse.json({ ok: false, reason: "unavailable" }, { status: 503, headers: noStore });

  const params = new URL(request.url).searchParams;
  const format = params.get("format") === "json" ? "json" : "csv";
  const data = await store.exportData();
  const stamp = new Date().toISOString().slice(0, 10);
  if (format === "json") {
    await recordAdminRead(store, { action: "export", detail: "json:all", rowCount: data.participants.length });
    const body = JSON.stringify({ exportedAt: new Date().toISOString(), summary: summary(data, await store.deletionCount()), ...data }, null, 2);
    return new NextResponse(body, {
      headers: { ...noStore, "Content-Type": "application/json; charset=utf-8", "Content-Disposition": `attachment; filename="pilot-${stamp}.json"` },
    });
  }
  const dataset = params.get("dataset");
  const csv = async (name: "sessions" | "feedback" | "advisor", rows: Record<string, unknown>[], columns: readonly string[]) => {
    await recordAdminRead(store, { action: "export", detail: `csv:${name}`, rowCount: rows.length });
    return new NextResponse(toCsv(rows, columns), {
      headers: { ...noStore, "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="pilot-${name}-${stamp}.csv"` },
    });
  };
  if (dataset === "feedback") return csv("feedback", feedbackRows(data), FEEDBACK_COLUMNS);
  if (dataset === "advisor") return csv("advisor", advisorRows(data), ADVISOR_COLUMNS);
  return csv("sessions", sessionRows(data), SESSION_COLUMNS);
}
