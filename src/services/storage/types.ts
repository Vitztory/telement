import type { UserState } from "@/domain";

/**
 * Where user progress is kept. The MVP uses the browser's localStorage;
 * a database-backed implementation (e.g. behind an API + auth) can implement
 * the same interface later without touching UI or domain code.
 */
export interface ProfileRepository {
  load(): UserState | null;
  save(state: UserState): void;
  clear(): void;
}
