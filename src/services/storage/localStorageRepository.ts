import { parseState, type UserState } from "@/domain";
import type { ProfileRepository } from "./types";

const KEY = "element-compass:state";

/** Browser-only repository. Safe to call when storage is blocked (returns null / no-ops). */
export const localStorageRepository: ProfileRepository = {
  load() {
    try {
      const raw = window.localStorage.getItem(KEY);
      if (!raw) return null;
      const parsed = parseState(raw);
      return parsed.ok ? parsed.state : null;
    } catch {
      return null;
    }
  },
  save(state: UserState) {
    try {
      window.localStorage.setItem(KEY, JSON.stringify(state));
    } catch {
      // Storage full or blocked (private mode). Progress lives in memory for this visit.
    }
  },
  clear() {
    try {
      window.localStorage.removeItem(KEY);
    } catch {
      /* ignore */
    }
  },
};

export const STORAGE_KEY = KEY;
