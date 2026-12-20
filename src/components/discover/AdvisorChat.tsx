"use client";

import { useEffect, useId, useMemo, useRef, useState, type FormEvent } from "react";
import { useLocale, useTranslations } from "next-intl";
import { questionedDimensions, type Analysis, type UserState } from "@/domain";
import { EXPERIMENTS } from "@/content";
import { Link } from "@/i18n/navigation";
import { ArrowIcon, Button, CheckIcon, SparkIcon, cx } from "@/components/ui";
import { useLabels } from "@/components/shared/labels";
import { userActions } from "@/state/userStore";
import { pilotActions, usePilot, type AdvisorConsentResult } from "@/state/pilotStore";
import { emptyChat, fetchSavedConversation, fromSaved, loadChat, pushUnsaved, saveChat, startSavedConversation, type StoredChat } from "@/state/advisorChatStore";
import { askAdvisor, buildAdvisorContext, clusterForExperiment } from "@/services/advisor/client";
import { ADVISOR_MAX_CHARS, ADVISOR_MAX_TURNS, cleanAdvisorText, userTurns, type AdvisorMessage } from "@/services/advisor/schema";

const CHIPS = ["accurate", "surprising", "noTime"] as const;
type ErrorKey = "tooLong" | "rateLimited" | "turnLimit" | "error";
const DURATION = new Map(EXPERIMENTS.map((e) => [e.id, e.durationDays]));

/**
 * "Talk it through with the Element Advisor": an optional, short chat on the Discover finish screen.
 * The opening reflection is written locally from the results; nothing is sent until the person
 * confirms they're 18+ and sends a message (a quick reply or their own text).
 * The conversation is kept in this browser, so coming back offers "continue" or "start a new one"
 * (continuing keeps the message count; a new conversation starts it again). Pilot participants are
 * asked once whether it may also be saved with their pilot data (SaveChatConsent); only after a yes to
 * the current wording is anything sent to be saved. None of this touches the map or the experiments.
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
  const [chat, setChat] = useState<StoredChat>(loadChat);
  // A conversation from an earlier visit is shown only after choosing to continue it.
  const [resume, setResume] = useState<"ask" | "go">(() => (chat.messages.length ? "ask" : "go"));
  const [startedNew, setStartedNew] = useState(false);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ErrorKey | null>(null);
  const { messages, suggestion } = chat;
  const chatRef = useRef(chat);
  useEffect(() => {
    chatRef.current = chat;
    saveChat(chat);
  }, [chat]);

  const pilot = usePilot();
  const joined = pilot.enabled === true && pilot.choice?.status === "joined";
  const [consent, setConsent] = useState<AdvisorConsentResult | null>(null);
  useEffect(() => {
    if (!joined) return;
    let live = true;
    void pilotActions.advisorConsent().then((c) => live && setConsent(c));
    return () => {
      live = false;
    };
  }, [joined]);
  const consentNow = joined ? consent : null;
  // After answering in this visit, a short confirmation takes the card's place (and its focus).
  const [answered, setAnswered] = useState<"accepted" | "declined" | null>(null);
  const answeredRef = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (answered) answeredRef.current?.focus();
  }, [answered]);

  const accepted = consentNow === "accepted";
  const syncing = useRef(false);

  // With a yes to saving: pick up the conversation saved on our server (e.g. from another device)
  // when this browser has none, or has an older copy of the same one.
  useEffect(() => {
    if (!accepted) return;
    let live = true;
    void fetchSavedConversation().then((saved) => {
      const c = chatRef.current;
      if (!live || !saved || !saved.messages.length) return;
      if (c.messages.length === 0 || (c.serverId === saved.id && saved.messages.length > c.messages.length)) {
        setChat(fromSaved(saved, c));
        if (c.messages.length === 0) setResume("ask");
      }
    });
    return () => {
      live = false;
    };
  }, [accepted]);

  // With a yes to saving: send what isn't saved yet, after each finished exchange (and once, right after the yes).
  useEffect(() => {
    if (!accepted || busy || syncing.current || chat.savedCount >= chat.messages.length) return;
    syncing.current = true;
    const snapshot = chat;
    void pushUnsaved(snapshot, locale).then((r) => {
      syncing.current = false;
      if (r) setChat((c) => (c.localId === snapshot.localId ? { ...c, serverId: r.serverId, savedCount: Math.min(r.savedCount, c.messages.length) } : c));
    });
  }, [accepted, busy, chat, locale]);

  /** "Start a new conversation": clears only the chat (and archives the saved one). Answers, map and experiments stay. */
  const startNew = () => {
    const fresh = emptyChat();
    setChat(fresh);
    setResume("go");
    setStartedNew(true);
    setDraft("");
    setError(null);
    if (accepted) {
      void startSavedConversation(locale).then((serverId) => {
        if (serverId) setChat((c) => (c.localId === fresh.localId && !c.serverId ? { ...c, serverId, savedCount: 0 } : c));
      });
    }
  };

  const used = userTurns(messages);
  const done = used >= ADVISOR_MAX_TURNS;
  const canWrite = adult && !busy && !done;
  const adopted = suggestion !== null && state.experiments.some((e) => e.experimentId === suggestion && e.status !== "dropped");

  const send = async (raw: string) => {
    const text = cleanAdvisorText(raw);
    if (!text || sending.current || !adult || done || resume === "ask") return;
    if (text.length > ADVISOR_MAX_CHARS) return setError("tooLong");
    sending.current = true;
    setBusy(true);
    setError(null);
    setStartedNew(false);
    // The opening reflection is part of the history, so the model knows what the person is reacting to.
    const history: AdvisorMessage[] = [{ role: "advisor", text: opening }, ...messages, { role: "user", text }];
    setChat((c) => ({ ...c, messages: [...c.messages, { role: "user", text }], updatedAt: new Date().toISOString() }));
    setDraft("");
    const r = await askAdvisor(locale, history, context);
    sending.current = false;
    setBusy(false);
    if ((r.status === "ok" || r.status === "fallback") && r.reply) {
      const reply = r.reply;
      const suggested = r.experimentId ?? null;
      setChat((c) => ({
        ...c,
        messages: [...c.messages, { role: "advisor", text: reply }],
        ...(suggested ? { suggestion: suggested, suggestionIndex: c.messages.length } : {}),
        updatedAt: new Date().toISOString(),
      }));
      inputRef.current?.focus();
      return;
    }
    // Nothing was answered: take the message back so it can be sent again.
    setChat((c) => ({ ...c, messages: c.messages.slice(0, -1), savedCount: Math.min(c.savedCount, c.messages.length - 1) }));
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

      {resume === "ask" ? (
        <ResumeChoice count={userTurns(messages)} onContinue={() => setResume("go")} onNew={startNew} />
      ) : (
        <>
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

          {startedNew && (
            <p role="status" className="mt-4 text-sm font-medium text-ink-soft">
              {t("newChatDone")}
            </p>
          )}
          {messages.length > 0 && !busy && (
            <button type="button" onClick={startNew} className="mt-4 inline-flex min-h-11 items-center text-sm font-semibold text-brand underline underline-offset-4">
              {t("newChat")}
            </button>
          )}

          {consentNow === "pending" && (
            <SaveChatConsent
              onAnswered={(c) => {
                setConsent(c);
                setAnswered(c);
              }}
            />
          )}
          {joined && answered && (
            <p ref={answeredRef} tabIndex={-1} role="status" className="mt-5 flex items-center gap-2 rounded-2xl bg-sunken px-4 py-3 text-sm font-medium focus:outline-none">
              <CheckIcon className="h-4 w-4 shrink-0" /> {t(answered === "accepted" ? "saveAccepted" : "saveDeclined")}
            </p>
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
        </>
      )}
      <p className="mt-2 text-xs text-ink-faint">
        {t(consentNow === "accepted" ? "noticeSaved" : "notice")}{" "}
        <Link href="/privacy" className="underline underline-offset-4">
          {t("privacyLink")}
        </Link>
      </p>
    </section>
  );
}

/**
 * Asked once, of pilot participants only: may this chat be saved with their pilot data?
 * Two equal choices; either answer is stored on the server, so the card does not come back.
 * It never blocks the chat, and neither answer changes the map or the chosen experiments.
 */
function SaveChatConsent({ onAnswered }: { onAnswered: (c: "accepted" | "declined") => void }) {
  const t = useTranslations("Advisor");
  const id = useId();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);

  const answer = async (accept: boolean) => {
    setBusy(true);
    setError(false);
    const ok = await pilotActions.setAdvisorConsent(accept);
    setBusy(false);
    if (ok) onAnswered(accept ? "accepted" : "declined");
    else setError(true);
  };

  return (
    <div role="group" aria-labelledby={`${id}-save`} aria-describedby={`${id}-save-body`} className="mt-5 rounded-2xl border border-brand/25 bg-brand-soft/30 p-4 sm:p-5">
      <h3 id={`${id}-save`} className="font-bold">
        {t("saveTitle")}
      </h3>
      <p id={`${id}-save-body`} className="mt-1 text-sm leading-relaxed">
        {t("saveBody")}
      </p>
      <p className="mt-2 text-xs text-ink-soft">{t("saveNote")}</p>
      <div className="mt-4 flex flex-wrap gap-2">
        <Button variant="primary" disabled={busy} onClick={() => void answer(true)}>
          {t("saveYes")}
        </Button>
        <Button variant="secondary" disabled={busy} onClick={() => void answer(false)}>
          {t("saveNo")}
        </Button>
      </div>
      <p role="status" className="mt-2 min-h-5 text-sm font-medium text-danger">
        {error ? t("saveError") : ""}
      </p>
    </div>
  );
}

/** Coming back to an earlier conversation on this device: continue it (the message count carries on) or start a new one. */
function ResumeChoice({ count, onContinue, onNew }: { count: number; onContinue: () => void; onNew: () => void }) {
  const t = useTranslations("Advisor");
  const id = useId();
  return (
    <div role="group" aria-labelledby={`${id}-resume`} aria-describedby={`${id}-resume-body`} className="mt-5 rounded-2xl border border-line bg-sunken/60 p-4 sm:p-5">
      <h3 id={`${id}-resume`} className="font-bold">
        {t("resumeTitle")}
      </h3>
      <p id={`${id}-resume-body`} className="mt-1 text-sm leading-relaxed">
        {t("resumeBody", { used: count, max: ADVISOR_MAX_TURNS })}
      </p>
      <div className="mt-4 flex flex-wrap gap-2">
        <Button variant="primary" onClick={onContinue}>
          {t("resumeContinue")}
        </Button>
        <Button variant="secondary" onClick={onNew}>
          {t("newChat")}
        </Button>
      </div>
    </div>
  );
}
