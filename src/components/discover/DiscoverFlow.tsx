"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import type { ChapterId, Question, UserState } from "@/domain";
import { CHAPTERS, QUESTIONS } from "@/content";
import { Link } from "@/i18n/navigation";
import { ArrowIcon, BackIcon, Button, Card, buttonClass, cx } from "@/components/ui";
import { userActions, useUserState } from "@/state/userStore";
import { QuestionInput } from "./QuestionInput";

type Step =
  | { type: "intro"; chapter: ChapterId; chapterIndex: number }
  | { type: "question"; question: Question; chapterIndex: number; indexInChapter: number; chapterSize: number }
  | { type: "finish" };

const byId = new Map(QUESTIONS.map((q) => [q.id, q]));

function buildSteps(): Step[] {
  const steps: Step[] = [];
  CHAPTERS.forEach((ch, chapterIndex) => {
    steps.push({ type: "intro", chapter: ch.id, chapterIndex });
    ch.questionIds.forEach((id, i) =>
      steps.push({ type: "question", question: byId.get(id)!, chapterIndex, indexInChapter: i, chapterSize: ch.questionIds.length }),
    );
  });
  steps.push({ type: "finish" });
  return steps;
}

const STEPS = buildSteps();

/** Resume at the first unanswered question (or its chapter intro). */
function initialStep(steps: Step[], state: UserState): number {
  const i = steps.findIndex((s) => s.type === "question" && !state.answers[s.question.id]);
  if (i === -1) return Object.keys(state.answers).length ? steps.length - 1 : 0;
  const s = steps[i];
  return s.type === "question" && s.indexInChapter === 0 ? i - 1 : i;
}

export function DiscoverFlow() {
  const state = useUserState();
  const t = useTranslations("Common");
  if (!state) return <p className="text-center text-ink-soft">{t("loading")}</p>;
  return <Flow state={state} />;
}

function Flow({ state }: { state: UserState }) {
  const steps = STEPS;
  const [index, setIndex] = useState(() => initialStep(steps, state));
  const t = useTranslations("Discover");
  const tc = useTranslations("Common");
  const step = steps[index];

  const go = (delta: number) => {
    setIndex((i) => Math.min(steps.length - 1, Math.max(0, i + delta)));
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const totalChapters = CHAPTERS.length;
  const progress = index / (steps.length - 1);

  return (
    <div className="mx-auto max-w-2xl">
      {/* Progress */}
      <div className="mb-6">
        <div className="mb-2 flex items-center justify-between text-sm text-ink-soft">
          <span>
            {step.type !== "finish" && t("progress", { chapter: step.chapterIndex + 1, total: totalChapters })}
          </span>
          {step.type === "question" && <span>{t("questionOf", { current: step.indexInChapter + 1, total: step.chapterSize })}</span>}
        </div>
        <div className="flex gap-1" aria-hidden>
          {CHAPTERS.map((ch, i) => {
            const current = step.type !== "finish" ? step.chapterIndex : totalChapters;
            const fill = i < current ? 1 : i === current && step.type === "question" ? step.indexInChapter / step.chapterSize : 0;
            return (
              <div key={ch.id} className="h-1.5 flex-1 overflow-hidden rounded-full bg-black/10">
                <div className="h-full bg-brand transition-all" style={{ width: `${fill * 100}%` }} />
              </div>
            );
          })}
        </div>
        <span className="sr-only">{Math.round(progress * 100)}%</span>
      </div>

      {step.type === "intro" && (
        <Card className="space-y-4 py-10 text-center">
          <p className="text-sm font-medium text-brand">{t("progress", { chapter: step.chapterIndex + 1, total: totalChapters })}</p>
          <h1 className="text-3xl font-bold">{t(`chapters.${step.chapter}.title`)}</h1>
          <p className="mx-auto max-w-md text-ink-soft">{t(`chapters.${step.chapter}.intro`)}</p>
          {step.chapterIndex === 0 && <p className="mx-auto max-w-md text-sm text-ink-soft">{t("noWrongAnswers")}</p>}
          <div className="flex justify-center gap-3 pt-2">
            {index > 0 && (
              <Button variant="ghost" onClick={() => go(-1)}>
                <BackIcon /> {tc("back")}
              </Button>
            )}
            <Button size="lg" onClick={() => go(1)} autoFocus>
              {t("chapterStart")} <ArrowIcon />
            </Button>
          </div>
        </Card>
      )}

      {step.type === "question" && (
        <QuestionStep
          key={step.question.id}
          question={step.question}
          state={state}
          onBack={() => go(-1)}
          onNext={() => go(1)}
        />
      )}

      {step.type === "finish" && (
        <Card className="space-y-4 py-10 text-center">
          <div className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-brand-soft text-2xl" aria-hidden>
            ✦
          </div>
          <h1 className="text-3xl font-bold">{t("finishTitle")}</h1>
          <p className="mx-auto max-w-md text-ink-soft">{t("finishBody")}</p>
          <div className="flex flex-wrap justify-center gap-3 pt-2">
            <Button variant="ghost" onClick={() => go(-1)}>
              <BackIcon /> {tc("back")}
            </Button>
            <Link href="/profile" className={buttonClass("primary", "lg")}>
              {t("finishCta")} <ArrowIcon />
            </Link>
          </div>
          <button
            type="button"
            className="text-sm text-ink-soft underline underline-offset-4 hover:text-ink"
            onClick={() => {
              if (window.confirm(t("restartConfirm"))) {
                userActions.resetAnswers();
                setIndex(0);
              }
            }}
          >
            {t("restart")}
          </button>
        </Card>
      )}
    </div>
  );
}

function QuestionStep({
  question,
  state,
  onBack,
  onNext,
}: {
  question: Question;
  state: UserState;
  onBack: () => void;
  onNext: () => void;
}) {
  const tq = useTranslations(`questions.${question.id}`);
  const tc = useTranslations("Common");
  const answer = state.answers[question.id];

  return (
    <Card className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold leading-snug sm:text-2xl">{tq("prompt")}</h1>
        {tq.has("hint") && <p className="mt-2 text-sm text-ink-soft">{tq("hint")}</p>}
      </div>

      <QuestionInput question={question} answer={answer} onChange={(a) => userActions.setAnswer(question.id, a)} />

      <div className="flex items-center justify-between gap-3 border-t border-line pt-4">
        <Button variant="ghost" onClick={onBack}>
          <BackIcon /> {tc("back")}
        </Button>
        <div className="flex items-center gap-2">
          {!answer && (
            <button type="button" onClick={onNext} className={cx("text-sm text-ink-soft hover:text-ink")}>
              {tc("skip")}
            </button>
          )}
          <Button onClick={onNext} disabled={!answer}>
            {tc("next")} <ArrowIcon />
          </Button>
        </div>
      </div>
    </Card>
  );
}
