import type { AnswerMap, Chapter, ChapterId } from "../types";
import { HUNCH_CHECKPOINTS } from "./hypotheses";

/** The Discover journey as a flat list of steps: chapters, hunches, one real-world beat, finish. */

export type JourneyStep =
  | { type: "intro"; chapter: ChapterId; chapterIndex: number }
  | { type: "question"; questionId: string; chapterIndex: number; indexInChapter: number; chapterSize: number }
  | { type: "hunch"; checkpoint: ChapterId; chapterIndex: number; hunchIndex: number }
  | { type: "beat"; chapterIndex: number }
  | { type: "finish" };

/** The optional 5–10 minute real-world check sits right before this chapter. */
export const BEAT_BEFORE: ChapterId = "strengths";

export function buildJourney(chapters: Chapter[], opts: { hunchesAfter?: ChapterId[]; beatBefore?: ChapterId } = {}): JourneyStep[] {
  const hunchesAfter = opts.hunchesAfter ?? HUNCH_CHECKPOINTS;
  const beatBefore = opts.beatBefore ?? BEAT_BEFORE;
  const steps: JourneyStep[] = [];
  chapters.forEach((ch, chapterIndex) => {
    if (ch.id === beatBefore && chapterIndex > 0) steps.push({ type: "beat", chapterIndex: chapterIndex - 1 });
    steps.push({ type: "intro", chapter: ch.id, chapterIndex });
    ch.questionIds.forEach((questionId, indexInChapter) =>
      steps.push({ type: "question", questionId, chapterIndex, indexInChapter, chapterSize: ch.questionIds.length }),
    );
    const h = hunchesAfter.indexOf(ch.id);
    if (h !== -1) steps.push({ type: "hunch", checkpoint: ch.id, chapterIndex, hunchIndex: h });
  });
  steps.push({ type: "finish" });
  return steps;
}

/** Resume at the first unanswered question (or its chapter intro); finished journeys open on the finish. */
export function initialJourneyStep(steps: JourneyStep[], answers: AnswerMap): number {
  const i = steps.findIndex((s) => s.type === "question" && !answers[s.questionId]);
  if (i === -1) return Object.keys(answers).length ? steps.length - 1 : 0;
  const s = steps[i];
  return s.type === "question" && s.indexInChapter === 0 ? i - 1 : i;
}
