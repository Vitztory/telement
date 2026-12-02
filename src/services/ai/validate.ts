import type { AIBrief } from "@/domain";
import type { AIInsights } from "./schema";

/**
 * Post-validation of AI output. Runs on the server (after the model) and
 * again on the client (before rendering). Anything that doesn't pass is
 * dropped item by item; the UI then shows the deterministic text instead.
 */
export const AI_LIMITS = {
  paragraphs: 3,
  paragraphChars: 700,
  beliefNoteChars: 400,
  bridgeChars: 350,
  introChars: 300,
  stepChars: 250,
  steps: 3,
} as const;

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** Plain text only: strip markdown markers and collapse whitespace. */
function clean(text: unknown, max: number): string | null {
  if (typeof text !== "string") return null;
  const t = text.replace(/[*_#`>]/g, "").replace(/\s+/g, " ").trim();
  if (!t || t.length > max) return null;
  return t;
}

/** Reflections must not look like scores or verdicts: no digits, no percentages. */
const noNumbers = (t: string | null) => (t && !/[0-9٠-٩%]/.test(t) ? t : null);
/** Experiment steps may mention minutes/days, but never percentages or scores. */
const noPercent = (t: string | null) => (t && !t.includes("%") ? t : null);

export function sanitizeInsights(raw: unknown, brief: AIBrief): AIInsights | null {
  if (!isObj(raw)) return null;
  const L = AI_LIMITS;

  let narrative: AIInsights["narrative"] = null;
  if (isObj(raw.narrative)) {
    const paragraphs = (Array.isArray(raw.narrative.paragraphs) ? raw.narrative.paragraphs : [])
      .map((p) => noNumbers(clean(p, L.paragraphChars)))
      .filter((p): p is string => Boolean(p))
      .slice(0, L.paragraphs);
    const seen = new Set<string>();
    const beliefNotes = (Array.isArray(raw.narrative.beliefNotes) ? raw.narrative.beliefNotes : [])
      .filter(isObj)
      .flatMap((n) => {
        const id = n.beliefId;
        const text = noNumbers(clean(n.text, L.beliefNoteChars));
        if (typeof id !== "string" || !brief.limitingBeliefs.includes(id) || seen.has(id) || !text) return [];
        seen.add(id);
        return [{ beliefId: id, text }];
      });
    if (paragraphs.length) narrative = { paragraphs, beliefNotes };
  }

  const allowedClusters = new Set(brief.pathways.map((p) => p.clusterId));
  const seenClusters = new Set<string>();
  const bridges = (Array.isArray(raw.bridges) ? raw.bridges : []).filter(isObj).flatMap((b) => {
    const id = b.clusterId;
    const text = noNumbers(clean(b.text, L.bridgeChars));
    if (typeof id !== "string" || !allowedClusters.has(id) || seenClusters.has(id) || !text) return [];
    seenClusters.add(id);
    return [{ clusterId: id, text }];
  });

  const seenExp = new Set<string>();
  const experimentPrompts = (Array.isArray(raw.experimentPrompts) ? raw.experimentPrompts : []).filter(isObj).flatMap((e) => {
    const id = e.experimentId;
    const intro = noPercent(clean(e.intro, L.introChars));
    const steps = (Array.isArray(e.steps) ? e.steps : [])
      .map((s) => noPercent(clean(s, L.stepChars)))
      .filter((s): s is string => Boolean(s))
      .slice(0, L.steps);
    if (typeof id !== "string" || !brief.experimentIds.includes(id) || seenExp.has(id) || !intro || steps.length !== L.steps) return [];
    seenExp.add(id);
    return [{ experimentId: id, intro, steps }];
  });

  if (!narrative && !bridges.length && !experimentPrompts.length) return null;
  return { narrative, bridges, experimentPrompts };
}
