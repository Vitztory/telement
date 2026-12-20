import { createEmptyState, type ChapterId, type UserState } from "@/domain";
import type { RestoreSnapshot } from "./schema";

/**
 * A restored device's local state, built from the server copy. Check-in notes were never sent to our
 * server, so restored check-ins have ratings only. Safe for client and server.
 */
export function snapshotToState(s: RestoreSnapshot, now = new Date()): UserState {
  return {
    ...createEmptyState(now),
    answers: s.answers as UserState["answers"],
    experiments: s.experiments.map((e) => ({ experimentId: e.experimentId, clusterId: e.clusterId, status: e.status, startedAt: e.startedAt })),
    checkIns: s.checkIns.map((c) => ({ ...c })),
    ...(s.regionId ? { regionId: s.regionId } : {}),
    ...(s.hypotheses.length ? { hypotheses: s.hypotheses.map((h) => ({ ...h, checkpoint: h.checkpoint as ChapterId })) } : {}),
    ...(s.beat ? { beat: s.beat } : {}),
  };
}

/** Reads the token from a "#t=..." fragment (null if there isn't a well-formed one). */
export function tokenFromHash(hash: string): string | null {
  const t = new URLSearchParams(hash.replace(/^#/, "")).get("t");
  return t && /^[A-Za-z0-9_-]{32,100}$/.test(t) ? t : null;
}
