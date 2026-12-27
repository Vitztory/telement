import "server-only";
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import type { NextResponse } from "next/server";
import { ADMIN_COOKIE, PILOT_COOKIE, SITE_DOMAIN } from "../constants";
import type { Participant, PilotStore } from "./store";

const sha256 = (v: string) => createHash("sha256").update(v).digest();
export const hashToken = (token: string) => sha256(token).toString("hex");
export const newToken = () => randomBytes(32).toString("base64url");

/** Every value sent under this name, in order: a browser can send two cookies with one name (different domains). */
export function readCookies(header: string | null | undefined, name: string): string[] {
  const out: string[] = [];
  for (const part of (header ?? "").split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k !== name) continue;
    try {
      out.push(decodeURIComponent(v.join("=")));
    } catch {
      /* malformed value: skip it */
    }
  }
  return out;
}

export function readCookie(request: Request, name: string): string | undefined {
  return readCookies(request.headers.get("cookie"), name)[0];
}

/** Client IP, used only in memory for rate limiting. Never stored. */
export const clientKey = (request: Request) =>
  request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || request.headers.get("x-real-ip") || "local";

const secure = (request: Request) => new URL(request.url).protocol === "https:" || process.env.NODE_ENV === "production";

export function setPilotCookie(res: NextResponse, request: Request, token: string) {
  res.cookies.set(PILOT_COOKIE, token, { httpOnly: true, secure: secure(request), sameSite: "lax", path: "/api/pilot", maxAge: 60 * 60 * 24 * 365 });
}
export function clearPilotCookie(res: NextResponse, request: Request) {
  res.cookies.set(PILOT_COOKIE, "", { httpOnly: true, secure: secure(request), sameSite: "lax", path: "/api/pilot", maxAge: 0 });
}

export async function participantFrom(request: Request, store: PilotStore): Promise<Participant | null> {
  const token = readCookie(request, PILOT_COOKIE);
  if (!token || token.length < 20 || token.length > 100) return null;
  return store.participantByTokenHash(hashToken(token));
}

// ---------------------------------------------------------------------------
// Admin: one shared password (server env), then a signed, short-lived httpOnly session cookie.
// ---------------------------------------------------------------------------

const ADMIN_SESSION_HOURS = 8;

/*
 * The password is trimmed on both sides (leading and trailing spaces, tabs and newlines), so a value pasted into
 * Vercel with a stray newline, or a space typed by accident, still matches. The 12-character minimum applies after
 * trimming. Characters inside the password are kept exactly as they are.
 */
export const normalizeAdminPassword = (value: string) => value.trim();

export function adminConfig(env: Record<string, string | undefined> = process.env) {
  const password = normalizeAdminPassword(env.ADMIN_PASSWORD ?? "");
  const secret = env.ADMIN_SESSION_SECRET ?? "";
  return { enabled: password.length >= 12 && secret.length >= 32, password, secret };
}

export function checkAdminPassword(input: string, env = process.env): boolean {
  const c = adminConfig(env);
  if (!c.enabled) return false;
  // Both sides hashed to equal-length buffers, so the comparison takes the same time whatever was typed.
  return timingSafeEqual(sha256(normalizeAdminPassword(input)), sha256(c.password));
}

const sign = (payload: string, secret: string) => createHmac("sha256", secret).update(payload).digest("base64url");

export function createAdminSession(env = process.env, now = Date.now()): string {
  const payload = `v1.${now + ADMIN_SESSION_HOURS * 3600_000}`;
  return `${payload}.${sign(payload, adminConfig(env).secret)}`;
}

export function verifyAdminSession(value: string | undefined, env = process.env, now = Date.now()): boolean {
  const c = adminConfig(env);
  if (!c.enabled || !value) return false;
  const i = value.lastIndexOf(".");
  if (i < 0) return false;
  const payload = value.slice(0, i);
  const sig = Buffer.from(value.slice(i + 1));
  const expected = Buffer.from(sign(payload, c.secret));
  if (sig.length !== expected.length || !timingSafeEqual(sig, expected)) return false;
  const [v, exp] = payload.split(".");
  return v === "v1" && Number(exp) > now;
}

/** On telement.me or any subdomain (www): the whole site. Anywhere else (localhost, previews): undefined, the exact host. */
export function adminCookieDomain(request: Request): string | undefined {
  const host = new URL(request.url).hostname.toLowerCase();
  return host === SITE_DOMAIN || host.endsWith(`.${SITE_DOMAIN}`) ? SITE_DOMAIN : undefined;
}

/*
 * The admin cookie: HttpOnly, Secure (in production), Path=/, and SameSite=Lax, not Strict: with Strict, opening /admin
 * from a link on another site (an email, a chat, the Vercel dashboard) leaves the cookie out. Lax still keeps it off
 * cross-site background requests and form posts.
 * On telement.me it is set for the whole site (Domain=telement.me), so telement.me and www.telement.me share one
 * session. An older cookie kept on the exact host is removed at the same time, so it can't shadow the new one.
 * Written as raw Set-Cookie headers, because NextResponse.cookies keeps only one cookie per name.
 */
function adminCookieHeader(request: Request, value: string, maxAge: number, domain?: string): string {
  return [
    `${ADMIN_COOKIE}=${value}`,
    ...(domain ? [`Domain=${domain}`] : []),
    "Path=/",
    `Max-Age=${maxAge}`,
    ...(maxAge === 0 ? ["Expires=Thu, 01 Jan 1970 00:00:00 GMT"] : []),
    "HttpOnly",
    "SameSite=Lax",
    ...(secure(request) ? ["Secure"] : []),
  ].join("; ");
}

export function setAdminCookie(res: NextResponse, request: Request, value: string) {
  const domain = adminCookieDomain(request);
  if (domain) res.headers.append("Set-Cookie", adminCookieHeader(request, "", 0));
  res.headers.append("Set-Cookie", adminCookieHeader(request, value, ADMIN_SESSION_HOURS * 3600, domain));
}
export function clearAdminCookie(res: NextResponse, request: Request) {
  res.headers.append("Set-Cookie", adminCookieHeader(request, "", 0));
  const domain = adminCookieDomain(request);
  if (domain) res.headers.append("Set-Cookie", adminCookieHeader(request, "", 0, domain));
}

/** Signed in if any ec_admin cookie in the header is a valid, unexpired session (an older one may be sent too). */
export const isAdminCookieHeader = (header: string | null | undefined, env = process.env, now = Date.now()) =>
  readCookies(header, ADMIN_COOKIE).some((v) => verifyAdminSession(v, env, now));
export const isAdminRequest = (request: Request) => isAdminCookieHeader(request.headers.get("cookie"));
