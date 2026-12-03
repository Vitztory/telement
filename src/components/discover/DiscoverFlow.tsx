"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { useTranslations } from "next-intl";
import { analyze, type Answer, type ChapterId, type Question, type UserState } from "@/domain";
import { CHAPTERS, CONTENT, QUESTIONS } from "@/content";
import { Link } from "@/i18n/navigation";
import { ArrowIcon, BackIcon, Button, ConfidenceSample, Eyebrow, SparkIcon, buttonClass } from "@/components/ui";
import { useLabels } from "@/components/shared/labels";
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
  if (!state) return <p className="py-20 text-center text-ink-soft">{t("loading")}</p>;
  return <Flow state={state} />;
}

function Flow({ state }: { state: UserState }) {
  const steps = STEPS;
  const [index, setIndex] = useState(() => initialStep(steps, state));
  const [direction, setDirection] = useState<"forward" | "back">("forward");
  const t = useTranslations("Discover");
  const step = steps[index];

  const go = useCallback(
    (delta: number) => {
      setDirection(delta >= 0 ? "forward" : "back");
      setIndex((i) => Math.min(steps.length - 1, Math.max(0, i + delta)));
      window.scrollTo({ top: 0, behavior: "smooth" });
    },
    [steps.length],
  );

  const totalChapters = CHAPTERS.length;
  const chapterIdx = step.type === "finish" ? totalChapters : step.chapterIndex;
  const anim = direction === "forward" ? "animate-slide-forward" : "animate-slide-back";

  return (
    <div className="mx-auto max-w-2xl">
      {/* Progress: one segment per chapter */}
      <div className="mb-6">
        <div className="mb-2 flex items-center justify-between text-sm font-medium text-ink-soft">
          <span>{step.type !== "finish" && t("progress", { chapter: step.chapterIndex + 1, total: totalChapters })}</span>
          {step.type === "question" && <span>{t("questionOf", { current: step.indexInChapter + 1, total: step.chapterSize })}</span>}
        </div>
        <div className="flex gap-1.5" aria-hidden>
          {CHAPTERS.map((ch, i) => {
            const fill = i < chapterIdx ? 1 : i === chapterIdx && step.type === "question" ? (step.indexInChapter + 1) / step.chapterSize : 0;
            return (
              <div key={ch.id} className="h-2 flex-1 overflow-hidden rounded-full bg-track">
                <div className="h-full rounded-full bg-lens transition-all duration-500" style={{ width: `${fill * 100}%` }} />
              </div>
            );
          })}
        </div>
      </div>

      <div key={index} className={anim}>
        {step.type === "intro" && <ChapterIntro step={step} state={state} onBack={index > 0 ? () => go(-1) : undefined} onNext={() => go(1)} />}
        {step.type === "question" && <QuestionStep question={step.question} state={state} onBack={() => go(-1)} onNext={() => go(1)} />}
        {step.type === "finish" && (
          <Finish
            onBack={() => go(-1)}
            onRestart={() => {
              if (window.confirm(t("restartConfirm"))) {
                userActions.resetAnswers();
                setDirection("back");
                setIndex(0);
              }
            }}
          />
        )}
      </div>
    </div>
  );
}

/** Chapter intro; from chapter 2 on, a milestone showing what's emerging (read-only engine output). */
function ChapterIntro({
  step,
  state,
  onBack,
  onNext,
}: {
  step: Extract<Step, { type: "intro" }>;
  state: UserState;
  onBack?: () => void;
  onNext: () => void;
}) {
  const t = useTranslations("Discover");
  const tc = useTranslations("Common");
  const L = useLabels();
  const emerging = useMemo(() => {
    if (step.chapterIndex === 0) return [];
    const { patterns } = analyze(state, CONTENT);
    return [patterns.topAptitudes[0], patterns.topPassions[0]].filter(Boolean);
  }, [state, step.chapterIndex]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Enter" || (e.target as HTMLElement)?.closest("button,a")) return;
      e.preventDefault(); // stop this same key press from also activating the next screen's focused button
      onNext();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onNext]);

  return (
    <div className="space-y-5">
      {step.chapterIndex > 0 && (
        <section className="relative overflow-hidden rounded-card bg-lens p-6 text-on-lens shadow-lift sm:p-8">
          <div aria-hidden className="absolute -end-10 -top-10 h-40 w-40 rounded-full bg-white/15 blur-2xl" />
          <p className="flex items-center gap-2 text-sm font-semibold text-on-lens/85">
            <SparkIcon /> {t("milestoneEyebrow", { chapter: step.chapterIndex })}
          </p>
          <h2 className="mt-2 text-2xl font-extrabold">{t("milestoneTitle")}</h2>
          {emerging.length ? (
            <ul className="mt-4 flex flex-wrap gap-2">
              {emerging.map((s, i) => (
                <li key={s.dimension} className="animate-pop rounded-full bg-card px-3.5 py-1.5 text-sm font-bold text-ink" style={{ animationDelay: `${200 + i * 150}ms` }}>
                  {L.dimension(s.dimension)}
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-3 text-on-lens/90">{t("milestoneNone")}</p>
          )}
          <p className="mt-4 text-sm text-on-lens/80">{t("milestoneNote")}</p>
        </section>
      )}

      <div className="rounded-card border border-line bg-card p-6 text-center shadow-soft sm:p-10">
        <Eyebrow>{t("progress", { chapter: step.chapterIndex + 1, total: CHAPTERS.length })}</Eyebrow>
        <h1 className="mt-3 text-3xl font-extrabold sm:text-4xl">{t(`chapters.${step.chapter}.title`)}</h1>
        <p className="mx-auto mt-3 max-w-md text-lg text-ink-soft">{t(`chapters.${step.chapter}.intro`)}</p>
        {step.chapterIndex === 0 && <p className="mx-auto mt-3 max-w-md text-sm text-ink-faint">{t("noWrongAnswers")}</p>}
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          {onBack && (
            <Button variant="ghost" onClick={onBack}>
              <BackIcon /> {tc("back")}
            </Button>
          )}
          <Button variant="lens" size="lg" onClick={onNext} autoFocus>
            {t("chapterStart")} <ArrowIcon />
          </Button>
        </div>
      </div>
    </div>
  );
}

function QuestionStep({ question, state, onBack, onNext }: { question: Question; state: UserState; onBack: () => void; onNext: () => void }) {
  const tq = useTranslations(`questions.${question.id}`);
  const tc = useTranslations("Common");
  const t = useTranslations("Discover");
  const answer = state.answers[question.id];
  const onChange = useCallback((a: Answer | undefined) => userActions.setAnswer(question.id, a), [question.id]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Enter" && answer && !(e.target as HTMLElement)?.closest("button,a,textarea")) {
        e.preventDefault(); // the next screen autofocuses a button; don't let this key press activate it too
        onNext();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [answer, onNext]);

  const actions = (compact: boolean) => (
    <div className="mx-auto flex max-w-2xl items-center justify-between gap-3">
      <Button variant="ghost" onClick={onBack}>
        <BackIcon /> {tc("back")}
      </Button>
      <div className="flex items-center gap-2">
        {!answer && (
          <button type="button" onClick={onNext} className="min-h-11 px-2 text-sm font-medium text-ink-soft hover:text-ink">
            {tc("skip")}
          </button>
        )}
        <Button onClick={onNext} disabled={!answer} size={compact ? "md" : "lg"}>
          {tc("next")} <ArrowIcon />
        </Button>
      </div>
    </div>
  );

  return (
    <div className="pb-28 sm:pb-0">
      <div className="rounded-card border border-line bg-card p-5 shadow-soft sm:p-8">
        <h1 className="text-2xl font-extrabold leading-snug sm:text-3xl">{tq("prompt")}</h1>
        {tq.has("hint") && <p className="mt-2 text-ink-soft">{tq("hint")}</p>}
        <div className="mt-6">
          <QuestionInput question={question} answer={answer} onChange={onChange} />
        </div>
        <p className="mt-6 hidden text-xs text-ink-faint sm:block">{t("keyboardHint")}</p>
      </div>

      {/* Actions: inline on larger screens */}
      <div className="mt-5 hidden sm:block">{actions(false)}</div>
      {/* …and pinned at thumb height on phones. Portaled to <body> because the animated
          step wrapper would otherwise become the containing block for position: fixed. */}
      {createPortal(
        <div className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-paper/90 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur-md sm:hidden">
          {actions(true)}
        </div>,
        document.body,
      )}
    </div>
  );
}

function Finish({ onBack, onRestart }: { onBack: () => void; onRestart: () => void }) {
  const t = useTranslations("Discover");
  const tc = useTranslations("Common");
  const tl = useTranslations("dimensions.levels");
  return (
    <div className="relative overflow-hidden rounded-card border border-line bg-card p-8 text-center shadow-lift sm:p-12">
      <div aria-hidden className="pointer-events-none absolute -top-20 start-1/2 h-56 w-56 -translate-x-1/2 rounded-full bg-lens opacity-25 blur-3xl rtl:translate-x-1/2" />
      <div className="relative mx-auto grid h-20 w-20 animate-pop place-items-center rounded-full bg-lens text-on-lens shadow-lift">
        <SparkIcon className="h-9 w-9" />
      </div>
      <h1 className="relative mt-6 text-3xl font-extrabold sm:text-4xl">{t("finishTitle")}</h1>
      <p className="relative mx-auto mt-3 max-w-md text-lg text-ink-soft">{t("finishBody")}</p>
      <div className="relative mt-5 flex flex-wrap justify-center gap-3 text-xs text-ink-soft">
        {(["hint", "emerging", "clearer"] as const).map((l) => (
          <span key={l} className="inline-flex items-center gap-1.5">
            <ConfidenceSample level={l} /> {tl(l)}
          </span>
        ))}
      </div>
      <div className="relative mt-8 flex flex-wrap justify-center gap-3">
        <Button variant="ghost" onClick={onBack}>
          <BackIcon /> {tc("back")}
        </Button>
        <Link href="/profile" className={buttonClass("lens", "lg")}>
          {t("finishCta")} <ArrowIcon />
        </Link>
      </div>
      <button type="button" className="relative mt-6 min-h-11 text-sm text-ink-soft underline underline-offset-4 hover:text-ink" onClick={onRestart}>
        {t("restart")}
      </button>
    </div>
  );
}
