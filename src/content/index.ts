import type { ContentBundle } from "@/domain";
import { DIMENSIONS } from "./dimensions";
import { CHAPTERS, QUESTIONS } from "./questions";
import { CLUSTERS } from "./pathways";
import { EXPERIMENTS } from "./experiments";

export { APTITUDES, PASSIONS, ATTITUDES, DIMENSIONS } from "./dimensions";
export { QUESTIONS, CHAPTERS } from "./questions";
export { CLUSTERS } from "./pathways";
export { EXPERIMENTS } from "./experiments";
export { LEARNING_METHOD_CATEGORIES, LEARNING_METHOD_IDS, type LearningMethodCategory } from "./learningMethods";
export { REGIONS, REGION_IDS, getRegion, GLOBAL } from "./regions";
export { MARKET } from "./market/global";

/** The full content bundle passed into the domain engine. */
export const CONTENT: ContentBundle = {
  dimensions: DIMENSIONS,
  chapters: CHAPTERS,
  questions: QUESTIONS,
  clusters: CLUSTERS,
  experiments: EXPERIMENTS,
};
