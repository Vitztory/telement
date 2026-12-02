import type { MicroExperiment } from "@/domain";

/**
 * Micro-experiments: small, real-world tests (1–2 weeks) that turn a
 * hypothesis ("maybe I like X") into evidence. `tests` lists the dimensions
 * a check-in afterwards will refine. Text lives in messages/<locale>/experiments.json.
 */
export const EXPERIMENTS: MicroExperiment[] = [
  { id: "tinyApp", durationDays: 14, hoursPerWeek: 3, cost: "free", format: "online", tests: ["aptitude.technical", "passion.techInnovation"], clusterIds: ["softwareDigital"] },
  { id: "automateTask", durationDays: 7, hoursPerWeek: 2, cost: "free", format: "online", tests: ["aptitude.technical", "aptitude.analytical"], clusterIds: ["softwareDigital", "dataResearch"] },
  { id: "dataStory", durationDays: 7, hoursPerWeek: 3, cost: "free", format: "online", tests: ["aptitude.analytical", "passion.scienceDiscovery"], clusterIds: ["dataResearch", "climateSustainability"] },
  { id: "miniResearch", durationDays: 14, hoursPerWeek: 3, cost: "free", format: "either", tests: ["aptitude.analytical", "passion.scienceDiscovery"], clusterIds: ["dataResearch"] },
  { id: "makerChallenge", durationDays: 14, hoursPerWeek: 4, cost: "low", format: "inPerson", tests: ["aptitude.handsOn", "passion.techInnovation"], clusterIds: ["engineeringMaking"] },
  { id: "repairSprint", durationDays: 7, hoursPerWeek: 3, cost: "free", format: "inPerson", tests: ["aptitude.handsOn", "aptitude.technical"], clusterIds: ["engineeringMaking"] },
  { id: "healthShadow", durationDays: 14, hoursPerWeek: 3, cost: "free", format: "inPerson", tests: ["aptitude.interpersonal", "passion.healthWellbeing"], clusterIds: ["healthCare"] },
  { id: "firstAid", durationDays: 7, hoursPerWeek: 4, cost: "low", format: "inPerson", tests: ["aptitude.handsOn", "passion.healthWellbeing"], clusterIds: ["healthCare"] },
  { id: "careVolunteer", durationDays: 14, hoursPerWeek: 3, cost: "free", format: "inPerson", tests: ["aptitude.interpersonal", "passion.healthWellbeing"], clusterIds: ["healthCare", "peoplePsychology"] },
  { id: "listeningPractice", durationDays: 7, hoursPerWeek: 2, cost: "free", format: "either", tests: ["aptitude.interpersonal", "passion.healthWellbeing"], clusterIds: ["peoplePsychology"] },
  { id: "psychCourse", durationDays: 14, hoursPerWeek: 3, cost: "free", format: "online", tests: ["aptitude.analytical", "passion.healthWellbeing"], clusterIds: ["peoplePsychology"] },
  { id: "teachSkill", durationDays: 7, hoursPerWeek: 2, cost: "free", format: "either", tests: ["aptitude.verbal", "passion.learningGrowth"], clusterIds: ["educationLearning", "scienceCommunication"] },
  { id: "tutorVolunteer", durationDays: 14, hoursPerWeek: 3, cost: "free", format: "either", tests: ["aptitude.interpersonal", "passion.learningGrowth"], clusterIds: ["educationLearning"] },
  { id: "redesignChallenge", durationDays: 7, hoursPerWeek: 3, cost: "free", format: "either", tests: ["aptitude.visual", "passion.artsCulture"], clusterIds: ["creativeDesign", "uxResearch"] },
  { id: "creativeSprint", durationDays: 14, hoursPerWeek: 3, cost: "free", format: "either", tests: ["aptitude.creative", "passion.artsCulture"], clusterIds: ["creativeDesign", "mediaStorytelling"] },
  { id: "miniPodcast", durationDays: 14, hoursPerWeek: 3, cost: "free", format: "either", tests: ["aptitude.verbal", "passion.artsCulture"], clusterIds: ["mediaStorytelling", "scienceCommunication"] },
  { id: "writePublish", durationDays: 14, hoursPerWeek: 3, cost: "free", format: "online", tests: ["aptitude.verbal", "passion.socialJustice"], clusterIds: ["mediaStorytelling"] },
  { id: "microBusiness", durationDays: 14, hoursPerWeek: 4, cost: "low", format: "either", tests: ["aptitude.organizing", "passion.businessEnterprise"], clusterIds: ["businessVentures", "socialEntrepreneurship"] },
  { id: "founderInterviews", durationDays: 7, hoursPerWeek: 2, cost: "free", format: "either", tests: ["aptitude.interpersonal", "passion.businessEnterprise"], clusterIds: ["businessVentures"] },
  { id: "campaignSprint", durationDays: 14, hoursPerWeek: 4, cost: "free", format: "either", tests: ["aptitude.verbal", "passion.socialJustice"], clusterIds: ["lawPolicy", "socialEntrepreneurship"] },
  { id: "publicMeeting", durationDays: 7, hoursPerWeek: 3, cost: "free", format: "inPerson", tests: ["aptitude.analytical", "passion.socialJustice"], clusterIds: ["lawPolicy"] },
  { id: "problemMap", durationDays: 14, hoursPerWeek: 3, cost: "free", format: "inPerson", tests: ["aptitude.interpersonal", "passion.socialJustice"], clusterIds: ["socialEntrepreneurship", "lawPolicy"] },
  { id: "usabilityTest", durationDays: 7, hoursPerWeek: 3, cost: "free", format: "either", tests: ["aptitude.interpersonal", "passion.techInnovation"], clusterIds: ["uxResearch", "softwareDigital"] },
  { id: "footprintAudit", durationDays: 7, hoursPerWeek: 3, cost: "free", format: "inPerson", tests: ["aptitude.analytical", "passion.environment"], clusterIds: ["climateSustainability"] },
  { id: "natureVolunteer", durationDays: 14, hoursPerWeek: 3, cost: "free", format: "inPerson", tests: ["aptitude.handsOn", "passion.environment"], clusterIds: ["climateSustainability"] },
  { id: "explainScience", durationDays: 7, hoursPerWeek: 2, cost: "free", format: "either", tests: ["aptitude.verbal", "passion.scienceDiscovery"], clusterIds: ["scienceCommunication"] },
];
