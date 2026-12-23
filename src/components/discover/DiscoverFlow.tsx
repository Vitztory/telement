"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { useTranslations } from "next-intl";
import {
  analyze,
  buildJourney,
  initialJourneyStep,
  pickHypothesis,
  HUNCH_CHECKPOINTS,
  type Analysis,
  type Answer,
  type JourneyStep,
  type Question,
  type UserState,
} from "@/domain";
import { CHAPTERS, CONTENT, QUESTIONS } from "@/content";
import { ArrowIcon, BackIcon, Button, Eyebrow, cx } from "@/components/ui";
import { userActions, useUserState } from "@/state/userStore";
import { usePilot } from "@/state/pilotStore";
import { PilotConsent } from "@/components/pilot/PilotConsent";
import { PilotContact } from "@/components/pilot/PilotContact";
import { FeedbackCard } from "@/components/pilot/FeedbackDialog";
import { QuestionInput } from "./QuestionInput";
import { FogMap } from "./FogMap";
import { HypothesisCheckpoint } from "./HypothesisCheckpoint";
import { RealWorldBeat } from "./RealWorldBeat";
import { FinishClimax } from "./FinishClimax";
import { AdvisorChat } from "./AdvisorChat";
import { EmailReport } from "@/components/profile/EmailReport";

const byId = new Map(QUESTIONS.map((q) => [q.id, q]));
const STEPS: JourneyStep[] = buildJourney(CHAPTERS);

export function DiscoverFlow() {
  const state = useUserState();
  const pilot = usePilot();
  const t = useTranslations("Common");
  if (!state || pilot.enabled === null) return <p className="py-20 text-center text-ink-soft">{t("loading")}</p>;
  // While the pilot runs, ask once (join or continue privately) before anything else.
  if (pilot.enabled && !pilot.choice) return <PilotConsent />;
  return <Flow state={state} />;
}

/** Enter moves on (outside buttons/links/text fields); the key press must not also activate the next screen. */
function useEnterToContinue(enabled: boolean, onNext: () => void) {
  useEffect(() => {
    if (!enabled) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Enter" || (e.target as HTMLElement)?.closest("button,a,textarea,input")) return;
      e.preventDefault();
      onNext();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [enabled, onNext]);
}

function Flow({ state }: { state: UserState }) {
  const steps = STEPS;
  const [index, setIndex] = useState(() => initialJourneyStep(steps, state.answers));
  const [direction, setDirection] = useState<"forward" | "back">("forward");
  const [mapOpen, setMapOpen] = useState(false);
  const [contactOutcome, setContactOutcome] = useState<"saved" | "left" | "underage" | null>(null);
  const pilot = usePilot();
  const tp = useTranslations("Pilot");
  const t = useTranslations("Discover");
  const tj = useTranslations("Journey");
  const tReport = useTranslations("Report");
  const step = steps[index];
  const analysis = useMemo(() => analyze(state, CONTENT), [state]);

  const go = useCallback(
    (delta: number) => {
      setDirection(delta >= 0 ? "forward" : "back");
      setIndex((i) => Math.min(steps.length - 1, Math.max(0, i + delta)));
      window.scrollTo({ top: 0, behavior: "smooth" });
    },
    [steps.length],
  );
  const next = useCallback(() => go(1), [go]);
  const back = useCallback(() => go(-1), [go]);

  const totalChapters = CHAPTERS.length;
  const chapterIdx = step.type === "finish" ? totalChapters : step.chapterIndex;
  const anim = direction === "forward" ? "animate-slide-forward" : "animate-slide-back";
  const isFinish = step.type === "finish";

  return (
    <div className={cx("mx-auto", isFinish ? "max-w-2xl" : "max-w-2xl lg:grid lg:max-w-5xl lg:grid-cols-[minmax(0,1fr)_18rem] lg:items-start lg:gap-10")}>
      <div className="min-w-0">
        {/* Progress: one segment per chapter, plus the mini-map on smaller screens */}
        {!isFinish && (
          <div className="mb-6">
            <div className="flex items-center gap-3">
              <div className="min-w-0 flex-1">
                <div className="mb-2 flex items-center justify-between text-sm font-medium text-ink-soft">
                  <span>{t("progress", { chapter: step.chapterIndex + 1, total: totalChapters })}</span>
                  {step.type === "question" && <span>{t("questionOf", { current: step.indexInChapter + 1, total: step.chapterSize })}</span>}
                </div>
                <div className="flex gap-1.5" aria-hidden>
                  {CHAPTERS.map((ch, i) => {
                    const fill =
                      i < chapterIdx || (i === chapterIdx && (step.type === "hunch" || step.type === "beat"))
                        ? 1
                        : i === chapterIdx && step.type === "question"
                          ? (step.indexInChapter + 1) / step.chapterSize
                          : 0;
                    return (
                      <div key={ch.id} className="h-2 flex-1 overflow-hidden rounded-full bg-track">
                        <div className="h-full rounded-full bg-lens transition-all duration-500" style={{ width: `${fill * 100}%` }} />
                      </div>
                    );
                  })}
                </div>
              </div>
              <div className="relative h-14 w-14 shrink-0 lg:hidden">
                <div aria-hidden className="h-full w-full rounded-full border border-line bg-card p-0.5 shadow-soft">
                  <FogMap analysis={analysis} records={state.hypotheses} variant="compact" />
                </div>
                <button
                  type="button"
                  onClick={() => setMapOpen((o) => !o)}
                  aria-expanded={mapOpen}
                  aria-controls="discover-map-panel"
                  className="absolute inset-0 rounded-full transition hover:bg-brand/5"
                >
                  <span className="sr-only">{tj(mapOpen ? "mapHide" : "mapShow")}</span>
                </button>
              </div>
            </div>
            {mapOpen && (
              <div id="discover-map-panel" className="mt-4 animate-fade-up rounded-card border border-line bg-card p-5 shadow-soft lg:hidden">
                <MapPanelHeader />
                <FogMap analysis={analysis} records={state.hypotheses} className="mx-auto max-w-[16rem]" />
              </div>
            )}
          </div>
        )}

        <div key={index} className={anim}>
          {step.type === "intro" && <ChapterIntro step={step} onBack={index > 0 ? back : undefined} onNext={next} />}
          {step.type === "question" && <QuestionStep question={byId.get(step.questionId)!} state={state} onBack={back} onNext={next} />}
          {step.type === "hunch" && <HunchStep step={step} state={state} analysis={analysis} onBack={back} onNext={next} />}
          {step.type === "beat" && (
            <BeatStep
              onBack={back}
              onChoose={(b) => {
                userActions.setBeat(b);
                next();
              }}
            />
          )}
          {step.type === "finish" && pilot.enabled && pilot.choice?.status === "joined" && !pilot.choice.contact && !contactOutcome && (
            // Pilot participants leave contact details before the results are revealed.
            <PilotContact onDone={setContactOutcome} />
          )}
          {step.type === "finish" && contactOutcome === "underage" && (
            <p role="status" className="mb-4 rounded-2xl bg-opportunity-soft px-4 py-3 text-sm text-ink">
              {tp("underage")}
            </p>
          )}
          {step.type === "finish" && !(pilot.enabled && pilot.choice?.status === "joined" && !pilot.choice.contact && !contactOutcome) && (
            <>
              <FinishClimax
                analysis={analysis}
                state={state}
                onBack={back}
                onRestart={() => {
                  if (window.confirm(t("restartConfirm"))) {
                    userActions.resetAnswers();
                    setDirection("back");
                    setIndex(0);
                  }
                }}
              />
              {/* Optional: the same summary as on the profile, by email or as a file. The address is never stored. */}
              <section aria-labelledby="finish-email-title" className="mt-6 rounded-card border border-line bg-card p-5 shadow-soft sm:p-7">
                <h2 id="finish-email-title" className="text-lg font-bold">
                  {tReport("cardTitle")}
                </h2>
                <p className="mb-4 mt-1 text-sm text-ink-soft">{tReport("cardSub")}</p>
                <EmailReport key={state.createdAt} analysis={analysis} />
              </section>
              {/* Optional chat that turns the results into one small experiment (18+, never saved). */}
              {contactOutcome !== "underage" && <AdvisorChat analysis={analysis} state={state} />}
              {/* Quiet, optional pilot feedback under the results (only while the pilot runs). */}
              <FeedbackCard />
            </>
          )}
        </div>
      </div>

      {/* The live map beside the flow on large screens (the only copy that announces changes). */}
      {!isFinish && (
        <aside className="sticky top-24 hidden rounded-card border border-line bg-card p-5 shadow-soft lg:block" aria-labelledby="discover-map-title">
          <MapPanelHeader id="discover-map-title" />
          <FogMap analysis={analysis} records={state.hypotheses} announce />
        </aside>
      )}
    </div>
  );
}

function MapPanelHeader({ id }: { id?: string }) {
  const tj = useTranslations("Journey");
  const tReport = useTranslations("Report");
  return (
    <div className="mb-3">
      <h2 id={id} className="text-base font-bold">
        {tj("mapTitle")}
      </h2>
      <p className="text-sm text-ink-soft">{tj("mapHint")}</p>
    </div>
  );
}

function ChapterIntro({ step, onBack, onNext }: { step: Extract<JourneyStep, { type: "intro" }>; onBack?: () => void; onNext: () => void }) {
  const t = useTranslations("Discover");
  const tc = useTranslations("Common");
  useEnterToContinue(true, onNext);

  return (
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
  );
}

/** Back / skip / next: inline on larger screens, pinned at thumb height on phones. */
function StepActions({ onBack, onNext, canNext, skipLabel, nextLabel }: { onBack: () => void; onNext: () => void; canNext: boolean; skipLabel?: string; nextLabel?: string }) {
  const tc = useTranslations("Common");
  const actions = (compact: boolean) => (
    <div className="mx-auto flex max-w-2xl items-center justify-between gap-3">
      <Button variant="ghost" onClick={onBack}>
        <BackIcon /> {tc("back")}
      </Button>
      <div className="flex items-center gap-2">
        {!canNext && (
          <button type="button" onClick={onNext} className="min-h-11 px-2 text-sm font-medium text-ink-soft hover:text-ink">
            {skipLabel ?? tc("skip")}
          </button>
        )}
        <Button onClick={onNext} disabled={!canNext} size={compact ? "md" : "lg"}>
          {nextLabel ?? tc("next")} <ArrowIcon />
        </Button>
      </div>
    </div>
  );
  return (
    <>
      <div className="mt-5 hidden sm:block">{actions(false)}</div>
      {/* Portaled to <body>: the animated step wrapper would otherwise contain position: fixed. */}
      {createPortal(
        <div className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-paper/90 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur-md sm:hidden">
          {actions(true)}
        </div>,
        document.body,
      )}
    </>
  );
}

function HunchStep({
  step,
  state,
  analysis,
  onBack,
  onNext,
}: {
  step: Extract<JourneyStep, { type: "hunch" }>;
  state: UserState;
  analysis: Analysis;
  onBack: () => void;
  onNext: () => void;
}) {
  const tj = useTranslations("Journey");
  const tReport = useTranslations("Report");
  const records = state.hypotheses;
  const record = records?.find((r) => r.checkpoint === step.checkpoint);
  // Freeze the hunch for this visit, so reacting (which updates state) doesn't swap the card.
  const [hypothesis] = useState(() => pickHypothesis(analysis.profile, analysis.patterns, records, step.checkpoint));
  useEnterToContinue(true, onNext);

  return (
    <div className="pb-28 sm:pb-0">
      <HypothesisCheckpoint
        hypothesis={hypothesis}
        reaction={record?.reaction}
        index={step.hunchIndex}
        total={HUNCH_CHECKPOINTS.length}
        onReact={(r) => hypothesis && userActions.setHypothesisReaction(step.checkpoint, hypothesis.id, r)}
        map={<FogMap analysis={analysis} records={records} variant="compact" />}
      />
      <StepActions onBack={onBack} onNext={onNext} canNext={Boolean(record) || !hypothesis} skipLabel={tj("hunchSkip")} />
    </div>
  );
}

function BeatStep({ onBack, onChoose }: { onBack: () => void; onChoose: (b: "done" | "later" | "skipped") => void }) {
  const tc = useTranslations("Common");
  return (
    <div>
      <RealWorldBeat onChoose={onChoose} />
      <div className="mt-5">
        <Button variant="ghost" onClick={onBack}>
          <BackIcon /> {tc("back")}
        </Button>
      </div>
    </div>
  );
}

function QuestionStep({ question, state, onBack, onNext }: { question: Question; state: UserState; onBack: () => void; onNext: () => void }) {
  const tq = useTranslations(`questions.${question.id}`);
  const t = useTranslations("Discover");
  const answer = state.answers[question.id];
  const onChange = useCallback((a: Answer | undefined) => userActions.setAnswer(question.id, a), [question.id]);
  useEnterToContinue(Boolean(answer), onNext);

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
      <StepActions onBack={onBack} onNext={onNext} canNext={Boolean(answer)} />
    </div>
  );
}
