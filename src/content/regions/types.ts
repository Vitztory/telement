import type { NextStep } from "@/domain";

/**
 * Optional regional/local context layer.
 *
 * The global pathway clusters stay untouched; a region only *adds* local
 * study tracks, funding/scholarship info and extra next steps per cluster.
 * Text for region items lives in messages/<locale>/regions.json under
 * `<regionId>.<clusterId>.<itemId>`.
 */
export interface RegionalClusterExtras {
  /** IDs of local study tracks (e.g. specific degrees, programs, national service tracks). */
  studyTracks?: string[];
  /** IDs of local funding/scholarship notes. */
  funding?: string[];
  /** Extra local low-commitment steps. */
  nextSteps?: NextStep[];
}

export interface Region {
  id: string;
  /** Locales this region's text is available in. */
  locales: string[];
  clusters: Record<string, RegionalClusterExtras>;
}
