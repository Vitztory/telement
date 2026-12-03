import type { MarketLayer } from "@/domain";

/**
 * Market Pulse & Future Outlook (global, first draft).
 *
 * - Qualitative only: demand trajectory + how clear the trend is. No salaries or percentages.
 * - Basis: broad labor-market and future-of-work trends (e.g. OECD, World Economic Forum
 *   Future of Jobs, national employment services), not live job listings.
 * - Never used for Element fit. Wording lives in messages/<locale>/market.json.
 * - Regional nuance lives in content/regions/<region>.ts under `market`.
 */
export const MARKET: MarketLayer = {
  lastReviewed: "2026-12",
  outlooks: [
    { clusterId: "softwareDigital", demand: "shifting", signal: "mixedSignals", automating: ["a1", "a2"], humanCritical: ["h1", "h2", "h3"], emerging: [{ id: "aiProducts", relatedClusterId: "dataResearch" }, { id: "cybersecurity" }, { id: "accessibility", relatedClusterId: "uxResearch" }], needsVerification: true },
    { clusterId: "dataResearch", demand: "growing", signal: "mixedSignals", automating: ["a1", "a2"], humanCritical: ["h1", "h2", "h3"], emerging: [{ id: "aiEvaluation", relatedClusterId: "softwareDigital" }, { id: "climateHealthData", relatedClusterId: "climateSustainability" }, { id: "realWorldResearch" }], needsVerification: true },
    { clusterId: "engineeringMaking", demand: "growing", signal: "broadConsensus", automating: ["a1", "a2"], humanCritical: ["h1", "h2", "h3"], emerging: [{ id: "renewables", relatedClusterId: "climateSustainability" }, { id: "robotics" }, { id: "prototyping", relatedClusterId: "creativeDesign" }], needsVerification: true },
    { clusterId: "healthCare", demand: "highDemand", signal: "broadConsensus", automating: ["a1", "a2"], humanCritical: ["h1", "h2", "h3"], emerging: [{ id: "digitalHealth", relatedClusterId: "softwareDigital" }, { id: "elderCare" }, { id: "prevention" }], needsVerification: true },
    { clusterId: "peoplePsychology", demand: "growing", signal: "broadConsensus", automating: ["a1", "a2"], humanCritical: ["h1", "h2", "h3"], emerging: [{ id: "youthWellbeing", relatedClusterId: "educationLearning" }, { id: "resilience" }, { id: "digitalSupport", relatedClusterId: "uxResearch" }], needsVerification: true },
    { clusterId: "educationLearning", demand: "highDemand", signal: "broadConsensus", automating: ["a1", "a2"], humanCritical: ["h1", "h2", "h3"], emerging: [{ id: "learningDesign", relatedClusterId: "uxResearch" }, { id: "inclusion" }, { id: "aiTeaching" }], needsVerification: true },
    { clusterId: "creativeDesign", demand: "shifting", signal: "mixedSignals", automating: ["a1", "a2"], humanCritical: ["h1", "h2", "h3"], emerging: [{ id: "productDesign", relatedClusterId: "uxResearch" }, { id: "sustainableDesign", relatedClusterId: "climateSustainability" }, { id: "creativeDirection" }], needsVerification: true },
    { clusterId: "mediaStorytelling", demand: "shifting", signal: "mixedSignals", automating: ["a1", "a2"], humanCritical: ["h1", "h2", "h3"], emerging: [{ id: "scienceHealthComms", relatedClusterId: "scienceCommunication" }, { id: "factChecking" }, { id: "creatorEducation", relatedClusterId: "educationLearning" }], needsVerification: true },
    { clusterId: "businessVentures", demand: "steady", signal: "mixedSignals", automating: ["a1", "a2"], humanCritical: ["h1", "h2", "h3"], emerging: [{ id: "aiOperations", relatedClusterId: "softwareDigital" }, { id: "sustainableBusiness", relatedClusterId: "climateSustainability" }, { id: "onlineVentures" }], needsVerification: true },
    { clusterId: "lawPolicy", demand: "steady", signal: "mixedSignals", automating: ["a1", "a2"], humanCritical: ["h1", "h2", "h3"], emerging: [{ id: "techLaw", relatedClusterId: "softwareDigital" }, { id: "climatePolicy", relatedClusterId: "climateSustainability" }, { id: "legalAid", relatedClusterId: "socialEntrepreneurship" }], needsVerification: true },
    { clusterId: "uxResearch", demand: "shifting", signal: "mixedSignals", automating: ["a1", "a2"], humanCritical: ["h1", "h2", "h3"], emerging: [{ id: "aiExperiences", relatedClusterId: "softwareDigital" }, { id: "accessibilityResearch" }, { id: "serviceDesign", relatedClusterId: "healthCare" }], needsVerification: true },
    { clusterId: "climateSustainability", demand: "growing", signal: "broadConsensus", automating: ["a1", "a2"], humanCritical: ["h1", "h2", "h3"], emerging: [{ id: "renewableInstall", relatedClusterId: "engineeringMaking" }, { id: "climateData", relatedClusterId: "dataResearch" }, { id: "foodAgri" }], needsVerification: true },
    { clusterId: "scienceCommunication", demand: "steady", signal: "mixedSignals", automating: ["a1", "a2"], humanCritical: ["h1", "h2", "h3"], emerging: [{ id: "healthComms", relatedClusterId: "healthCare" }, { id: "climateComms", relatedClusterId: "climateSustainability" }, { id: "informalEducation", relatedClusterId: "educationLearning" }], needsVerification: true },
    { clusterId: "socialEntrepreneurship", demand: "steady", signal: "mixedSignals", automating: ["a1", "a2"], humanCritical: ["h1", "h2", "h3"], emerging: [{ id: "impactMeasurement", relatedClusterId: "dataResearch" }, { id: "communityResilience", relatedClusterId: "peoplePsychology" }, { id: "techForGood", relatedClusterId: "softwareDigital" }], needsVerification: true },
  ],
};
