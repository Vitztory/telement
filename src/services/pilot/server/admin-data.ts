import "server-only";
import type { PilotStore } from "./store";

/**
 * Loads what the admin pages show, with a time limit, so a slow or unreachable database ends in a clear message
 * instead of a page that never loads. Timings go to the server log (no personal data), to see which step is slow.
 */

export const ADMIN_DATA_TIMEOUT_MS = 12_000;

type ExportData = Awaited<ReturnType<PilotStore["exportData"]>>;
export type AdminData =
  | { ok: true; data: ExportData; deletions: number }
  | { ok: false; step: string; reason: string };

class StepTimeout extends Error {}

function within<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const limit = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new StepTimeout(`no answer from the database after ${Math.round(ms / 1000)} s`)), ms);
  });
  return Promise.race([promise, limit]).finally(() => clearTimeout(timer));
}

/**
 * A short reason for whoever runs the pilot: the underlying cause first (it says what went wrong, e.g. a refused
 * connection or a missing table), then the start of the query. Never the connection string or any data.
 */
function reasonOf(e: unknown): string {
  if (!(e instanceof Error)) return "unknown error";
  const cause = (e as { cause?: unknown }).cause;
  const text = cause instanceof Error ? `${cause.message} (${e.message.slice(0, 80)}…)` : e.message;
  return text.replace(/postgres(ql)?:\/\/\S+/gi, "[connection string]").slice(0, 300);
}

export async function loadAdminData(store: PilotStore, opts: { timeoutMs?: number; withDeletions?: boolean } = {}): Promise<AdminData> {
  const ms = opts.timeoutMs ?? ADMIN_DATA_TIMEOUT_MS;
  const t0 = Date.now();
  // The step being waited on: "exportData: <table>" while reading tables, then "deletionCount".
  let step = "exportData";
  const tableTimes: string[] = [];
  let tableStart = t0;
  let table = "";
  const onTable = (next: string) => {
    if (table) tableTimes.push(`${table} ${Date.now() - tableStart} ms`);
    table = next;
    tableStart = Date.now();
    step = `exportData: ${next}`;
  };
  try {
    const data = await within(store.exportData(onTable), ms);
    if (table) tableTimes.push(`${table} ${Date.now() - tableStart} ms`);
    const t1 = Date.now();
    let deletions = 0;
    if (opts.withDeletions !== false) {
      step = "deletionCount";
      deletions = await within(store.deletionCount(), ms);
    }
    console.log(`[admin] data loaded: exportData ${t1 - t0} ms (${tableTimes.join(", ")}), deletionCount ${Date.now() - t1} ms`);
    return { ok: true, data, deletions };
  } catch (e) {
    const reason = reasonOf(e);
    console.error(`[admin] data failed at ${step} after ${Date.now() - t0} ms (done: ${tableTimes.join(", ") || "none"}): ${reason}`);
    return { ok: false, step, reason };
  }
}
