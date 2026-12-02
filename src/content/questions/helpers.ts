import type { AptitudeId, AttitudeId, PassionId, Signal } from "@/domain";

/** Short helpers so question files stay readable: a("analytical", 2) etc. */
export const a = (id: AptitudeId, weight: number): Signal => ({ dimension: `aptitude.${id}`, weight });
export const p = (id: PassionId, weight: number): Signal => ({ dimension: `passion.${id}`, weight });
export const t = (id: AttitudeId, weight: number): Signal => ({ dimension: `attitude.${id}`, weight });
