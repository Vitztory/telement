export type { AIProvider } from "./types";
import { noopAIProvider } from "./noopProvider";

/**
 * Later: return an LLM-backed provider (calling a server route so API keys
 * never reach the browser), selected by environment config.
 */
export const aiProvider = noopAIProvider;
