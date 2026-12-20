"use client";

import { useId, useMemo, useRef, useState, type FormEvent } from "react";
import { useLocale, useTranslations } from "next-intl";
import { questionedDimensions, type Analysis, type UserState } from "@/domain";
import { EXPERIMENTS } from "@/content";
import { Link } from "@/i18n/navigation";
import { ArrowIcon, Button, CheckIcon, SparkIcon, cx } from "@/components/ui";
import { useLabels } from "@/components/shared/labels";
import { userActions } from "@/state/userStore";
import { askAdvisor, buildAdvisorContext, clusterForExperiment } from "@/services/advisor/client";
import { ADVISOR_MAX_CHARS, ADVISOR_MAX_TURNS, cleanAdvisorText, userTurns, type AdvisorMessage } from "@/services/advisor/schema";

const CHIPS = ["accurate", "surprising", "noTime"] as const;
type ErrorKey = "tooLong" | "rateLimited" | "turnLimit" | "error";
const DURATION = new Map(EXPERIMENTS.map((e) => [e.id, e.durationDays]));

/**
 * "Talk it through with the Element Advisor": an optional, short chat on the Discover finish screen.
 * The opening reflection is written locally from the results; nothing is sent until the person
 * confirms they're 18+ and sends a message (a quick reply or their own text). The chat lives only
 * in this component's memory and is never saved.
 */
export function AdvisorChat({ analysis, state }: { analysis: Analysis; state: UserState }) {
  const t = useTranslations("Advisor");
  const locale = useLocale();
  const L = useLabels();
  const id = useId();
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const sending = useRef(false);

  const context = useMemo(() => buildAdvisorContext(analysis, state), [analysis, state]);
  const opening = useMemo(() => {
    const questioned = questionedDimensions(state.hypotheses);
    const a = analysis.patterns.topAptitudes.find((s) => !questioned.includes(s.dimension));
    const p = analysis.patterns.topPassions.find((s) => !questioned.includes(s.dimension));
    const pathway = analysis.pathways.core[0]?.clusterId;
    if (!a || !p) return t("openingNone");
    const names = { aptitude: L.dimension(a.dimension), passion: L.dimension(p.dimension) };
    return pathway ? t("opening", { ...names, pathway: L.cluster(pathway) }) : t("openingPair", names);
  }, [analysis, state.hypotheses, t, L]);

  const [adult, setAdult] = useState(false);
  const [messages, setMessages] = useState<AdvisorMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ErrorKey | null>(null);
  const [suggestion, setSuggestion] = useState<string | null>(null);

  const used = userTurns(messages);
  const done = used >= ADVISOR_MAX_TURNS;
  const canWrite = adult && !busy && !done;
  const adopted = suggestion !== null && state.experiments.some((e) => e.experimentId === suggestion && e.status !== "dropped");

  const send = async (raw: string) => {
    const text = cleanAdvisorText(raw);
    if (!text || sending.current || !adult || done) return;
    if (text.length > ADVISOR_MAX_CHARS) return setError("tooLong");
    sending.current = true;
    setBusy(true);
    setError(null);
    // The opening reflection is part of the history, so the model knows what the person is reacting to.
    const history: AdvisorMessage[] = [{ role: "advisor", text: opening }, ...messages, { role: "user", text }];
    setMessages((m) => [...m, { role: "user", text }]);
    setDraft("");
    const r = await askAdvisor(locale, history, context);
    sending.current = false;
    setBusy(false);
    if ((r.status === "ok" || r.status === "fallback") && r.reply) {
      setMessages((m) => [...m, { role: "advisor", text: r.reply! }]);
      if (r.experimentId) setSuggestion(r.experimentId);
      inputRef.current?.focus();
      return;
    }
    // Nothing was answered: take the message back so it can be sent again.
    setMessages((m) => m.slice(0, -1));
    setDraft(text);
    setError(r.status === "tooLong" || r.status === "rateLimited" || r.status === "turnLimit" ? r.status : "error");
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    void send(draft);
  };

  const adopt = () => {
    if (!suggestion) return;
    const cluster = clusterForExperiment(suggestion, context.corePathways);
    if (cluster) userActions.addExperiment(suggestion, cluster);
  };

  return (
    <section aria-labelledby={`${id}-title`} className="mt-6 rounded-card border border-line bg-card p-5 shadow-soft sm:p-7">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 id={`${id}-title`} className="flex items-center gap-2 text-lg font-bold leading-snug sm:text-xl">
            <SparkIcon className="h-5 w-5 shrink-0 text-brand" /> {t("title")}
          </h2>
          <p className="mt-1 text-sm text-ink-soft">{t("subtitle")}</p>
        </div>
        <p className="shrink-0 rounded-full bg-sunken px-2.5 py-1 text-xs font-semibold tabular-nums text-ink-soft" aria-label={t("turnsLabel", { used, max: ADVISOR_MAX_TURNS })}>
          <span dir="ltr">{t("turns", { used, max: ADVISOR_MAX_TURNS })}</span>
        </p>
      </div>

      <div role="log" aria-live="polite" aria-label={t("logLabel")} className="mt-5">
        <ol className="space-y-3">
          {[{ role: "advisor" as const, text: opening }, ...messages].map((m, i) => (
            <li key={i} className={cx("flex", m.role === "user" ? "justify-end" : "justify-start")}>
              <p
                dir="auto"
                className={cx(
                  "max-w-[85%] whitespace-pre-line rounded-2xl px-4 py-2.5 text-start leading-relaxed",
                  m.role === "user" ? "rounded-ee-md bg-brand text-on-brand" : "rounded-es-md bg-sunken text-ink",
                )}
              >
                <span className="sr-only">{t(m.role === "user" ? "you" : "advisor")} </span>
                {m.text}
              </p>
            </li>
          ))}
          {busy && (
            <li className="flex justify-start">
              <p className="rounded-2xl rounded-es-md bg-sunken px-4 py-2.5 text-sm text-ink-soft motion-safe:animate-pulse">{t("thinking")}</p>
            </li>
          )}
        </ol>
      </div>

      {suggestion && (
        <div className="mt-4 flex flex-wrap items-center gap-3 rounded-2xl bg-opportunity-soft p-3">
          {adopted ? (
            <>
              <span className="flex items-center gap-2 font-semibold text-ink" role="status">
                <CheckIcon className="h-4 w-4" /> {t("adopted")}
              </span>
              <Link href="/experiments" className="min-h-11 content-center font-semibold text-ink underline underline-offset-4">
                {t("openPlan")} <ArrowIcon className="inline h-4 w-4" />
              </Link>
            </>
          ) : (
            <Button variant="primary" size="sm" onClick={adopt}>
              {t("adopt", { experiment: L.experiment(suggestion), days: String(DURATION.get(suggestion) ?? 7) })}
            </Button>
          )}
        </div>
      )}

      {done ? (
        <p role="status" className="mt-5 text-sm font-medium text-ink-soft">
          {t("limitReached")}
        </p>
      ) : (
        <div className="mt-5 space-y-3">
          <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm font-semibold">
            <input type="checkbox" checked={adult} onChange={(e) => setAdult(e.target.checked)} className="h-5 w-5 shrink-0 accent-brand" />
            {t("adult")}
          </label>
          {!adult && <p className="text-xs text-ink-soft">{t("adultNote")}</p>}

          {used === 0 && (
            <div role="group" aria-label={t("chipsLabel")} className="flex flex-wrap gap-2">
              {CHIPS.map((c) => (
                <button
                  key={c}
                  type="button"
                  disabled={!canWrite}
                  onClick={() => void send(t(`chips.${c}`))}
                  className="inline-flex min-h-11 items-center rounded-full border border-line bg-card px-4 text-sm font-semibold text-ink transition hover:border-brand/40 hover:bg-brand-soft/40 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {t(`chips.${c}`)}
                </button>
              ))}
            </div>
          )}

          <form onSubmit={submit} noValidate className="flex items-end gap-2">
            <div className="min-w-0 flex-1">
              <label htmlFor={`${id}-input`} className="sr-only">
                {t("inputLabel")}
              </label>
              <textarea
                id={`${id}-input`}
                ref={inputRef}
                rows={2}
                dir="auto"
                maxLength={ADVISOR_MAX_CHARS}
                value={draft}
                disabled={!adult || done}
                placeholder={t("placeholder")}
                aria-describedby={`${id}-pii`}
                onChange={(e) => {
                  setDraft(e.target.value);
                  if (error === "tooLong") setError(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    void send(draft);
                  }
                }}
                className="block min-h-12 w-full resize-y rounded-xl border border-line bg-paper px-4 py-2.5 text-base text-ink placeholder:text-ink-faint focus:border-brand focus:outline-none disabled:cursor-not-allowed disabled:opacity-60"
              />
            </div>
            <Button type="submit" variant="primary" disabled={!canWrite || !draft.trim()}>
              {t("send")}
            </Button>
          </form>
          {draft.length > ADVISOR_MAX_CHARS * 0.8 && <p className="text-xs text-ink-soft">{t("charCount", { count: draft.length, max: ADVISOR_MAX_CHARS })}</p>}
          <p role="status" className="min-h-5 text-sm font-medium text-danger">
            {error ? t(`errors.${error}`) : ""}
          </p>
          <p id={`${id}-pii`} className="text-xs font-medium text-ink-soft">
            {t("piiReminder")}
          </p>
        </div>
      )}
      <p className="mt-2 text-xs text-ink-faint">
        {t("notice")}{" "}
        <Link href="/privacy" className="underline underline-offset-4">
          {t("privacyLink")}
        </Link>
      </p>
    </section>
  );
}
