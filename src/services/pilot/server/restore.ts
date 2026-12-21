import "server-only";
import { createHmac, randomBytes } from "node:crypto";
import { loadMessages } from "../../../../messages";
import { readEmailConfig } from "@/services/report/server/config";
import { RESTORE_TOKEN_MINUTES } from "../constants";

/**
 * "Restore on another device": a one-time sign-in link sent to the email a pilot participant left.
 * Needs RESEND_API_KEY, EMAIL_FROM and APP_URL. The link always points at APP_URL, never at the request's
 * Host header, so a forged request can't make us email a working token to someone else's site.
 */
export function readRestoreConfig(env: Record<string, string | undefined> = process.env) {
  const email = readEmailConfig(env);
  const appUrl = email.appUrl?.replace(/\/+$/, "");
  return { enabled: Boolean(email.enabled && appUrl), email, appUrl };
}

/** The token travels in the URL fragment (#t=…): browsers never send it to the server or to link scanners' logs. */
export const restoreLink = (appUrl: string, locale: "en" | "he", token: string) => `${appUrl}/${locale}/restore#t=${token}`;

// Per-email rate limiting without storing the address: an HMAC with a key that only lives in this process's memory.
const EMAIL_KEY = randomBytes(32);
export const emailRateKey = (email: string) => createHmac("sha256", EMAIL_KEY).update(email.trim().toLowerCase()).digest("base64url");

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

function get(obj: unknown, path: string): string {
  const v = path.split(".").reduce<unknown>((o, k) => (o as Record<string, unknown> | undefined)?.[k], obj);
  return typeof v === "string" ? v : path;
}

/** The sign-in email, in the participant's language. Only our own text plus the link. */
export async function restoreEmail(locale: "en" | "he", link: string) {
  const m = await loadMessages(locale);
  const minutes = String(RESTORE_TOKEN_MINUTES);
  const subject = get(m, "Restore.emailSubject");
  const intro = get(m, "Restore.emailIntro");
  const button = get(m, "Restore.emailButton");
  const expiry = get(m, "Restore.emailExpiry").replace("{minutes}", minutes);
  const ignore = get(m, "Restore.emailIgnore");
  const dir = locale === "he" ? "rtl" : "ltr";
  const text = [intro, "", link, "", expiry, ignore].join("\n");
  const html = `<!doctype html><html lang="${locale}" dir="${dir}"><body style="font-family:Arial,sans-serif;font-size:16px;line-height:1.6;color:#1b2e4e">
<p>${escapeHtml(intro)}</p>
<p><a href="${escapeHtml(link)}" style="display:inline-block;padding:12px 20px;border-radius:999px;background:#4f46e5;color:#ffffff;text-decoration:none;font-weight:bold">${escapeHtml(button)}</a></p>
<p>${escapeHtml(expiry)}</p>
<p style="color:#4b5563">${escapeHtml(ignore)}</p>
</body></html>`;
  return { subject, text, html };
}
