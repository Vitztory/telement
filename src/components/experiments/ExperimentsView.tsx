"use client";

import { useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { analyze, diffProfiles, type ExperimentEntry, type ProfileChange, type UserState } from "@/domain";
import { CONTENT, EXPERIMENTS } from "@/content";
import { Link } from "@/i18n/navigation";
import { ArrowIcon, Badge, Button, Card, SectionTitle, buttonClass, cx } from "@/components/ui";
import { useLabels } from "@/components/shared/labels";
import { useUserState, userActions } from "@/state/userStore";
import { ExperimentMeta } from "./ExperimentMeta";
import { useAIInsights } from "@/state/useAIInsights";
import { AIBadge } from "@/components/ai/AIConsentToggle";
import type { AIInsights } from "@/services/ai";

const expById = new Map(EXPERIMENTS.map((e) => [e.id, e]));

export function ExperimentsView() {
  const state = useUserState();
  const t = useTranslations("Experiments");
  const tc = useTranslations("Common");
  const [changes, setChanges] = useState<{ experimentId: string; list: ProfileChange[] } | null>(null);
  const ai = useAIInsights();
  const tai = useTranslations("AI");

  if (!state) return <p className="text-center text-ink-soft">{tc("loading")}</p>;

  const active = state.experiments.filter((e) => e.status === "active");
  const done = state.experiments.filter((e) => e.status === "completed");

  return (
    <div className="space-y-10">
      <header>
        <h1 className="text-3xl font-bold">{t("title")}</h1>
        <p className="mt-2 max-w-2xl text-ink-soft">{t("subtitle")}</p>
      </header>

      {ai.status === "notCached" && active.length > 0 && (
        <p className="text-sm text-ink-soft">
          ✦{" "}
          <Link href="/profile" className="text-brand underline underline-offset-4">
            {tai("onProfileHint")}
          </Link>
        </p>
      )}

      {changes && <ChangesCard changes={changes.list} onClose={() => setChanges(null)} />}

      {state.experiments.length === 0 && (
        <Card className="space-y-4 py-12 text-center">
          <p className="text-ink-soft">{t("empty")}</p>
          <Link href="/pathways" className={buttonClass("primary")}>
            {t("emptyCta")} <ArrowIcon />
          </Link>
        </Card>
      )}

      {active.length > 0 && (
        <section>
          <SectionTitle title={t("active")} />
          <div className="space-y-4">
            {active.map((e) => (
              <ExperimentCard
                key={e.experimentId}
                entry={e}
                state={state}
                tailored={ai.insights?.experimentPrompts.find((p) => p.experimentId === e.experimentId)}
                onCheckedIn={(list) => setChanges({ experimentId: e.experimentId, list })} />
            ))}
          </div>
        </section>
      )}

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
  const te = useTranslations(`experiments.${entry.experimentId}`);
  const format = useFormatter();
  const L = useLabels();
  const [checkingIn, setCheckingIn] = useState(false);
  const [showOriginal, setShowOriginal] = useState(false);
  const tai = useTranslations("AI");
  const useTailored = Boolean(tailored) && !showOriginal;
  const exp = expById.get(entry.experimentId);
  if (!exp) return null;

  return (
    <Card className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="text-lg font-semibold">{te("title")}</h3>
          <p className="text-sm text-ink-soft">{te("summary")}</p>
        </div>
        <Badge tone="brand">{t("forPathway", { name: L.cluster(entry.clusterId) })}</Badge>
      </div>
      <ExperimentMeta experiment={exp} />
      <p className="text-xs text-ink-soft">{t("startedOn", { date: format.dateTime(new Date(entry.startedAt), { dateStyle: "medium" }) })}</p>

      <div>
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <h4 className="text-sm font-medium">{t("steps")}</h4>
          {useTailored && <AIBadge label={tai("tailoredBadge")} />}
          {tailored && (
            <button type="button" onClick={() => setShowOriginal((v) => !v)} className="text-xs text-brand underline underline-offset-4">
              {showOriginal ? tai("showTailored") : tai("showOriginal")}
            </button>
          )}
        </div>
        {useTailored && <p className="mb-2 text-sm italic">{tailored!.intro}</p>}
        <ol className="space-y-2">
          {[1, 2, 3].map((n) => (
            <li key={n} className="flex gap-3 text-sm">
              <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-brand-soft text-xs font-semibold text-brand">{n}</span>
              <span>{useTailored ? tailored!.steps[n - 1] : te(`step${n}`)}</span>
            </li>
          ))}
        </ol>
      </div>

      <p className="rounded-xl bg-attitude-soft/60 p-3 text-sm">
        <span className="font-medium">{t("reflectPrompt")}: </span>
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
        <div className="flex gap-2">
          <Button onClick={() => setCheckingIn(true)}>{t("checkIn")}</Button>
          <Button variant="ghost" onClick={() => userActions.dropExperiment(exp.id)}>
            {t("drop")}
          </Button>
        </div>
      )}
    </Card>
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
    <div className="space-y-5 rounded-xl border border-brand/30 bg-brand-soft/30 p-4">
      <div>
        <h4 className="font-semibold">{t("title")}</h4>
        <p className="text-sm text-ink-soft">{t("intro")}</p>
      </div>
      {rows.map((r) => (
        <fieldset key={r.key}>
          <legend className="mb-2 text-sm font-medium">{t(r.key)}</legend>
          <div role="radiogroup" className="flex items-center gap-2">
            <span className="w-24 text-xs text-ink-soft">{r.low}</span>
            {[1, 2, 3, 4, 5].map((v) => (
              <button
                key={v}
                type="button"
                role="radio"
                aria-checked={values[r.key] === v}
                aria-label={`${v}`}
                onClick={() => setValues((s) => ({ ...s, [r.key]: v }))}
                className={cx(
                  "h-9 w-9 rounded-full border-2 text-sm transition-all",
                  values[r.key] === v ? "border-brand bg-brand text-white" : "border-line bg-card hover:border-brand/50",
                )}
              >
                {v}
              </button>
            ))}
            <span className="w-24 text-end text-xs text-ink-soft">{r.high}</span>
          </div>
        </fieldset>
      ))}
      <label className="block text-sm">
        <span className="mb-1 block font-medium">{t("note")}</span>
        <textarea
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder={t("notePlaceholder")}
          rows={2}
          className="w-full rounded-xl border border-line bg-card p-3"
        />
      </label>
      <div className="flex gap-2">
        <Button onClick={submit} disabled={!ready}>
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
    <Card className="space-y-3 border-opportunity/40 bg-opportunity-soft/50" role="status">
      <h2 className="font-semibold">{t("changesTitle")}</h2>
      {changes.length === 0 ? (
        <p className="text-sm text-ink-soft">{t("noChanges")}</p>
      ) : (
        <ul className="space-y-1 text-sm">
          {changes.map((c) => (
            <li key={c.dimension}>
              <span className="font-medium">{L.dimension(c.dimension)}</span>
              {": "}
              {Math.abs(c.scoreDelta) >= 0.02 && (
                <span className={c.scoreDelta > 0 ? "text-opportunity" : "text-passion"}>
                  {c.scoreDelta > 0 ? "▲" : "▼"} {c.scoreDelta > 0 ? t("up") : t("down")}
                </span>
              )}
              {c.confidenceDelta >= 0.02 && <span className="ms-2 text-ink-soft">· {t("confidenceUp")}</span>}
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
    </Card>
  );
}

function DoneCard({ entry, state }: { entry: ExperimentEntry; state: UserState }) {
  const te = useTranslations(`experiments.${entry.experimentId}`);
  const t = useTranslations("CheckIn");
  const checkIn = [...state.checkIns].reverse().find((c) => c.experimentId === entry.experimentId);
  return (
    <Card className="flex flex-wrap items-center justify-between gap-3 py-4">
      <div>
        <h3 className="font-medium">✓ {te("title")}</h3>
        {checkIn?.note && <p className="text-sm italic text-ink-soft">“{checkIn.note}”</p>}
      </div>
      {checkIn && (
        <div className="flex gap-2 text-xs text-ink-soft">
          <Badge>{t("energy")} {checkIn.energy}/5</Badge>
          <Badge>{t("ease")} {checkIn.ease}/5</Badge>
        </div>
      )}
    </Card>
  );
}
