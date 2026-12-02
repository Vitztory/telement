import type { LifeStage, UserContext } from "./types";

/**
 * How well an option fits the person's practical situation (Opportunity).
 * Used only to ORDER options — never to hide them. Higher = better fit.
 */
export function opportunityFit(
  item: {
    cost: "free" | "low" | "subsidized" | "tuition";
    format: "online" | "inPerson" | "either";
    hoursPerWeek?: number;
    stages?: LifeStage[];
  },
  ctx: UserContext,
): number {
  let s = 0;
  if (ctx.budget === "free") {
    s += item.cost === "free" ? 1 : item.cost === "tuition" ? -1 : item.cost === "subsidized" ? -0.25 : -1;
  } else if (ctx.budget === "small" && item.cost === "tuition") {
    s -= 0.25;
  }
  if (ctx.learningFormat && ctx.learningFormat !== "mixed" && item.format !== "either") {
    s += item.format === ctx.learningFormat ? 0.5 : -0.5;
  }
  if (item.hoursPerWeek !== undefined && ctx.timePerWeek) {
    const limit = { low: 3, medium: 6, high: 99 }[ctx.timePerWeek];
    s += item.hoursPerWeek <= limit ? 0.5 : -1;
  }
  s += stageFit(item.stages, ctx.stage);
  return s;
}

/** +1.5 when an item is designed for the person's current stage. */
export function stageFit(stages: LifeStage[] | undefined, stage: LifeStage | undefined): number {
  if (!stage || !stages?.length) return 0;
  return stages.includes(stage) ? 1.5 : 0;
}
