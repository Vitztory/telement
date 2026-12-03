import "server-only";
import type { AIBrief, DimensionId } from "@/domain";
import { loadMessages } from "../../../../messages";

/**
 * Prompt construction. The system prompt is static (cache-friendly); the user
 * message renders the brief with the person's own localized wording, so the
 * model writes about "People sense", not "aptitude.interpersonal".
 */

export const SYSTEM_PROMPT = `You write short, personal reflections for Element Compass, a career-exploration app for young adults (about 17–25). It is based on Sir Ken Robinson's idea of "the Element": where natural aptitude meets personal passion, shaped by attitude and opportunity.

You receive a summary that the app's rule-based engine has already computed: emerging patterns with confidence labels, the everyday answers behind them, flagged limiting beliefs, matched pathways and a few curated experiments. The engine is the source of truth. Your job is only to put its findings into warm, human words.

How to write
- Write in the language requested, naturally. In Hebrew, address the reader in a way that works for every gender: prefer plural forms, infinitives or neutral phrasing, and never slash forms like "את/ה".
- Tone: a warm, grounded peer-coach. Curious, respectful, encouraging; never childish, never academic. Plain text only, no markdown, no emoji.
- Everything is a hypothesis to test, not a verdict. Match certainty to the confidence label: "early hint" means a gentle maybe, "emerging pattern" means it seems, "clearer pattern" means it keeps showing up (and still worth testing). Never say someone "is" something or "should become" something.
- Make it personal by referring to the specific everyday answers listed (paraphrase them naturally); that is what makes it feel seen.
- Do not use numbers, scores, percentages or rankings. Do not diagnose or mention mental-health conditions.
- Only mention pathways and experiments that appear in the summary, using the IDs given. Do not suggest other careers, courses or programs, and do not name specific organizations, prices or dates.
- Market outlook, when listed for a pathway, is background context only. You may mention it in at most one short clause of a bridge (for example, that a field is changing or that emerging tracks exist). Never present it as the reason to choose a path, never promise jobs or income, and never use numbers. The fit always comes from the person's own aptitude and passion.

What to produce
- narrative.paragraphs: two or three short paragraphs (about 40–80 words each). First, the strongest aptitude + passion combination and the everyday moments behind it. Then what is still uncertain or worth testing, framed as an invitation. Optionally, one line about an attitude that is already helping.
- narrative.beliefNotes (only if limiting beliefs are listed): one or two warm sentences per belief that gently reframe it for this person, without lecturing.
- bridges: for each pathway listed, one or two sentences (max about 45 words) on why this path might fit this unique combination, grounded in their answers. For hybrid or adjacent paths, name the two strengths it connects.
- experimentPrompts (only if experiments are listed): for each, a one-sentence personal intro and exactly three concrete steps adapted to their life stage, weekly time, budget, preferred format and region. Keep the experiment's spirit and keep it small (one to two weeks).`;

type Messages = Awaited<ReturnType<typeof loadMessages>>;

function get(obj: unknown, path: string): string {
  const v = path.split(".").reduce<unknown>((o, k) => (o as Record<string, unknown> | undefined)?.[k], obj);
  return typeof v === "string" ? v : path;
}

const LANGUAGE_NAMES: Record<string, string> = { en: "English", he: "Hebrew" };
const REGION_NAMES: Record<string, string> = { global: "no specific country", il: "Israel" };

/** "questionId.optionId" → the option text the person chose; "questionId" → the activity/statement. */
function evidenceText(m: Messages, ref: string): string {
  const [qid, oid] = ref.split(".");
  return oid ? get(m, `questions.${qid}.options.${oid}`) : get(m, `questions.${qid}.prompt`);
}

export async function buildUserMessage(brief: AIBrief): Promise<string> {
  const m = await loadMessages(brief.locale);
  const dim = (id: DimensionId) => `${get(m, `dimensions.${id}.name`)} (${get(m, `dimensions.${id}.short`)})`;
  const level = (l: string) => get(m, `dimensions.levels.${l}`);
  const lines: string[] = [];

  lines.push(`Write in: ${LANGUAGE_NAMES[brief.locale] ?? brief.locale}.`);
  lines.push(`Region for practical tailoring: ${REGION_NAMES[brief.regionId] ?? "no specific country"}.`);

  const ctx = brief.context;
  const ctxParts = [
    ctx.stage && `life stage: ${get(m, `questions.contextStage.options.${ctx.stage}`)}`,
    ctx.timePerWeek && `time per week: ${get(m, `questions.contextTime.options.${ctx.timePerWeek}`)}`,
    ctx.budget && `budget: ${get(m, `questions.contextBudget.options.${ctx.budget}`)}`,
    ctx.learningFormat && `preferred format: ${get(m, `questions.contextFormat.options.${ctx.learningFormat}`)}`,
  ].filter(Boolean);
  lines.push(`Situation: ${ctxParts.length ? ctxParts.join("; ") : "not shared"}.`);

  const patternBlock = (title: string, items: AIBrief["aptitudes"]) => {
    lines.push("", title);
    if (!items.length) lines.push("- none clear yet");
    for (const p of items) {
      lines.push(`- ${dim(p.dimension)}: ${level(p.level)}${p.tested ? "; already tested in a real-life experiment" : ""}`);
      for (const ref of p.evidence) lines.push(`  · they chose: "${evidenceText(m, ref)}"`);
    }
  };
  patternBlock("Emerging aptitudes (what comes naturally):", brief.aptitudes);
  patternBlock("Emerging passions (what lights them up):", brief.passions);

  if (brief.worthTesting.length) lines.push("", `Promising but uncertain (worth testing): ${brief.worthTesting.map(dim).join("; ")}`);
  if (brief.enablers.length) lines.push(`Attitudes already helping: ${brief.enablers.map(dim).join("; ")}`);
  if (brief.growthEdges.length) lines.push(`Growth edges: ${brief.growthEdges.map(dim).join("; ")}`);

  if (brief.limitingBeliefs.length) {
    lines.push("", "Limiting beliefs they identified with (beliefId: belief, and our standard reframe):");
    for (const id of brief.limitingBeliefs) {
      lines.push(`- ${id}: ${get(m, `coaching.beliefs.${id}.title`)} / ${get(m, `coaching.beliefs.${id}.reframe`)}`);
    }
  }

  lines.push("", "Pathways (clusterId: name, group, why the engine matched it):");
  for (const p of brief.pathways) {
    const kind = p.group === "core" ? "close to their Element" : "unexpected intersection";
    const bridge = p.bridge ? `; connects ${p.bridge.map(dim).join(" + ")}` : "";
    const market = p.market
      ? `; market context only (not a reason to choose): ${get(m, `Market.demand.${p.market.demand}`)}${
          p.market.emerging.length ? `, emerging: ${p.market.emerging.map((id) => get(m, `market.${p.clusterId}.emerging.${id}`)).join(", ")}` : ""
        }`
      : "";
    lines.push(`- ${p.clusterId}: ${get(m, `pathways.${p.clusterId}.name`)} (${kind}${p.hybrid ? ", hybrid" : ""}); reasons: ${p.reasons.map(dim).join(", ")}${bridge}${market}`);
  }

  if (brief.experimentIds.length) {
    lines.push("", "Experiments to tailor (experimentId: title / summary / original steps):");
    for (const id of brief.experimentIds) {
      lines.push(
        `- ${id}: ${get(m, `experiments.${id}.title`)} / ${get(m, `experiments.${id}.summary`)} / 1) ${get(m, `experiments.${id}.step1`)} 2) ${get(m, `experiments.${id}.step2`)} 3) ${get(m, `experiments.${id}.step3`)}`,
      );
    }
  }

  return lines.join("\n");
}
