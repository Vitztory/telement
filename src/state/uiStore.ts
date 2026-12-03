"use client";

import { useCallback, useSyncExternalStore } from "react";

/**
 * Small UI-only preferences (not part of the exported profile, never used for scoring):
 * which micro-experiment steps a person ticked off, and whether the profile reveal was seen.
 */
const STEPS_KEY = "element-compass:ui:steps";
export const REVEAL_SEEN_KEY = "element-compass:ui:revealSeen";
type StepMap = Record<string, number[]>;

const listeners = new Set<() => void>();
let cache: StepMap | undefined;
const EMPTY: StepMap = {};

function read(): StepMap {
  if (cache) return cache;
  try {
    const parsed = JSON.parse(window.localStorage.getItem(STEPS_KEY) ?? "{}");
    cache = parsed && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as StepMap) : {};
  } catch {
    cache = {};
  }
  return cache;
}

function write(next: StepMap) {
  cache = next;
  try {
    window.localStorage.setItem(STEPS_KEY, JSON.stringify(next));
  } catch {
    /* storage blocked: keep in memory */
  }
  listeners.forEach((l) => l());
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function useStepChecks(experimentId: string) {
  const map = useSyncExternalStore(subscribe, read, () => EMPTY);
  const checked = map[experimentId] ?? [];
  const toggle = useCallback(
    (step: number) => {
      const cur = read()[experimentId] ?? [];
      write({ ...read(), [experimentId]: cur.includes(step) ? cur.filter((s) => s !== step) : [...cur, step].sort() });
    },
    [experimentId],
  );
  return { checked, toggle };
}

/** Removes every UI-only preference (used by "Clear all data"). */
export function clearUiPrefs() {
  try {
    window.localStorage.removeItem(STEPS_KEY);
    window.localStorage.removeItem(REVEAL_SEEN_KEY);
  } catch {
    /* storage blocked: nothing persisted */
  }
  cache = {};
  listeners.forEach((l) => l());
}
