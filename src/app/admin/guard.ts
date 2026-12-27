import "server-only";
import { cookies } from "next/headers";
import { adminConfig, verifyAdminSession } from "@/services/pilot/server/auth";
import { ADMIN_COOKIE } from "@/services/pilot/constants";

/** True when admin is configured and this request carries a valid, unexpired admin session. */
export async function isAdminViewer(): Promise<boolean> {
  if (!adminConfig().enabled) return false;
  return verifyAdminSession((await cookies()).get(ADMIN_COOKIE)?.value);
}
