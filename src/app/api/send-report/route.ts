import { NextResponse } from "next/server";
import { loadMessages } from "../../../../messages";
import { REPORT_MAX_BYTES, SendReportRequestSchema, isValidEmail, type SendReportResponse } from "@/services/report/schema";
import { renderReport } from "@/services/report/render";
import type { ReportPayload } from "@/services/report/payload";
import { readEmailConfig } from "@/services/report/server/config";
import { GLOBAL_KEY, globalLimiter, perIpLimiter } from "@/services/report/server/limits";
import { sendReportEmail } from "@/services/report/server/sender";

/**
 * "Email my report". Stateless: the address is used for this one send and never
 * stored or logged. The email is rendered only from whitelisted IDs + our own
 * localized text, so this endpoint can't be used to send arbitrary content.
 */

const json = (body: SendReportResponse | { enabled: boolean }, status = 200) =>
  NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function GET() {
  return json({ enabled: readEmailConfig().enabled });
}

export async function POST(request: Request) {
  const text = await request.text();
  if (text.length > REPORT_MAX_BYTES) return json({ status: "invalid" }, 413);

  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return json({ status: "invalid" }, 400);
  }
  const parsed = SendReportRequestSchema.safeParse(body);
  if (!parsed.success) return json({ status: "invalid" }, 400);
  const { email, website, report } = parsed.data;

  // Honeypot filled: almost certainly a bot. Pretend success, send nothing.
  if (website && website.trim() !== "") return json({ status: "sent" });
  if (!isValidEmail(email)) return json({ status: "invalid" }, 400);

  const config = readEmailConfig();
  if (!config.enabled) return json({ status: "unavailable" });

  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || request.headers.get("x-real-ip") || "local";
  if (!perIpLimiter.allow(ip) || !globalLimiter.allow(GLOBAL_KEY)) return json({ status: "rateLimited" }, 429);

  const payload = report as ReportPayload;
  const messages = await loadMessages(payload.locale);
  const date = new Intl.DateTimeFormat(payload.locale, { dateStyle: "long", timeZone: "UTC" }).format(new Date());
  const rendered = renderReport(payload, messages, { date, appUrl: config.appUrl, channel: "email" });

  const result = await sendReportEmail({ to: email.trim(), ...rendered }, config);
  return json({ status: result.ok ? "sent" : "error" }, result.ok ? 200 : 502);
}
