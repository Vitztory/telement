import type { AIProvider } from "./types";

/** Default provider: no AI. Keeps the app fully functional and offline-friendly. */
export const noopAIProvider: AIProvider = {
  id: "none",
  reflectOnProfile: async () => null,
  suggestExperiments: async () => null,
  interpretNote: async () => null,
};
