import "server-only";
import { after } from "next/server";
import { loadMessages } from "../../../../messages";
import { readEmailConfig } from "@/services/report/server/config";
import { sendReportEmail } from "@/services/report/server/sender";

/**
 * The magic-link email. The token travels only here, in the link's #t= fragment, which browsers never
 * send to a server, so it stays out of server logs. Never logs the address or the link.
 */

export type RestoreMailer = (msg: { to: string; locale: "en" | "he"; link: string }) => Promise<void>;

const escapeHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export async function buildRestoreEmail(locale: "en" | "he", link: string) {
  const m = (await loadMessages(locale)).RestoreEmail as Record<string, string>;
  const dir = locale === "he" ? "rtl" : "ltr";
  const html = `<!doctype html><html lang="${locale}" dir="${dir}"><body style="font-family:system-ui,sans-serif;font-size:16px;line-height:1.6;color:#1a1a2e;max-width:560px;margin:0 auto;padding:24px">
<h1 style="font-size:22px;margin:0 0 12px">${escapeHtml(m.heading)}</h1>
<p>${escapeHtml(m.intro)}</p>
<p style="margin:24px 0"><a href="${escapeHtml(link)}" style="display:inline-block;background:#3b2f8f;color:#fff;text-decoration:none;font-weight:700;padding:14px 22px;border-radius:12px">${escapeHtml(m.button)}</a></p>
<p>${escapeHtml(m.expiry)}</p>
<p style="color:#555">${escapeHtml(m.ignore)}</p>
</body></html>`;
  const text = [m.heading, "", m.intro, "", link, "", m.expiry, "", m.ignore].join("\n");
  return { subject: m.subject, html, text };
}

const defaultMailer: RestoreMailer = async ({ to, locale, link }) => {
  const email = await buildRestoreEmail(locale, link);
  const r = await sendReportEmail({ to, ...email }, readEmailConfig());
  if (!r.ok) console.error("[pilot] restore email not sent");
};

let mailer: RestoreMailer = defaultMailer;

/** Sends after the response is out, so answering takes about as long whether or not the address is on file. */
export function sendRestoreEmailLater(msg: Parameters<RestoreMailer>[0]) {
  const job = () => mailer(msg).catch(() => console.error("[pilot] restore email failed"));
  try {
    after(job);
  } catch {
    // Outside a request (tests, scripts): send now.
    void job();
  }
}

/** Restore links need email sending and a public APP_URL for the link. */
export function restoreMailConfig(env: Record<string, string | undefined> = process.env): { appUrl: string } | null {
  const c = readEmailConfig(env);
  return c.enabled && c.appUrl ? { appUrl: c.appUrl.replace(/\/+$/, "") } : null;
}

/** Tests only: capture emails instead of sending them (`undefined` restores the real sender). */
export function setRestoreMailerForTests(m: RestoreMailer | undefined) {
  mailer = m ?? defaultMailer;
}
