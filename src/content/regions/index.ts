import type { Region } from "./types";

export type { Region, RegionalClusterExtras } from "./types";

/**
 * Region registry. "global" adds nothing — the core content is already global.
 *
 * To add a region (e.g. Israel):
 *   1. create `regions/il.ts` exporting a Region with per-cluster extras,
 *   2. add its text to messages/<locale>/regions.json under "il",
 *   3. register it below.
 */
export const REGIONS: Region[] = [{ id: "global", locales: ["en", "he"], clusters: {} }];

export function getRegion(id: string | undefined): Region {
  return REGIONS.find((r) => r.id === id) ?? REGIONS[0];
}
