import { NextResponse } from "next/server";
import { adminConfig, checkAdminPassword, clearAdminCookie, clientKey, createAdminSession, setAdminCookie } from "@/services/pilot/server/auth";
import { adminLoginLimiter } from "@/services/pilot/server/limits";

const json = (body: Record<string, unknown>, status: number) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

/** Admin sign-in with the shared password from the server environment. */
export async function POST(request: Request) {
  if (!adminConfig().enabled) return json({ ok: false, reason: "disabled" }, 503);
  if (!adminLoginLimiter.allow(clientKey(request))) return json({ ok: false, reason: "rateLimited" }, 429);
  let password = "";
  try {
    const body = (await request.json()) as { password?: unknown };
    // Trimmed before the length cap, so surrounding spaces never push real characters past it (checkAdminPassword trims too).
    password = typeof body.password === "string" ? body.password.trim().slice(0, 200) : "";
  } catch {
    return json({ ok: false, reason: "invalid" }, 400);
  }
  if (!checkAdminPassword(password)) return json({ ok: false, reason: "wrong" }, 401);
  const res = json({ ok: true }, 200);
  setAdminCookie(res, request, createAdminSession());
  return res;
}

export async function DELETE(request: Request) {
  const res = json({ ok: true }, 200);
  clearAdminCookie(res, request);
  return res;
}
