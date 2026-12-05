/**
 * Core domain types for the Element engine.
 *
 * Rule of thumb: nothing in `src/domain` knows about React, the browser, or any
 * specific language. All human-readable text lives in `messages/<locale>/*.json`
 * and is referenced by stable IDs.
 */

// ---------------------------------------------------------------------------
// Element dimensions
// ---------------------------------------------------------------------------

/** The four parts of the Element framework (Ken Robinson). */
export type Quadrant = "aptitude" | "passion" | "attitude" | "opportunity";

/** A single measurable dimension, e.g. "aptitude.analytical". */
export interface Dimension {
  id: DimensionId;
  quadrant: Exclude<Quadrant, "opportunity">; // opportunity is captured as context, not scored
}

export type AptitudeId =
  | "analytical"
  | "verbal"
  | "interpersonal"
  | "creative"
  | "visual"
  | "handsOn"
  | "organizing"
  | "technical";

export type PassionId =
  | "techInnovation"
  | "healthWellbeing"
  | "environment"
  | "socialJustice"
  | "artsCulture"
  | "learningGrowth"
  | "businessEnterprise"
  | "scienceDiscovery";

export type AttitudeId = "curiosity" | "persistence" | "confidence" | "openness";

export type DimensionId =
  | `aptitude.${AptitudeId}`
  | `passion.${PassionId}`
  | `attitude.${AttitudeId}`;

/** A small, weighted piece of evidence pointing at one dimension. */
export interface Signal {
  dimension: DimensionId;
  /** Typically 1–3. Negative values count as evidence *against* (used for limiting beliefs). */
  weight: number;
}

// ---------------------------------------------------------------------------
// Opportunity / context (not scored — used to tailor suggestions)
// ---------------------------------------------------------------------------

export type LifeStage = "school" | "gapOrService" | "studying" | "working";

export interface UserContext {
  stage?: LifeStage;
  /** Where the person plans to study or work. Used only to pick a regional layer. */
  location?: "israel" | "elsewhere" | "undecided";
  timePerWeek?: "low" | "medium" | "high";
  budget?: "free" | "small" | "flexible";
  learningFormat?: "online" | "inPerson" | "mixed";
}

export type ContextField = keyof UserContext;

// ---------------------------------------------------------------------------
// Diagnostic questions
// ---------------------------------------------------------------------------

export type ChapterId = "flow" | "scenarios" | "tradeoffs" | "strengths" | "mindset";

export interface Chapter {
  id: ChapterId;
  questionIds: string[];
}

export interface ChoiceOption {
  id: string;
  signals: Signal[];
}

interface BaseQuestion {
  id: string;
  chapter: ChapterId;
}

/** Pick one relatable option (scenario, strength-spotting). */
export interface SingleChoiceQuestion extends BaseQuestion {
  kind: "single";
  options: ChoiceOption[];
}

/** Pick up to `maxSelect` options (flow moments, "what friends ask you for"). */
export interface MultiChoiceQuestion extends BaseQuestion {
  kind: "multi";
  maxSelect: number;
  options: ChoiceOption[];
}

/** Rate how energizing an activity feels (1 = draining … 5 = energizing). */
export interface EnergyQuestion extends BaseQuestion {
  kind: "energy";
  signals: Signal[];
}

/** Lean between two appealing options on a 5-point scale (-2 = fully A, +2 = fully B). */
export interface TradeoffQuestion extends BaseQuestion {
  kind: "tradeoff";
  optionA: ChoiceOption;
  optionB: ChoiceOption;
}

/** Agree/disagree with a belief statement (1 = not me … 5 = very me). */
export interface BeliefQuestion extends BaseQuestion {
  kind: "belief";
  /** Signals applied in proportion to agreement. Negative weights = limiting belief. */
  signals: Signal[];
  /** If set, strong agreement flags this belief so we can offer a gentle reframe. */
  limitingBeliefId?: string;
}

/** Practical context (time, budget, format…). Sets a context field, no scoring. */
export interface ContextQuestion extends BaseQuestion {
  kind: "context";
  field: ContextField;
  options: { id: string; value: string }[];
}

export type Question =
  | SingleChoiceQuestion
  | MultiChoiceQuestion
  | EnergyQuestion
  | TradeoffQuestion
  | BeliefQuestion
  | ContextQuestion;

// ---------------------------------------------------------------------------
// Answers
// ---------------------------------------------------------------------------

export type Answer =
  | { kind: "single"; optionId: string }
  | { kind: "multi"; optionIds: string[] }
  | { kind: "energy"; value: 1 | 2 | 3 | 4 | 5 }
  | { kind: "tradeoff"; lean: -2 | -1 | 0 | 1 | 2 }
  | { kind: "belief"; value: 1 | 2 | 3 | 4 | 5 }
  | { kind: "context"; optionId: string };

export type AnswerMap = Record<string, Answer>;

// ---------------------------------------------------------------------------
// Evidence & profile
// ---------------------------------------------------------------------------

export type EvidenceSource = "diagnostic" | "experiment";

/**
 * One observation about one dimension. `value / max` is "how strongly this
 * observation points to the dimension" (-1..1). Keeping `max` lets us score
 * fairly even when different questions touch different dimensions.
 */
export interface Evidence {
  dimension: DimensionId;
  value: number;
  max: number;
  source: EvidenceSource;
  /** Where it came from (question or experiment id) — used for "why" explanations. */
  originId: string;
}

/** Confidence wording is deliberately tentative. */
export type ConfidenceLevel = "hint" | "emerging" | "clearer";

export interface DimensionScore {
  dimension: DimensionId;
  /** 0..1, shrunk toward a neutral baseline when evidence is thin. */
  score: number;
  /** 0..1 — how much and how consistent the evidence is. */
  confidence: number;
  level: ConfidenceLevel;
  evidenceCount: number;
  /** Whether real-world (experiment) evidence contributed. */
  testedInRealWorld: boolean;
}

export interface ElementProfile {
  scores: Record<DimensionId, DimensionScore>;
  context: UserContext;
  /** IDs of limiting beliefs the user strongly identified with. */
  limitingBeliefs: string[];
  /** Number of diagnostic questions answered (excludes context). */
  answeredCount: number;
}

// ---------------------------------------------------------------------------
// Pathways
// ---------------------------------------------------------------------------

export type ClusterKind = "core" | "hybrid";

export interface NextStep {
  id: string;
  type: "course" | "project" | "community";
  cost: "free" | "low";
  format: "online" | "inPerson" | "either";
}

export interface PathwayCluster {
  id: string;
  kind: ClusterKind;
  /** How much each aptitude matters for this cluster (relative weights). */
  aptitudes: Partial<Record<AptitudeId, number>>;
  /** Which passions/themes this cluster serves (relative weights). */
  passions: Partial<Record<PassionId, number>>;
  nextSteps: NextStep[];
  experimentIds: string[];
}

export interface Reason {
  dimension: DimensionId;
  /** Contribution of this dimension to the match (for sorting/explaining). */
  contribution: number;
}

export interface PathwayMatch {
  clusterId: string;
  kind: ClusterKind;
  /** 0..1 — combined fit (needs both aptitude AND passion to be high). */
  fit: number;
  aptitudeFit: number;
  passionFit: number;
  /** Top dimensions that explain the match, strongest first. */
  reasons: Reason[];
  /** For adjacent pathways: the two user strengths this path bridges. */
  bridge?: [DimensionId, DimensionId];
}

export interface PathwayResult {
  core: PathwayMatch[];
  adjacent: PathwayMatch[];
}

// ---------------------------------------------------------------------------
// Micro-experiments & feedback loop
// ---------------------------------------------------------------------------

export interface MicroExperiment {
  id: string;
  durationDays: 7 | 14;
  hoursPerWeek: number;
  cost: "free" | "low";
  format: "online" | "inPerson" | "either";
  /** Dimensions this experiment helps test in real life. */
  tests: DimensionId[];
  clusterIds: string[];
}

export interface ExperimentSuggestion {
  experimentId: string;
  clusterId: string;
  /** Higher = better fit for this person's context and open questions. */
  rank: number;
}

export type ExperimentStatus = "active" | "completed" | "dropped";

export interface ExperimentEntry {
  experimentId: string;
  clusterId: string;
  status: ExperimentStatus;
  startedAt: string; // ISO date
}

/** Short reflection after trying an experiment. All ratings are 1–5. */
export interface CheckIn {
  id: string;
  experimentId: string;
  createdAt: string; // ISO date
  energy: number; // Did it energize or drain you?
  ease: number; // Did it come naturally?
  wantMore: number; // Do you want to go deeper?
  note?: string;
}

// ---------------------------------------------------------------------------
// Persisted user state (what we save / export)
// ---------------------------------------------------------------------------

export const USER_STATE_VERSION = 1;

export interface UserState {
  version: typeof USER_STATE_VERSION;
  createdAt: string;
  updatedAt: string;
  answers: AnswerMap;
  experiments: ExperimentEntry[];
  checkIns: CheckIn[];
  /**
   * Regional layer the person chose manually with the Global / Israel switch.
   * Undefined = not chosen; see `resolveRegionId` for the fallback order.
   */
  regionId?: string;
  /** Opt-in for AI personalization ("Personalize with AI"). Off unless explicitly true. */
  aiConsent?: boolean;
  /**
   * Reactions to Discover "hunches" (see `domain/journey`). UI-only: they steer the live map
   * and which hunch comes next, and are never used for scoring or matching.
   */
  hypotheses?: HypothesisRecord[];
  /** What happened to the optional real-world check in Discover. Never scored. */
  beat?: BeatStatus;
}

// ---------------------------------------------------------------------------
// Discover journey (UI-only state; never scored)
// ---------------------------------------------------------------------------

export type HypothesisReaction = "spotOn" | "close" | "notMe";

export interface HypothesisRecord {
  /** The chapter after which the hunch was shown. */
  checkpoint: ChapterId;
  /** e.g. "pair:aptitude.verbal+passion.artsCulture" or "passion:passion.environment". */
  id: string;
  reaction: HypothesisReaction;
}

export type BeatStatus = "done" | "later" | "skipped";

// ---------------------------------------------------------------------------
// Regional layer (optional local context; never affects Element scoring)
// ---------------------------------------------------------------------------

export type CostTier = "free" | "low" | "subsidized" | "tuition";
export type DeliveryFormat = "online" | "inPerson" | "either";

/**
 * Informational audience tags. We never ask about identity and never filter
 * on these; they only help people spot routes designed with them in mind.
 */
export type RegionalAudience = "arabSociety" | "haredi" | "noMilitaryService" | "newImmigrants" | "periphery";

interface RegionalItemBase {
  id: string;
  /** Life stages this suits. Empty/omitted = any stage. */
  stages?: LifeStage[];
  audiences?: RegionalAudience[];
  /** Official website (domain only) to verify details. */
  officialSite?: string;
  /** Always true for now: details & eligibility change and must be checked. */
  needsVerification: true;
}

export type TrackKind =
  | "university"
  | "academicCollege"
  | "openUniversity"
  | "practicalEngineering"
  | "vocationalTraining"
  | "bootcamp"
  | "preAcademic"
  | "teacherCollege"
  | "artsAcademy"
  | "healthTraining"
  | "serviceTrack";

export type EntryRequirement = "psychometric" | "bagrut" | "portfolio" | "varies" | "none";

/** A way to study or train locally. */
export interface RegionalTrack extends RegionalItemBase {
  kind: TrackKind;
  clusterIds: string[];
  cost: CostTier;
  format: DeliveryFormat;
  entry: EntryRequirement;
}

export type FundingCategory = "national" | "institutional" | "impact" | "postService";
export type FundingBasis = "need" | "merit" | "community" | "service" | "identity";

/** A funding avenue described as a category — never amounts or deadlines. */
export interface FundingAvenue extends RegionalItemBase {
  category: FundingCategory;
  basis: FundingBasis[];
  /** Pathways it is especially relevant to; "all" = any pathway. */
  clusterIds: string[] | "all";
}

export type FrameworkKind = "gapYear" | "service" | "guidance" | "admissions";

/** Transition frameworks around school, service and early adulthood (not tied to a pathway). */
export interface TransitionFramework extends RegionalItemBase {
  kind: FrameworkKind;
}

/** A local low-commitment first step or micro-experiment idea. */
export interface RegionalStep extends RegionalItemBase {
  type: NextStep["type"];
  cost: "free" | "low";
  format: DeliveryFormat;
  clusterIds: string[];
}

// ---------------------------------------------------------------------------
// Market Pulse & Future Outlook (an Opportunity / reality-check layer).
// Never part of Element fit: matching ignores it; it only adds context and
// an optional sort order.
// ---------------------------------------------------------------------------

/** Qualitative demand trajectory. "shifting" = demand is changing shape (e.g. entry level reshaped by AI). */
export type DemandOutlook = "steady" | "growing" | "highDemand" | "shifting";

/** How clear the trend is: mirrors the Element confidence idea for market context. */
export type MarketSignal = "broadConsensus" | "mixedSignals";

export interface MarketOutlook {
  clusterId: string;
  demand: DemandOutlook;
  signal: MarketSignal;
  /** Text IDs: tasks shifting to tools (2–3). Framed as tasks, never "jobs disappearing". */
  automating: string[];
  /** Text IDs: what becomes more valuable and human-critical (2–3). */
  humanCritical: string[];
  /** Emerging sub-tracks / hybrid skills to watch (2–3), optionally linked to another pathway. */
  emerging: { id: string; relatedClusterId?: string }[];
  needsVerification: true;
}

export interface MarketLayer {
  /** ISO month the content was last reviewed. */
  lastReviewed: string;
  outlooks: MarketOutlook[];
}

/** Optional regional nuance for one pathway's outlook (text in regions.json under <region>.market.<clusterId>). */
export interface RegionalMarketNote {
  /** Overrides the global demand where the regional picture clearly differs. */
  demand?: DemandOutlook;
  needsVerification: true;
}

export interface RegionalLayer {
  id: string;
  /** ISO date (month precision) the content was last reviewed. */
  lastReviewed?: string;
  tracks: RegionalTrack[];
  funding: FundingAvenue[];
  frameworks: TransitionFramework[];
  steps: RegionalStep[];
  /** Optional market nuance per pathway cluster. */
  market?: Record<string, RegionalMarketNote>;
}
