/**
 * AI layer (synthesis & coaching only — never scoring).
 *
 *   domain/ai/brief.ts        builds the anonymized brief (IDs + labels only)
 *   services/ai/schema.ts     shared request/response contracts (Zod)
 *   services/ai/validate.ts   post-validation of AI output (server + client)
 *   services/ai/client.ts     browser: request + localStorage cache + fallback
 *   services/ai/server/*      server-only: config, prompt, Claude provider, rate limit
 *   app/api/ai/insights       the only place the API key is used
 */
export { AI_PROMPT_VERSION, type AIInsights, type AIInsightsResponse } from "./schema";
export { sanitizeInsights } from "./validate";
export { requestInsights, readCachedInsights, fetchAIEnabled, insightsCacheKey } from "./client";
