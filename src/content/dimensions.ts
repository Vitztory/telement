import type { AptitudeId, AttitudeId, Dimension, PassionId } from "@/domain";

/**
 * The Element dimensions we measure.
 * Names and descriptions live in messages/<locale>/dimensions.json.
 */
export const APTITUDES: AptitudeId[] = [
  "analytical", // patterns, logic, numbers
  "verbal", // words, writing, explaining
  "interpersonal", // understanding & connecting with people
  "creative", // generating original ideas
  "visual", // seeing, designing, spatial thinking
  "handsOn", // physical making, body, practical skills
  "organizing", // planning, coordinating, getting things done
  "technical", // tools, systems, technology
];

export const PASSIONS: PassionId[] = [
  "techInnovation",
  "healthWellbeing",
  "environment",
  "socialJustice",
  "artsCulture",
  "learningGrowth",
  "businessEnterprise",
  "scienceDiscovery",
];

export const ATTITUDES: AttitudeId[] = ["curiosity", "persistence", "confidence", "openness"];

export const DIMENSIONS: Dimension[] = [
  ...APTITUDES.map((id) => ({ id: `aptitude.${id}` as const, quadrant: "aptitude" as const })),
  ...PASSIONS.map((id) => ({ id: `passion.${id}` as const, quadrant: "passion" as const })),
  ...ATTITUDES.map((id) => ({ id: `attitude.${id}` as const, quadrant: "attitude" as const })),
];
