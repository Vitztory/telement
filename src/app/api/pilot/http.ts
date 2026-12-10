import "server-only";
import { NextResponse } from "next/server";
import type { PilotWriteStatus } from "@/services/pilot/schema";

export const reply = (status: PilotWriteStatus, code: number, extra: Record<string, unknown> = {}) =>
  NextResponse.json({ status, ...extra }, { status: code, headers: { "Cache-Control": "no-store" } });

/** Reads a JSON body with a hard size cap. */
export async function readJson(request: Request, maxBytes: number): Promise<{ ok: true; value: unknown } | { ok: false; code: number }> {
  const text = await request.text();
  if (text.length > maxBytes) return { ok: false, code: 413 };
  try {
    return { ok: true, value: JSON.parse(text) };
  } catch {
    return { ok: false, code: 400 };
  }
}

/** Only same-origin browser requests may write (blocks other sites from posting with the cookie). */
export function sameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return true; // non-browser clients and sendBeacon from older browsers
  try {
    return new URL(origin).host === new URL(request.url).host;
  } catch {
    return false;
  }
}
