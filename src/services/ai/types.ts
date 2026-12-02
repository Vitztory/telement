import type { Analysis, MicroExperiment } from "@/domain";

/**
 * Plug-in point for a future LLM layer.
 *
 * The rule-based engine stays the source of truth for scores and matches; an
 * AI provider can *add* things on top: a personal narrative, follow-up
 * questions, or experiment ideas tailored to free-text check-in notes.
 * Every method may return null, and the UI must work without it.
 */
export interface AIProvider {
  readonly id: string;
  /** A short, warm, non-deterministic reflection on the profile, in the given locale. */
  reflectOnProfile(input: { analysis: Analysis; locale: string }): Promise<string | null>;
  /** Extra experiment ideas beyond the curated list. */
  suggestExperiments(input: { analysis: Analysis; locale: string; clusterId: string }): Promise<Partial<MicroExperiment>[] | null>;
  /** Interpret a free-text check-in note into extra signals (optional). */
  interpretNote(input: { note: string; experimentId: string; locale: string }): Promise<{ dimension: string; weight: number }[] | null>;
}
