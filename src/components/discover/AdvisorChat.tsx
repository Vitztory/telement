"use client";

import { useEffect, useId, useMemo, useRef, useState, type FormEvent } from "react";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { questionedDimensions, type Analysis, type UserState } from "@/domain";
import { EXPERIMENTS } from "@/content";
import { Link } from "@/i18n/navigation";
import { ArrowIcon, Button, CheckIcon, SparkIcon, cx } from "@/components/ui";
import { useLabels } from "@/components/shared/labels";
import { userActions } from "@/state/userStore";
import { usePilot } from "@/state/pilotStore";
import { clearLocalChat, loadLocalChat, saveLocalChat } from "@/state/advisorStore";
import { askAdvisor, buildAdvisorContext, clusterForExperiment, loadSavedConversation, startNewConversation } from "@/services/advisor/client";
import { ADVISOR_MAX_CHARS, ADVISOR_MAX_TURNS, cleanAdvisorText, userTurns, type AdvisorMessage } from "@/services/advisor/schema";

const CHIPS = ["accurate", "surprising", "noTime"] as const;
type ErrorKey = "tooLong" | "rateLimited" | "turnLimit" | "newLimit" | "error";
const DURATION = new Map(EXPERIMENTS.map((e) => [e.id, e.durationDays]));

/** An earlier chat found in this browser or (for pilot participants) on our server. */
type Previous = { opening: string; messages: AdvisorMessage[]; suggestion: string | null; updatedAt: string; server: boolean };

/**
 * "Talk it through with the Element Advisor": an optional, short chat on the Discover finish screen.
 * The opening reflection is written locally from the results; nothing is sent until the person confirms
 * they're 18+ and sends a message. The chat is kept in this browser; for pilot participants whose consent
 * covers it, the server keeps it too. An earlier chat can be continued or replaced by a new one; the map
 * and the plan are never touched by either.
 */
export function AdvisorChat({ analysis, state }: { analysis: Analysis; state: UserState }) {
  const t = useTranslations("Advisor");
  const format = useFormatter();
  const locale = useLocale();
  const L = useLabels();
  const id = useId();
  const pilot = usePilot();
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const sending = useRef(false);
  const storedOnServer = pilot.enabled === true && pilot.choice?.status === "joined";

  const context = useMemo(() => buildAdvisorContext(analysis, state), [analysis, state]);
  const freshOpening = useMemo(() => {
    const questioned = questionedDimensions(state.hypotheses);
    const a = analysis.patterns.topAptitudes.find((s) => !questioned.includes(s.dimension));
    const p = analysis.patterns.topPassions.find((s) => !questioned.includes(s.dimension));
    const pathway = analysis.pathways.core[0]?.clusterId;
    if (!a || !p) return t("openingNone");
    const names = { aptitude: L.dimension(a.dimension), passion: L.dimension(p.dimension) };
    return pathway ? t("opening", { ...names, pathway: L.cluster(pathway) }) : t("openingPair", names);
  }, [analysis, state.hypotheses, t, L]);

  const [previous, setPrevious] = useState<Previous | null>(() => {
    const local = loadLocalChat();
    return local && userTurns(local.messages) > 0 ? { ...local, server: false } : null;
  });
  const [opening, setOpening] = useState<string | null>(null); // the opening of the chat in progress (null = fresh)
  const [adult, setAdult] = useState(false);
  const [messages, setMessages] = useState<AdvisorMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ErrorKey | null>(null);
  const [suggestion, setSuggestion] = useState<string | null>(null);

  // Pilot participants: the server copy (if any) is the one to continue; it can hold the chat from another device.
  useEffect(() => {
    if (!storedOnServer) return;
    let live = true;
    void loadSavedConversation().then((c) => {
      if (!live || !c || userTurns(c.messages) === 0) return;
      const [first, ...rest] = c.messages;
      const hasOpening = first?.role === "advisor";
      setPrevious({
        opening: hasOpening ? first.text : freshOpening,
        messages: hasOpening ? rest : c.messages,
        suggestion: c.suggestedExperimentId,
        updatedAt: c.updatedAt,
        server: true,
      });
    });
    return () => {
      live = false;
    };
    // Only on mount / when the pilot status becomes known; the opening fallback doesn't need to re-trigger it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storedOnServer]);

  const shownOpening = opening ?? freshOpening;
  const used = userTurns(messages);
  const done = used >= ADVISOR_MAX_TURNS;
  const deciding = previous !== null && used === 0 && opening === null;
  const canWrite = adult && !busy && !done && !deciding;
  const adopted = suggestion !== null && state.experiments.some((e) => e.experimentId === suggestion && e.status !== "dropped");

  const continuePrevious = () => {
    if (!previous) return;
    setOpening(previous.opening);
    setMessages(previous.messages);
    setSuggestion(previous.suggestion);
    setAdult(true); // confirmed when that chat started
    setPrevious(null);
    setError(null);
    requestAnimationFrame(() => inputRef.current?.focus());
  };

  const startNew = async () => {
    if (busy) return;
    setBusy(true);
    const r = storedOnServer ? await startNewConversation() : "ok";
    setBusy(false);
    if (r === "rateLimited") return setError("newLimit");
    if (r === "error") return setError("error");
    clearLocalChat();
    setPrevious(null);
    setOpening(null);
    setMessages([]);
    setSuggestion(null);
    setError(null);
  };

  const send = async (raw: string) => {
    const text = cleanAdvisorText(raw);
    if (!text || sending.current || !adult || done || deciding) return;
    if (text.length > ADVISOR_MAX_CHARS) return setError("tooLong");
    sending.current = true;
    setBusy(true);
    setError(null);
    const open = shownOpening;
    // The opening reflection is part of the history, so the model knows what the person is reacting to.
    const history: AdvisorMessage[] = [{ role: "advisor", text: open }, ...messages, { role: "user", text }];
    setMessages((m) => [...m, { role: "user", text }]);
    setDraft("");
    const r = await askAdvisor(locale, history, context);
    sending.current = false;
    setBusy(false);
    if ((r.status === "ok" || r.status === "fallback") && r.reply) {
      const next: AdvisorMessage[] = [...messages, { role: "user", text }, { role: "advisor", text: r.reply }];
      const nextSuggestion = r.experimentId ?? suggestion;
      setOpening(open);
      setMessages(next);
      setSuggestion(nextSuggestion);
      saveLocalChat({ opening: open, messages: next, suggestion: nextSuggestion });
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

      {deciding && previous && (
        <div role="group" aria-labelledby={`${id}-resume`} className="mt-5 space-y-3 rounded-2xl border border-brand/30 bg-brand-soft/40 p-4">
          <div>
            <h3 id={`${id}-resume`} className="font-bold">
              {t("resumeTitle")}
            </h3>
            <p className="text-sm text-ink-soft">{t("resumeWhen", { date: format.dateTime(new Date(previous.updatedAt), { dateStyle: "medium", timeStyle: "short" }) })}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="primary" size="sm" onClick={continuePrevious}>
              {t("resumeContinue")}
            </Button>
            <Button variant="secondary" size="sm" disabled={busy} onClick={() => void startNew()}>
              {t("resumeNew")}
            </Button>
          </div>
          <p className="text-xs text-ink-soft">{t("resumeNote")}</p>
        </div>
      )}

      <div role="log" aria-live="polite" aria-label={t("logLabel")} className="mt-5">
        <ol className="space-y-3">
          {[{ role: "advisor" as const, text: shownOpening }, ...messages].map((m, i) => (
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
          {busy && !deciding && (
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
        !deciding && (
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
            <p id={`${id}-pii`} className="text-xs font-medium text-ink-soft">
              {t("piiReminder")}
            </p>
          </div>
        )
      )}
      <p role="status" className="mt-2 min-h-5 text-sm font-medium text-danger">
        {error ? t(`errors.${error}`) : ""}
      </p>
      {used > 0 && (
        <Button variant="ghost" size="sm" className="mt-1" disabled={busy} onClick={() => void startNew()}>
          {t("resumeNew")}
        </Button>
      )}
      <p className="mt-2 text-xs text-ink-faint">
        {t(storedOnServer ? "noticePilot" : "noticePrivate")}{" "}
        <Link href="/privacy" className="underline underline-offset-4">
          {t("privacyLink")}
        </Link>
      </p>
    </section>
  );
}
