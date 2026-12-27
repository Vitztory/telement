import "server-only";
import type { AdminRead, PilotStore } from "./store";

/**
 * Records an admin read: what kind of page or export, and how many rows. Never the content, and no IP address.
 * Best-effort: a failed log line never blocks the admin from the data, but it shows in the server log.
 */
export async function recordAdminRead(store: PilotStore, read: AdminRead) {
  try {
    await store.logAdminRead(read);
  } catch (e) {
    console.error("[admin] read not logged:", (e as Error)?.name ?? "unknown");
  }
}
