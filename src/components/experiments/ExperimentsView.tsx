"use client";

import { useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { analyze, diffProfiles, type ExperimentEntry, type ProfileChange, type UserState } from "@/domain";
import { CONTENT, EXPERIMENTS } from "@/content";
import { Link } from "@/i18n/navigation";
import { ArrowIcon, Badge, Button, Card, CheckIcon, ProgressRing, SectionTitle, SparkIcon, buttonClass, cx } from "@/components/ui";
import { useLabels } from "@/components/shared/labels";
import { useUserState, userActions } from "@/state/userStore";
import { useStepChecks } from "@/state/uiStore";
import { ExperimentMeta } from "./ExperimentMeta";
import { LearningMethods } from "./LearningMethods";
import { useAIInsights } from "@/state/useAIInsights";
import { AIBadge } from "@/components/ai/AIConsentToggle";
import type { AIInsights } from "@/services/ai";

const expById = new Map(EXPERIMENTS.map((e) => [e.id, e]));

export function ExperimentsView() {
  const state = useUserState();
  const t = useTranslations("Experiments");
  const tc = useTranslations("Common");
  const tai = useTranslations("AI");
  const [changes, setChanges] = useState<{ experimentId: string; list: ProfileChange[] } | null>(null);
  const ai = useAIInsights();

  if (!state) return <p className="py-20 text-center text-ink-soft">{tc("loading")}</p>;

  const active = state.experiments.filter((e) => e.status === "active");
  const done = state.experiments.filter((e) => e.status === "completed");

  return (
    <div className="space-y-12">
      <header className="space-y-3">
        <h1 className="text-4xl font-extrabold sm:text-5xl">{t("title")}</h1>
        <p className="max-w-2xl text-lg text-ink-soft">{t("subtitle")}</p>
        {ai.status === "notCached" && active.length > 0 && (
          <Link href="/profile" className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-brand">
            <SparkIcon /> {tai("onProfileHint")}
          </Link>
        )}
      </header>

      {changes && <ChangesCard changes={changes.list} onClose={() => setChanges(null)} />}

      {state.experiments.length === 0 && (
        <Card className="mx-auto max-w-2xl space-y-5 py-14 text-center">
          <div className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-lens text-on-lens shadow-lift">
            <SparkIcon className="h-7 w-7" />
          </div>
          <p className="text-lg text-ink-soft">{t("empty")}</p>
          <Link href="/pathways" className={buttonClass("lens", "lg")}>
            {t("emptyCta")} <ArrowIcon />
          </Link>
        </Card>
      )}

      {active.length > 0 && (
        <section>
          <SectionTitle title={t("active")} />
          <div className="space-y-5">
            {active.map((e) => (
              <ExperimentCard
                key={e.experimentId}
                entry={e}
                state={state}
                tailored={ai.insights?.experimentPrompts.find((p) => p.experimentId === e.experimentId)}
                onCheckedIn={(list) => setChanges({ experimentId: e.experimentId, list })}
              />
            ))}
          </div>
        </section>
      )}

      <LearningMethods />

      {done.length > 0 && (
        <section>
          <SectionTitle title={t("completed")} />
          <div className="space-y-3">
            {done.map((e) => (
              <DoneCard key={e.experimentId} entry={e} state={state} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

function ExperimentCard({
  entry,
  state,
  tailored,
  onCheckedIn,
}: {
  entry: ExperimentEntry;
  state: UserState;
  tailored?: AIInsights["experimentPrompts"][number];
  onCheckedIn: (c: ProfileChange[]) => void;
}) {
  const t = useTranslations("Experiments");
  const tai = useTranslations("AI");
  const te = useTranslations(`experiments.${entry.experimentId}`);
  const format = useFormatter();
  const L = useLabels();
  const [checkingIn, setCheckingIn] = useState(false);
  const [showOriginal, setShowOriginal] = useState(false);
  const { checked, toggle } = useStepChecks(entry.experimentId);
  const exp = expById.get(entry.experimentId);
  if (!exp) return null;

  const useTailored = Boolean(tailored) && !showOriginal;
  const stepText = (n: number) => (useTailored ? tailored!.steps[n - 1] : te(`step${n}`));
  const doneCount = checked.filter((n) => n >= 1 && n <= 3).length;
  const allDone = doneCount === 3;

  return (
    <article className="overflow-hidden rounded-card border border-line bg-card shadow-soft">
      <div className="flex flex-wrap items-start gap-4 p-5 sm:p-7">
        <ProgressRing value={doneCount / 3} size={56} label={t("progress", { done: doneCount, total: 3 })}>
          {doneCount}/3
        </ProgressRing>
        <div className="min-w-0 flex-1">
          <div className="mb-1 flex flex-wrap items-center gap-2">
            <Badge tone="brand">{t("forPathway", { name: L.cluster(entry.clusterId) })}</Badge>
            {useTailored && <AIBadge label={tai("tailoredBadge")} />}
          </div>
          <h3 className="text-xl font-extrabold">{te("title")}</h3>
          <p className="mt-1 text-ink-soft">{useTailored ? tailored!.intro : te("summary")}</p>
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
            <ExperimentMeta experiment={exp} />
            <p className="text-xs text-ink-faint">{t("startedOn", { date: format.dateTime(new Date(entry.startedAt), { dateStyle: "medium" }) })}</p>
          </div>
        </div>
      </div>

      <div className="space-y-4 border-t border-line bg-sunken/40 p-5 sm:p-7">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-sm font-bold">{t("steps")}</h4>
          {tailored && (
            <button type="button" onClick={() => setShowOriginal((v) => !v)} className="min-h-9 text-xs font-semibold text-brand underline underline-offset-4">
              {showOriginal ? tai("showTailored") : tai("showOriginal")}
            </button>
          )}
        </div>
        <ol className="space-y-2">
          {[1, 2, 3].map((n) => {
            const on = checked.includes(n);
            return (
              <li key={n}>
                <label
                  className={cx(
                    "flex min-h-14 cursor-pointer items-start gap-3 rounded-2xl border-2 bg-card p-4 transition-all",
                    on ? "border-opportunity/50" : "border-transparent shadow-soft hover:border-brand/30",
                  )}
                >
                  <input type="checkbox" checked={on} onChange={() => toggle(n)} className="peer sr-only" />
                  <span
                    aria-hidden
                    className={cx(
                      "mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-lg border-2 transition-all peer-focus-visible:ring-2 peer-focus-visible:ring-brand",
                      on ? "animate-pop border-opportunity bg-opportunity text-paper" : "border-line text-transparent",
                    )}
                  >
                    <CheckIcon />
                  </span>
                  <span className={cx("text-sm leading-relaxed", on && "text-ink-faint line-through decoration-opportunity/60")}>{stepText(n)}</span>
                </label>
              </li>
            );
          })}
        </ol>

        <p className="rounded-2xl bg-attitude-soft/70 p-4 text-sm">
          <span className="font-bold text-attitude-deep">{t("reflectPrompt")}: </span>
          {te("reflect")}
        </p>

        {checkingIn ? (
          <CheckInForm
            experimentId={exp.id}
            state={state}
            onCancel={() => setCheckingIn(false)}
            onDone={(c) => {
              setCheckingIn(false);
              onCheckedIn(c);
            }}
          />
        ) : (
          <div className="flex flex-wrap items-center gap-3">
            {allDone && (
              <p role="status" className="w-full animate-fade-up text-sm font-semibold text-opportunity-deep">
                {t("ready")}
              </p>
            )}
            <Button variant={allDone ? "lens" : "primary"} onClick={() => setCheckingIn(true)}>
              {t("checkIn")}
            </Button>
            <Button variant="ghost" onClick={() => userActions.dropExperiment(exp.id)}>
              {t("drop")}
            </Button>
          </div>
        )}
      </div>
    </article>
  );
}

function CheckInForm({
  experimentId,
  state,
  onCancel,
  onDone,
}: {
  experimentId: string;
  state: UserState;
  onCancel: () => void;
  onDone: (changes: ProfileChange[]) => void;
}) {
  const t = useTranslations("CheckIn");
  const tc = useTranslations("Common");
  const [values, setValues] = useState({ energy: 0, ease: 0, wantMore: 0 });
  const [note, setNote] = useState("");
  const ready = values.energy && values.ease && values.wantMore;

  const submit = () => {
    if (!ready) return;
    const checkIn = { experimentId, ...values, note: note.trim() || undefined };
    // Compare the profile before and after this check-in so the person sees what moved.
    const before = analyze(state, CONTENT).profile;
    const after = analyze(
      { ...state, checkIns: [...state.checkIns, { ...checkIn, id: "preview", createdAt: new Date().toISOString() }] },
      CONTENT,
    ).profile;
    userActions.addCheckIn(checkIn);
    onDone(diffProfiles(before, after).slice(0, 5));
  };

  const rows = [
    { key: "energy", low: t("energyLow"), high: t("energyHigh") },
    { key: "ease", low: t("easeLow"), high: t("easeHigh") },
    { key: "wantMore", low: t("wantMoreLow"), high: t("wantMoreHigh") },
  ] as const;

  return (
    <div className="animate-fade-up space-y-6 rounded-2xl border-2 border-brand/30 bg-card p-5 shadow-lift sm:p-6">
      <div>
        <h4 className="text-lg font-extrabold">{t("title")}</h4>
        <p className="text-sm text-ink-soft">{t("intro")}</p>
      </div>
      {rows.map((r) => (
        <fieldset key={r.key}>
          <legend className="mb-2 font-semibold">{t(r.key)}</legend>
          <div role="radiogroup" className="grid grid-cols-5 gap-1.5">
            {[1, 2, 3, 4, 5].map((v) => (
              <button
                key={v}
                type="button"
                role="radio"
                aria-checked={values[r.key] === v}
                aria-label={v === 1 ? `${v} · ${r.low}` : v === 5 ? `${v} · ${r.high}` : String(v)}
                onClick={() => setValues((s) => ({ ...s, [r.key]: v }))}
                className={cx(
                  "min-h-12 rounded-xl border-2 text-sm font-bold transition-all",
                  values[r.key] === v ? "-translate-y-0.5 border-brand bg-brand text-on-brand shadow-lift" : "border-line bg-card hover:border-brand/40",
                )}
              >
                {v}
              </button>
            ))}
          </div>
          <div className="mt-1.5 flex justify-between text-xs text-ink-faint">
            <span>{r.low}</span>
            <span>{r.high}</span>
          </div>
        </fieldset>
      ))}
      <label className="block">
        <span className="mb-1.5 block font-semibold">{t("note")}</span>
        <textarea
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder={t("notePlaceholder")}
          rows={2}
          className="w-full rounded-2xl border-2 border-line bg-paper p-3 text-sm placeholder:text-ink-faint focus:border-brand focus:outline-none"
        />
      </label>
      <div className="flex gap-2">
        <Button onClick={submit} disabled={!ready} variant="lens">
          {t("submit")}
        </Button>
        <Button variant="ghost" onClick={onCancel}>
          {tc("cancel")}
        </Button>
      </div>
    </div>
  );
}

function ChangesCard({ changes, onClose }: { changes: ProfileChange[]; onClose: () => void }) {
  const t = useTranslations("CheckIn");
  const tc = useTranslations("Common");
  const L = useLabels();
  return (
    <section role="status" className="animate-pop overflow-hidden rounded-card bg-lens p-[2px] shadow-lift">
      <div className="space-y-4 rounded-[calc(var(--radius-card)-2px)] bg-card p-6">
        <h2 className="flex items-center gap-2 text-xl font-extrabold">
          <SparkIcon className="text-brand" /> {t("changesTitle")}
        </h2>
        {changes.length === 0 ? (
          <p className="text-ink-soft">{t("noChanges")}</p>
        ) : (
          <ul className="grid gap-2 sm:grid-cols-2">
            {changes.map((c) => (
              <li key={c.dimension} className="flex items-center justify-between gap-3 rounded-2xl bg-sunken p-3 text-sm">
                <span className="font-semibold">{L.dimension(c.dimension)}</span>
                <span className="flex items-center gap-2">
                  {Math.abs(c.scoreDelta) >= 0.02 && (
                    <Badge tone={c.scoreDelta > 0 ? "opportunity" : "passion"}>
                      {c.scoreDelta > 0 ? "▲" : "▼"} {c.scoreDelta > 0 ? t("up") : t("down")}
                    </Badge>
                  )}
                  {c.confidenceDelta >= 0.02 && <Badge tone="brand">{t("confidenceUp")}</Badge>}
                </span>
              </li>
            ))}
          </ul>
        )}
        <div className="flex gap-2">
          <Link href="/profile" className={buttonClass("primary", "sm")}>
            {t("seeProfile")}
          </Link>
          <button type="button" onClick={onClose} className={buttonClass("ghost", "sm")}>
            {tc("close")}
          </button>
        </div>
      </div>
    </section>
  );
}

function DoneCard({ entry, state }: { entry: ExperimentEntry; state: UserState }) {
  const te = useTranslations(`experiments.${entry.experimentId}`);
  const t = useTranslations("CheckIn");
  const checkIn = [...state.checkIns].reverse().find((c) => c.experimentId === entry.experimentId);
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-line bg-card p-5 shadow-soft">
      <div className="flex items-start gap-3">
        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-opportunity text-paper">
          <CheckIcon />
        </span>
        <div>
          <h3 className="font-bold">{te("title")}</h3>
          {checkIn?.note && <p className="text-sm italic text-ink-soft">“{checkIn.note}”</p>}
        </div>
      </div>
      {checkIn && (
        <div className="flex flex-wrap gap-2">
          <Badge>
            {t("energy")} {checkIn.energy}/5
          </Badge>
          <Badge>
            {t("ease")} {checkIn.ease}/5
          </Badge>
        </div>
      )}
    </div>
  );
}
