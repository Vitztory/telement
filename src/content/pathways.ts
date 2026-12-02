import type { PathwayCluster } from "@/domain";

/**
 * Pathway clusters: 10 "core" families + 4 "hybrid" intersections.
 *
 * - `aptitudes` / `passions`: relative weights (1 = helpful, 2 = important, 3 = central).
 *   A cluster's "main" dimensions (weight ≥ 2) are used to spot novel adjacent paths.
 * - `nextSteps`: low-commitment ways in (text in messages/<locale>/pathways.json).
 * - `experimentIds`: 1–2 week micro-experiments (see experiments.ts).
 *
 * Names, descriptions, example study tracks and roles live in the locale files.
 * Country-specific additions belong in content/regions, not here.
 */
export const CLUSTERS: PathwayCluster[] = [
  // ----- Core clusters -----------------------------------------------------
  {
    id: "softwareDigital",
    kind: "core",
    aptitudes: { technical: 3, analytical: 2, creative: 1 },
    passions: { techInnovation: 3, businessEnterprise: 1 },
    nextSteps: [
      { id: "course", type: "course", cost: "free", format: "online" },
      { id: "project", type: "project", cost: "free", format: "online" },
      { id: "community", type: "community", cost: "free", format: "either" },
    ],
    experimentIds: ["tinyApp", "automateTask", "usabilityTest"],
  },
  {
    id: "dataResearch",
    kind: "core",
    aptitudes: { analytical: 3, technical: 2, organizing: 1 },
    passions: { scienceDiscovery: 2, techInnovation: 1, socialJustice: 1 },
    nextSteps: [
      { id: "course", type: "course", cost: "free", format: "online" },
      { id: "project", type: "project", cost: "free", format: "online" },
      { id: "community", type: "community", cost: "free", format: "online" },
    ],
    experimentIds: ["dataStory", "miniResearch", "automateTask"],
  },
  {
    id: "engineeringMaking",
    kind: "core",
    aptitudes: { handsOn: 3, technical: 2, visual: 2, analytical: 1 },
    passions: { techInnovation: 2, environment: 1 },
    nextSteps: [
      { id: "course", type: "course", cost: "free", format: "online" },
      { id: "project", type: "project", cost: "low", format: "inPerson" },
      { id: "community", type: "community", cost: "low", format: "inPerson" },
    ],
    experimentIds: ["makerChallenge", "repairSprint"],
  },
  {
    id: "healthCare",
    kind: "core",
    aptitudes: { interpersonal: 3, handsOn: 2, analytical: 1 },
    passions: { healthWellbeing: 3, scienceDiscovery: 1 },
    nextSteps: [
      { id: "course", type: "course", cost: "low", format: "inPerson" },
      { id: "project", type: "project", cost: "free", format: "inPerson" },
      { id: "community", type: "community", cost: "free", format: "inPerson" },
    ],
    experimentIds: ["healthShadow", "firstAid", "careVolunteer"],
  },
  {
    id: "peoplePsychology",
    kind: "core",
    aptitudes: { interpersonal: 3, verbal: 2, analytical: 1 },
    passions: { healthWellbeing: 2, learningGrowth: 2, socialJustice: 1 },
    nextSteps: [
      { id: "course", type: "course", cost: "free", format: "online" },
      { id: "project", type: "project", cost: "free", format: "either" },
      { id: "community", type: "community", cost: "free", format: "either" },
    ],
    experimentIds: ["listeningPractice", "psychCourse", "careVolunteer"],
  },
  {
    id: "educationLearning",
    kind: "core",
    aptitudes: { interpersonal: 3, verbal: 2, organizing: 1, creative: 1 },
    passions: { learningGrowth: 3, socialJustice: 1 },
    nextSteps: [
      { id: "course", type: "course", cost: "free", format: "online" },
      { id: "project", type: "project", cost: "free", format: "either" },
      { id: "community", type: "community", cost: "free", format: "inPerson" },
    ],
    experimentIds: ["teachSkill", "tutorVolunteer"],
  },
  {
    id: "creativeDesign",
    kind: "core",
    aptitudes: { creative: 3, visual: 3, technical: 1 },
    passions: { artsCulture: 3, techInnovation: 1 },
    nextSteps: [
      { id: "course", type: "course", cost: "free", format: "online" },
      { id: "project", type: "project", cost: "free", format: "either" },
      { id: "community", type: "community", cost: "free", format: "either" },
    ],
    experimentIds: ["redesignChallenge", "creativeSprint"],
  },
  {
    id: "mediaStorytelling",
    kind: "core",
    aptitudes: { verbal: 3, creative: 2, interpersonal: 1 },
    passions: { artsCulture: 2, socialJustice: 2 },
    nextSteps: [
      { id: "course", type: "course", cost: "free", format: "online" },
      { id: "project", type: "project", cost: "free", format: "either" },
      { id: "community", type: "community", cost: "free", format: "either" },
    ],
    experimentIds: ["miniPodcast", "writePublish", "creativeSprint"],
  },
  {
    id: "businessVentures",
    kind: "core",
    aptitudes: { organizing: 2, interpersonal: 2, verbal: 1, analytical: 1 },
    passions: { businessEnterprise: 3, techInnovation: 1 },
    nextSteps: [
      { id: "course", type: "course", cost: "free", format: "online" },
      { id: "project", type: "project", cost: "low", format: "either" },
      { id: "community", type: "community", cost: "free", format: "either" },
    ],
    experimentIds: ["microBusiness", "founderInterviews"],
  },
  {
    id: "lawPolicy",
    kind: "core",
    aptitudes: { verbal: 3, analytical: 2, interpersonal: 1 },
    passions: { socialJustice: 3, environment: 1 },
    nextSteps: [
      { id: "course", type: "course", cost: "free", format: "online" },
      { id: "project", type: "project", cost: "free", format: "either" },
      { id: "community", type: "community", cost: "free", format: "inPerson" },
    ],
    experimentIds: ["publicMeeting", "campaignSprint", "problemMap"],
  },

  // ----- Hybrid clusters ("you might not know this exists") ---------------
  {
    id: "uxResearch",
    kind: "hybrid",
    aptitudes: { interpersonal: 2, creative: 2, analytical: 2, visual: 1 },
    passions: { techInnovation: 2, healthWellbeing: 1, artsCulture: 1 },
    nextSteps: [
      { id: "course", type: "course", cost: "free", format: "online" },
      { id: "project", type: "project", cost: "free", format: "either" },
      { id: "community", type: "community", cost: "free", format: "online" },
    ],
    experimentIds: ["usabilityTest", "redesignChallenge"],
  },
  {
    id: "climateSustainability",
    kind: "hybrid",
    aptitudes: { analytical: 2, handsOn: 2, technical: 1, organizing: 1 },
    passions: { environment: 3, techInnovation: 1, businessEnterprise: 1 },
    nextSteps: [
      { id: "course", type: "course", cost: "free", format: "online" },
      { id: "project", type: "project", cost: "free", format: "inPerson" },
      { id: "community", type: "community", cost: "free", format: "either" },
    ],
    experimentIds: ["footprintAudit", "natureVolunteer", "dataStory"],
  },
  {
    id: "scienceCommunication",
    kind: "hybrid",
    aptitudes: { verbal: 3, creative: 2, analytical: 1 },
    passions: { scienceDiscovery: 3, learningGrowth: 2 },
    nextSteps: [
      { id: "course", type: "course", cost: "free", format: "online" },
      { id: "project", type: "project", cost: "free", format: "online" },
      { id: "community", type: "community", cost: "free", format: "either" },
    ],
    experimentIds: ["explainScience", "miniPodcast", "teachSkill"],
  },
  {
    id: "socialEntrepreneurship",
    kind: "hybrid",
    aptitudes: { organizing: 2, interpersonal: 2, creative: 1 },
    passions: { socialJustice: 2, businessEnterprise: 2, environment: 1 },
    nextSteps: [
      { id: "course", type: "course", cost: "free", format: "online" },
      { id: "project", type: "project", cost: "free", format: "inPerson" },
      { id: "community", type: "community", cost: "free", format: "either" },
    ],
    experimentIds: ["problemMap", "microBusiness", "campaignSprint"],
  },
];
