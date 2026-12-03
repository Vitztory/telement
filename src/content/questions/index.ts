import type { Chapter, ChapterId, Question } from "@/domain";
import { a, p, t } from "./helpers";

/**
 * Diagnostic question bank (33 items in 5 chapters).
 *
 * Each option carries small weighted signals (usually 1–3) toward Element
 * dimensions. Wording lives in messages/<locale>/questions.json under the
 * same IDs, so the methodology can be tuned here and the language there.
 *
 * Signal weights guide: 3 = very direct evidence, 2 = clear, 1 = supporting hint.
 */

// ---------------------------------------------------------------------------
// Chapter 1 — Moments that light you up (flow & curiosity)
// ---------------------------------------------------------------------------
const flow: Question[] = [
  {
    id: "flowMoments",
    chapter: "flow",
    kind: "multi",
    maxSelect: 3,
    options: [
      { id: "fixingTech", signals: [a("technical", 2), a("analytical", 1), p("techInnovation", 1)] },
      { id: "deepTalk", signals: [a("interpersonal", 2), a("verbal", 1), p("healthWellbeing", 1)] },
      { id: "makingArt", signals: [a("creative", 2), a("visual", 1), p("artsCulture", 2)] },
      { id: "buildingThings", signals: [a("handsOn", 2), a("visual", 1)] },
      { id: "planningEvent", signals: [a("organizing", 2), a("interpersonal", 1), p("businessEnterprise", 1)] },
      { id: "rabbitHole", signals: [a("analytical", 1), t("curiosity", 2), p("scienceDiscovery", 2)] },
      { id: "writing", signals: [a("verbal", 2), a("creative", 1), p("artsCulture", 1)] },
      { id: "outdoors", signals: [a("handsOn", 1), p("environment", 2)] },
      { id: "teachingSomeone", signals: [a("verbal", 1), a("interpersonal", 1), p("learningGrowth", 2)] },
      { id: "sideHustle", signals: [p("businessEnterprise", 2), a("interpersonal", 1), t("openness", 1)] },
      { id: "puzzles", signals: [a("analytical", 2), t("persistence", 1)] },
    ],
  },
  {
    id: "causes",
    chapter: "flow",
    kind: "multi",
    maxSelect: 3,
    options: [
      { id: "climate", signals: [p("environment", 3)] },
      { id: "mentalHealth", signals: [p("healthWellbeing", 3)] },
      { id: "fairness", signals: [p("socialJustice", 3)] },
      { id: "educationAccess", signals: [p("learningGrowth", 3)] },
      { id: "techFuture", signals: [p("techInnovation", 3)] },
      { id: "cultureExpression", signals: [p("artsCulture", 3)] },
      { id: "localBusiness", signals: [p("businessEnterprise", 3)] },
      { id: "mysteries", signals: [p("scienceDiscovery", 3)] },
      { id: "physicalHealth", signals: [p("healthWellbeing", 2), p("scienceDiscovery", 1)] },
    ],
  },
  { id: "energyData", chapter: "flow", kind: "energy", signals: [a("analytical", 2), a("technical", 1), p("scienceDiscovery", 1)] },
  { id: "energyPresent", chapter: "flow", kind: "energy", signals: [a("verbal", 2), a("interpersonal", 1), t("confidence", 1)] },
  { id: "energyDesign", chapter: "flow", kind: "energy", signals: [a("visual", 2), a("creative", 1), p("artsCulture", 1)] },
  { id: "energyCare", chapter: "flow", kind: "energy", signals: [a("interpersonal", 2), p("healthWellbeing", 2)] },
  { id: "energyTinker", chapter: "flow", kind: "energy", signals: [a("handsOn", 2), a("technical", 2)] },
  { id: "energyOutdoors", chapter: "flow", kind: "energy", signals: [p("environment", 2), a("handsOn", 1)] },
];

// ---------------------------------------------------------------------------
// Chapter 2 — Everyday scenarios
// ---------------------------------------------------------------------------
const scenarios: Question[] = [
  {
    id: "groupProject",
    chapter: "scenarios",
    kind: "single",
    options: [
      { id: "plan", signals: [a("organizing", 2)] },
      { id: "ideas", signals: [a("creative", 2), t("openness", 1)] },
      { id: "research", signals: [a("analytical", 2), t("curiosity", 1)] },
      { id: "people", signals: [a("interpersonal", 2)] },
      { id: "prototype", signals: [a("handsOn", 1), a("technical", 1), t("openness", 1)] },
    ],
  },
  {
    id: "freeSaturday",
    chapter: "scenarios",
    kind: "single",
    options: [
      { id: "volunteer", signals: [p("socialJustice", 2), a("interpersonal", 1)] },
      { id: "workshop", signals: [a("handsOn", 2), a("creative", 1)] },
      { id: "gallery", signals: [p("artsCulture", 2), a("visual", 1)] },
      { id: "nature", signals: [p("environment", 2), a("handsOn", 1)] },
      { id: "tutorial", signals: [p("techInnovation", 2), a("technical", 1)] },
      { id: "marketStall", signals: [p("businessEnterprise", 2), a("interpersonal", 1)] },
    ],
  },
  {
    id: "friendDecision",
    chapter: "scenarios",
    kind: "single",
    options: [
      { id: "listen", signals: [a("interpersonal", 2), p("healthWellbeing", 1)] },
      { id: "prosCons", signals: [a("analytical", 2)] },
      { id: "researchOptions", signals: [a("verbal", 1), a("analytical", 1), t("curiosity", 1)] },
      { id: "distract", signals: [a("handsOn", 1), a("creative", 1)] },
      { id: "makePlan", signals: [a("organizing", 2)] },
    ],
  },
  {
    id: "somethingBreaks",
    chapter: "scenarios",
    kind: "single",
    options: [
      { id: "fixIt", signals: [a("handsOn", 2), a("technical", 1), t("persistence", 1)] },
      { id: "whyBroke", signals: [a("analytical", 2), t("curiosity", 1)] },
      { id: "findPerson", signals: [a("organizing", 1), a("interpersonal", 1)] },
      { id: "redesign", signals: [a("creative", 2), a("visual", 1)] },
    ],
  },
  {
    id: "unfairNews",
    chapter: "scenarios",
    kind: "single",
    options: [
      { id: "writeAboutIt", signals: [a("verbal", 2), p("socialJustice", 2)] },
      { id: "findData", signals: [a("analytical", 2), p("socialJustice", 1)] },
      { id: "organizePeople", signals: [a("organizing", 1), a("interpersonal", 1), p("socialJustice", 2), t("confidence", 1)] },
      { id: "makeArt", signals: [a("creative", 2), p("artsCulture", 1), p("socialJustice", 1)] },
      { id: "buildSolution", signals: [p("businessEnterprise", 2), p("techInnovation", 1)] },
    ],
  },
  {
    id: "learningStyle",
    chapter: "scenarios",
    kind: "single",
    options: [
      { id: "jumpIn", signals: [a("handsOn", 1), t("openness", 2)] },
      { id: "theoryFirst", signals: [a("analytical", 2)] },
      { id: "withOthers", signals: [a("interpersonal", 2)] },
      { id: "remix", signals: [a("creative", 1), a("visual", 1)] },
      { id: "structured", signals: [a("organizing", 2), t("persistence", 1)] },
    ],
  },
  {
    id: "thisIsMe",
    chapter: "scenarios",
    kind: "single",
    options: [
      { id: "lab", signals: [p("scienceDiscovery", 2), a("handsOn", 1)] },
      { id: "debate", signals: [a("verbal", 2), p("socialJustice", 1)] },
      { id: "artsClass", signals: [a("creative", 2), p("artsCulture", 2)] },
      { id: "computerClass", signals: [a("technical", 2), a("analytical", 1), p("techInnovation", 1)] },
      { id: "helpingClassmates", signals: [a("interpersonal", 1), p("learningGrowth", 2)] },
      { id: "sportsFieldTrips", signals: [a("handsOn", 2), p("healthWellbeing", 1)] },
    ],
  },
];

// ---------------------------------------------------------------------------
// Chapter 3 — Trade-offs ("would you rather…")
// ---------------------------------------------------------------------------
const tradeoffs: Question[] = [
  {
    id: "peopleVsThings",
    chapter: "tradeoffs",
    kind: "tradeoff",
    optionA: { id: "people", signals: [a("interpersonal", 2)] },
    optionB: { id: "things", signals: [a("analytical", 1), a("technical", 1)] },
  },
  {
    id: "stableVsExplore",
    chapter: "tradeoffs",
    kind: "tradeoff",
    optionA: { id: "stable", signals: [a("organizing", 1), t("persistence", 1)] },
    optionB: { id: "explore", signals: [t("openness", 2), t("curiosity", 1)] },
  },
  {
    id: "impactVsCraft",
    chapter: "tradeoffs",
    kind: "tradeoff",
    optionA: { id: "impact", signals: [p("socialJustice", 1), p("healthWellbeing", 1), p("learningGrowth", 1)] },
    optionB: { id: "craft", signals: [a("creative", 1), a("handsOn", 1), p("artsCulture", 1)] },
  },
  {
    id: "leadVsExpert",
    chapter: "tradeoffs",
    kind: "tradeoff",
    // Leading a group isn't evidence of a business passion, nor is depth evidence of a science passion.
    optionA: { id: "lead", signals: [a("organizing", 2), t("confidence", 1), a("interpersonal", 1)] },
    optionB: { id: "expert", signals: [a("analytical", 1), t("persistence", 1), t("curiosity", 1)] },
  },
  {
    id: "inventVsImprove",
    chapter: "tradeoffs",
    kind: "tradeoff",
    optionA: { id: "invent", signals: [a("creative", 1), p("techInnovation", 2), t("openness", 1)] },
    // Improving something for its users is about systems and care, not necessarily business.
    optionB: { id: "improve", signals: [a("analytical", 1), a("interpersonal", 1), a("organizing", 1)] },
  },
];

// ---------------------------------------------------------------------------
// Chapter 4 — Strength-spotting
// ---------------------------------------------------------------------------
const strengths: Question[] = [
  {
    id: "helpAsked",
    chapter: "strengths",
    kind: "multi",
    maxSelect: 3,
    options: [
      { id: "tech", signals: [a("technical", 2)] },
      { id: "advice", signals: [a("interpersonal", 2)] },
      { id: "editing", signals: [a("verbal", 2)] },
      { id: "looks", signals: [a("visual", 2), a("creative", 1)] },
      { id: "planning", signals: [a("organizing", 2)] },
      { id: "fixing", signals: [a("handsOn", 2)] },
      { id: "explaining", signals: [a("analytical", 1), a("verbal", 1), p("learningGrowth", 1)] },
      { id: "ideas", signals: [a("creative", 2)] },
      { id: "negotiating", signals: [a("interpersonal", 1), a("verbal", 1), p("businessEnterprise", 1)] },
    ],
  },
  {
    id: "compliments",
    chapter: "strengths",
    kind: "multi",
    maxSelect: 2,
    options: [
      { id: "patient", signals: [a("interpersonal", 1), t("persistence", 1)] },
      { id: "original", signals: [a("creative", 2)] },
      { id: "clear", signals: [a("verbal", 2)] },
      { id: "hands", signals: [a("handsOn", 2)] },
      { id: "details", signals: [a("analytical", 1), a("visual", 1)] },
      { id: "reliable", signals: [a("organizing", 2), t("persistence", 1)] },
      { id: "determined", signals: [t("persistence", 2)] },
      { id: "curious", signals: [t("curiosity", 2)] },
    ],
  },
  {
    id: "teamRole",
    chapter: "strengths",
    kind: "single",
    options: [
      { id: "organizer", signals: [a("organizing", 2), t("confidence", 1)] },
      { id: "glue", signals: [a("interpersonal", 2)] },
      { id: "solver", signals: [a("analytical", 2)] },
      { id: "creative", signals: [a("creative", 2)] },
      { id: "doer", signals: [a("handsOn", 2), t("persistence", 1)] },
      { id: "voice", signals: [a("verbal", 2), t("confidence", 1)] },
    ],
  },
];

// ---------------------------------------------------------------------------
// Chapter 5 — Mindset & context (Attitude + Opportunity)
// ---------------------------------------------------------------------------
const mindset: Question[] = [
  { id: "beliefNotMyThing", chapter: "mindset", kind: "belief", signals: [t("confidence", -2), t("openness", -1)], limitingBeliefId: "fixedLabel" },
  { id: "beliefOneShot", chapter: "mindset", kind: "belief", signals: [t("openness", -2)], limitingBeliefId: "oneShot" },
  { id: "beliefOthersExpect", chapter: "mindset", kind: "belief", signals: [t("confidence", -1)], limitingBeliefId: "othersExpect" },
  { id: "beliefTryNew", chapter: "mindset", kind: "belief", signals: [t("openness", 2), t("curiosity", 1)] },
  { id: "beliefKeepGoing", chapter: "mindset", kind: "belief", signals: [t("persistence", 2), t("confidence", 1)] },
  {
    id: "contextStage",
    chapter: "mindset",
    kind: "context",
    field: "stage",
    options: [
      { id: "school", value: "school" },
      { id: "gapOrService", value: "gapOrService" },
      { id: "studying", value: "studying" },
      { id: "working", value: "working" },
    ],
  },
  {
    id: "contextLocation",
    chapter: "mindset",
    kind: "context",
    field: "location",
    options: [
      { id: "israel", value: "israel" },
      { id: "elsewhere", value: "elsewhere" },
      { id: "undecided", value: "undecided" },
    ],
  },
  {
    id: "contextTime",
    chapter: "mindset",
    kind: "context",
    field: "timePerWeek",
    options: [
      { id: "low", value: "low" },
      { id: "medium", value: "medium" },
      { id: "high", value: "high" },
    ],
  },
  {
    id: "contextBudget",
    chapter: "mindset",
    kind: "context",
    field: "budget",
    options: [
      { id: "free", value: "free" },
      { id: "small", value: "small" },
      { id: "flexible", value: "flexible" },
    ],
  },
  {
    id: "contextFormat",
    chapter: "mindset",
    kind: "context",
    field: "learningFormat",
    options: [
      { id: "online", value: "online" },
      { id: "inPerson", value: "inPerson" },
      { id: "mixed", value: "mixed" },
    ],
  },
];

export const QUESTIONS: Question[] = [...flow, ...scenarios, ...tradeoffs, ...strengths, ...mindset];

const CHAPTER_ORDER: ChapterId[] = ["flow", "scenarios", "tradeoffs", "strengths", "mindset"];

export const CHAPTERS: Chapter[] = CHAPTER_ORDER.map((id) => ({
  id,
  questionIds: QUESTIONS.filter((q) => q.chapter === id).map((q) => q.id),
}));
