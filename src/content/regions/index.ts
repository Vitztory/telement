import type { RegionalLayer } from "@/domain";
import { GLOBAL_REGION_ID } from "@/domain";
import { ISRAEL } from "./il";

/**
 * Region registry. "global" adds nothing: the core content is already global.
 *
 * To add another region:
 *   1. create `regions/<id>.ts` exporting a RegionalLayer,
 *   2. add its text to messages/<locale>/regions.json under "<id>",
 *   3. register it below (and add a label under Region.names in ui.json).
 */
export const GLOBAL: RegionalLayer = { id: GLOBAL_REGION_ID, tracks: [], funding: [], frameworks: [], steps: [] };

export const REGIONS: RegionalLayer[] = [GLOBAL, ISRAEL];

export const REGION_IDS = REGIONS.map((r) => r.id);

export function getRegion(id: string | undefined): RegionalLayer {
  return REGIONS.find((r) => r.id === id) ?? GLOBAL;
}
