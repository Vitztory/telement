import type { RegionalLayer } from "@/domain";

/**
 * Israel regional layer.
 *
 * - Structure only: all wording lives in messages/<locale>/regions.json under "il".
 * - Items are a shared catalog tagged with pathways (clusterIds) and life stages,
 *   so one route (e.g. the Open University) can serve many pathways.
 * - No amounts or deadlines. Every item is marked needsVerification and the UI
 *   reminds people to check official sources.
 * - Audience tags are informational only: we never ask about identity and never
 *   filter on them. Many routes don't assume military service.
 */

const ALL_ACADEMIC = [
  "softwareDigital",
  "dataResearch",
  "engineeringMaking",
  "healthCare",
  "peoplePsychology",
  "educationLearning",
  "creativeDesign",
  "mediaStorytelling",
  "businessVentures",
  "lawPolicy",
  "uxResearch",
  "climateSustainability",
  "scienceCommunication",
  "socialEntrepreneurship",
];

const v = { needsVerification: true } as const;

export const ISRAEL: RegionalLayer = {
  id: "il",
  lastReviewed: "2026-12",

  // ---------------------------------------------------------------------
  // Ways to study or train
  // ---------------------------------------------------------------------
  tracks: [
    {
      id: "researchUniversity",
      kind: "university",
      clusterIds: ["dataResearch", "softwareDigital", "engineeringMaking", "healthCare", "peoplePsychology", "lawPolicy", "scienceCommunication", "climateSustainability", "uxResearch"],
      stages: ["school", "gapOrService", "working"],
      cost: "tuition",
      format: "inPerson",
      entry: "psychometric",
      officialSite: "che.org.il",
      ...v,
    },
    {
      id: "academicCollege",
      kind: "academicCollege",
      clusterIds: ["businessVentures", "softwareDigital", "engineeringMaking", "peoplePsychology", "lawPolicy", "mediaStorytelling", "socialEntrepreneurship", "healthCare", "uxResearch"],
      stages: ["gapOrService", "working"],
      audiences: ["periphery"],
      cost: "tuition",
      format: "inPerson",
      entry: "varies",
      officialSite: "che.org.il",
      ...v,
    },
    {
      id: "openUniversity",
      kind: "openUniversity",
      clusterIds: ALL_ACADEMIC,
      stages: ["school", "gapOrService", "working", "studying"],
      audiences: ["noMilitaryService"],
      cost: "tuition",
      format: "either",
      entry: "none",
      officialSite: "openu.ac.il",
      ...v,
    },
    {
      id: "preAcademic",
      kind: "preAcademic",
      clusterIds: ALL_ACADEMIC,
      stages: ["gapOrService", "working"],
      audiences: ["noMilitaryService", "newImmigrants", "periphery"],
      cost: "subsidized",
      format: "inPerson",
      entry: "none",
      ...v,
    },
    {
      id: "arabStudentPrep",
      kind: "preAcademic",
      clusterIds: ALL_ACADEMIC,
      stages: ["school", "gapOrService", "working"],
      audiences: ["arabSociety", "noMilitaryService"],
      cost: "subsidized",
      format: "inPerson",
      entry: "none",
      officialSite: "che.org.il",
      ...v,
    },
    {
      id: "harediAcademic",
      kind: "academicCollege",
      clusterIds: ["softwareDigital", "dataResearch", "healthCare", "educationLearning", "businessVentures", "peoplePsychology", "engineeringMaking", "lawPolicy"],
      stages: ["gapOrService", "working", "studying"],
      audiences: ["haredi", "noMilitaryService"],
      cost: "subsidized",
      format: "inPerson",
      entry: "varies",
      officialSite: "che.org.il",
      ...v,
    },
    {
      id: "practicalEngineering",
      kind: "practicalEngineering",
      clusterIds: ["engineeringMaking", "softwareDigital", "climateSustainability", "creativeDesign"],
      stages: ["school", "gapOrService", "working"],
      cost: "subsidized",
      format: "inPerson",
      entry: "bagrut",
      ...v,
    },
    {
      id: "vocationalTraining",
      kind: "vocationalTraining",
      clusterIds: ["engineeringMaking", "healthCare", "businessVentures", "creativeDesign", "climateSustainability", "softwareDigital"],
      stages: ["gapOrService", "working"],
      audiences: ["noMilitaryService", "arabSociety", "haredi"],
      cost: "subsidized",
      format: "either",
      entry: "none",
      ...v,
    },
    {
      id: "techBootcamp",
      kind: "bootcamp",
      clusterIds: ["softwareDigital", "dataResearch", "uxResearch"],
      stages: ["gapOrService", "working"],
      audiences: ["arabSociety", "haredi", "periphery"],
      cost: "low",
      format: "either",
      entry: "varies",
      ...v,
    },
    {
      id: "teacherCollege",
      kind: "teacherCollege",
      clusterIds: ["educationLearning", "scienceCommunication", "peoplePsychology"],
      stages: ["school", "gapOrService", "working"],
      audiences: ["arabSociety", "haredi"],
      cost: "tuition",
      format: "inPerson",
      entry: "varies",
      ...v,
    },
    {
      id: "artsAcademy",
      kind: "artsAcademy",
      clusterIds: ["creativeDesign", "mediaStorytelling", "uxResearch"],
      stages: ["school", "gapOrService", "working"],
      cost: "tuition",
      format: "inPerson",
      entry: "portfolio",
      ...v,
    },
    {
      id: "healthProfessions",
      kind: "healthTraining",
      clusterIds: ["healthCare", "peoplePsychology"],
      stages: ["school", "gapOrService", "working"],
      cost: "tuition",
      format: "inPerson",
      entry: "varies",
      officialSite: "health.gov.il",
      ...v,
    },
    {
      id: "serviceRoles",
      kind: "serviceTrack",
      clusterIds: ALL_ACADEMIC,
      stages: ["school"],
      audiences: ["noMilitaryService"],
      cost: "free",
      format: "inPerson",
      entry: "none",
      ...v,
    },
  ],

  // ---------------------------------------------------------------------
  // Funding avenues (categories, never amounts or deadlines)
  // ---------------------------------------------------------------------
  funding: [
    {
      id: "dischargedSoldiersFund",
      category: "postService",
      basis: ["service"],
      clusterIds: "all",
      stages: ["gapOrService", "studying", "working"],
      officialSite: "hachvana.mod.gov.il",
      ...v,
    },
    {
      id: "institutionalScholarships",
      category: "institutional",
      basis: ["need", "merit"],
      clusterIds: "all",
      stages: ["studying", "gapOrService", "working"],
      ...v,
    },
    {
      id: "perach",
      category: "impact",
      basis: ["community"],
      clusterIds: ["educationLearning", "peoplePsychology", "socialEntrepreneurship", "scienceCommunication"],
      stages: ["studying"],
      officialSite: "perach.org.il",
      ...v,
    },
    {
      id: "communityScholarships",
      category: "impact",
      basis: ["community"],
      clusterIds: "all",
      stages: ["studying"],
      ...v,
    },
    {
      id: "underrepresentedSupport",
      category: "national",
      basis: ["identity", "need"],
      clusterIds: "all",
      stages: ["school", "gapOrService", "studying"],
      audiences: ["arabSociety", "haredi", "newImmigrants"],
      officialSite: "che.org.il",
      ...v,
    },
    {
      id: "atidim",
      category: "impact",
      basis: ["merit", "need"],
      clusterIds: ["engineeringMaking", "softwareDigital", "healthCare", "dataResearch"],
      stages: ["school", "gapOrService"],
      audiences: ["periphery"],
      ...v,
    },
    {
      id: "vocationalSubsidy",
      category: "national",
      basis: ["need"],
      clusterIds: ["engineeringMaking", "healthCare", "businessVentures", "creativeDesign", "climateSustainability", "softwareDigital"],
      stages: ["gapOrService", "working"],
      ...v,
    },
  ],

  // ---------------------------------------------------------------------
  // Transition frameworks (shown by life stage, not by pathway)
  // ---------------------------------------------------------------------
  frameworks: [
    { id: "preMilitaryMechina", kind: "gapYear", stages: ["school"], ...v },
    { id: "serviceYear", kind: "gapYear", stages: ["school"], ...v },
    { id: "nationalCivicService", kind: "service", stages: ["school", "gapOrService"], audiences: ["noMilitaryService", "arabSociety", "haredi"], ...v },
    { id: "militaryService", kind: "service", stages: ["school"], ...v },
    { id: "admissionsExams", kind: "admissions", stages: ["school", "gapOrService", "working"], officialSite: "nite.org.il", ...v },
    { id: "dischargedGuidance", kind: "guidance", stages: ["gapOrService", "studying"], officialSite: "hachvana.mod.gov.il", ...v },
    { id: "youngAdultCenters", kind: "guidance", stages: ["gapOrService", "working", "studying", "school"], ...v },
    { id: "employmentCenters", kind: "guidance", stages: ["gapOrService", "working"], audiences: ["arabSociety", "haredi"], ...v },
  ],

  // Market nuance per pathway (text in regions.json under il.market). Never affects Element fit.
  market: {
    healthCare: { demand: "highDemand", ...v },
    peoplePsychology: { demand: "highDemand", ...v },
    educationLearning: { demand: "highDemand", ...v },
    engineeringMaking: { demand: "growing", ...v },
    climateSustainability: { demand: "growing", ...v },
    softwareDigital: { ...v },
  },

  // ---------------------------------------------------------------------
  // Local first steps & micro-experiment ideas
  // ---------------------------------------------------------------------
  steps: [
    { id: "openDay", type: "project", cost: "free", format: "inPerson", clusterIds: ALL_ACADEMIC, stages: ["school", "gapOrService", "working"], ...v },
    { id: "singleOpenUCourse", type: "course", cost: "low", format: "either", clusterIds: ALL_ACADEMIC, ...v },
    { id: "youthCenterSession", type: "community", cost: "free", format: "inPerson", clusterIds: ALL_ACADEMIC, stages: ["gapOrService", "working", "school"], ...v },
    { id: "techMeetup", type: "community", cost: "free", format: "either", clusterIds: ["softwareDigital", "dataResearch", "uxResearch"], ...v },
    { id: "makerspace", type: "project", cost: "low", format: "inPerson", clusterIds: ["engineeringMaking", "creativeDesign"], ...v },
    { id: "mdaVolunteer", type: "community", cost: "free", format: "inPerson", clusterIds: ["healthCare"], officialSite: "mdais.org", ...v },
    { id: "eranVolunteer", type: "community", cost: "free", format: "either", clusterIds: ["peoplePsychology"], ...v },
    { id: "youthMovementGuide", type: "community", cost: "free", format: "inPerson", clusterIds: ["educationLearning", "peoplePsychology", "socialEntrepreneurship"], stages: ["school", "gapOrService", "studying"], ...v },
    { id: "natureVolunteerIL", type: "community", cost: "free", format: "inPerson", clusterIds: ["climateSustainability"], ...v },
    { id: "knessetCommittee", type: "project", cost: "free", format: "either", clusterIds: ["lawPolicy"], officialSite: "knesset.gov.il", ...v },
    { id: "entrepreneurshipCenter", type: "community", cost: "free", format: "inPerson", clusterIds: ["businessVentures", "socialEntrepreneurship"], ...v },
    { id: "localMedia", type: "project", cost: "free", format: "either", clusterIds: ["mediaStorytelling"], ...v },
    { id: "scienceMuseum", type: "community", cost: "low", format: "inPerson", clusterIds: ["scienceCommunication"], ...v },
    { id: "graduateShows", type: "project", cost: "free", format: "inPerson", clusterIds: ["creativeDesign", "uxResearch", "mediaStorytelling"], ...v },
    { id: "ngoVolunteerIL", type: "community", cost: "free", format: "either", clusterIds: ["socialEntrepreneurship", "lawPolicy", "peoplePsychology"], ...v },
  ],
};
