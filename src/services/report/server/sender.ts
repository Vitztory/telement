import "server-only";
import { Resend } from "resend";
import type { EmailConfig } from "./config";

export type SendResult = { ok: true } | { ok: false };

/** Sends one email via Resend. Never logs the recipient or the content. */
export async function sendReportEmail(
  msg: { to: string; subject: string; html: string; text: string },
  config: EmailConfig,
): Promise<SendResult> {
  if (!config.apiKey || !config.from) return { ok: false };
  try {
    const resend = new Resend(config.apiKey);
    const { error } = await resend.emails.send({ from: config.from, to: msg.to, subject: msg.subject, html: msg.html, text: msg.text });
    if (error) {
      console.error(`[report] email provider error: ${error.name ?? "unknown"}`);
      return { ok: false };
    }
    return { ok: true };
  } catch (e) {
    console.error("[report] email send failed:", e instanceof Error ? e.name : "unknown");
    return { ok: false };
  }
}
