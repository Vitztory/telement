"use client";

import { useId, useRef, useState, type FormEvent } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { Button, CheckIcon, cx } from "@/components/ui";
import { FEEDBACK_MAX_CHARS, FEEDBACK_RATINGS, type FeedbackRating } from "@/services/pilot/constants";
import { pilotActions, usePilot, type FeedbackResult } from "@/state/pilotStore";

const FIELDS = ["whatWorked", "whatMissed", "oneChange"] as const;
type Field = (typeof FIELDS)[number];

/**
 * Short pilot feedback: an optional quick rating and three optional questions; at least one is needed.
 * Used on the Discover finish screen and in the "Send pilot feedback" dialog.
 * After a successful send the form is replaced by a thank-you, so it can't be sent twice by accident.
 */
export function FeedbackForm({ headingLevel = 2, onSent, className }: { headingLevel?: 2 | 3; onSent?: () => void; className?: string }) {
  const t = useTranslations("Feedback");
  const locale = useLocale();
  const { choice } = usePilot();
  const id = useId();
  const [rating, setRating] = useState<FeedbackRating | null>(null);
  const [texts, setTexts] = useState<Record<Field, string>>({ whatWorked: "", whatMissed: "", oneChange: "" });
  const [status, setStatus] = useState<"idle" | "sending" | "sent" | Exclude<FeedbackResult, "ok">>("idle");
  const sending = useRef(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (sending.current || status === "sent") return;
    if (!rating && FIELDS.every((f) => !texts[f].trim())) {
      setStatus("empty");
      return;
    }
    sending.current = true;
    setStatus("sending");
    const result = await pilotActions.sendFeedback(locale, { clarityRating: rating, ...texts });
    sending.current = false;
    setStatus(result === "ok" ? "sent" : result);
    if (result === "ok") onSent?.();
  };

  const H = headingLevel === 2 ? "h2" : "h3";
  if (status === "sent") {
    return (
      <div role="status" className={cx("flex items-start gap-3 rounded-2xl bg-opportunity-soft p-4 text-ink", className)}>
        <span aria-hidden className="mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full bg-opportunity-deep text-on-brand">
          <CheckIcon className="h-4 w-4" />
        </span>
        <p className="font-medium">{t("thanks")}</p>
      </div>
    );
  }

  const busy = status === "sending";
  const error = status === "empty" || status === "tooLong" || status === "rateLimited" || status === "error" ? t(`errors.${status}`) : "";
  return (
    <form noValidate onSubmit={submit} aria-labelledby={`${id}-title`} className={cx("space-y-5", className)}>
      <div>
        <H id={`${id}-title`} className="text-lg font-bold leading-snug sm:text-xl">
          {t("title")}
        </H>
        <p className="mt-1 text-sm text-ink-soft">{t("subtitle")}</p>
      </div>

      <fieldset>
        <legend className="text-sm font-semibold">{t("ratingLabel")}</legend>
        <div className="mt-2 flex flex-wrap gap-2">
          {FEEDBACK_RATINGS.map((r) => {
            const on = rating === r;
            return (
              <button
                key={r}
                type="button"
                aria-pressed={on}
                onClick={() => {
                  setRating(on ? null : r);
                  if (status === "empty") setStatus("idle");
                }}
                className={cx(
                  "inline-flex min-h-11 items-center gap-1.5 rounded-full border px-4 text-sm font-semibold transition",
                  on ? "border-brand bg-brand text-on-brand shadow-soft" : "border-line bg-card text-ink hover:border-brand/40 hover:bg-brand-soft/40",
                )}
              >
                {on && <CheckIcon className="h-4 w-4" />}
                {t(`ratings.${r}`)}
              </button>
            );
          })}
        </div>
      </fieldset>

      {FIELDS.map((f) => (
        <div key={f}>
          <label htmlFor={`${id}-${f}`} className="block text-sm font-semibold">
            {t(`questions.${f}`)}
          </label>
          <textarea
            id={`${id}-${f}`}
            rows={2}
            maxLength={FEEDBACK_MAX_CHARS}
            value={texts[f]}
            onChange={(e) => {
              const value = e.target.value;
              setTexts((x) => ({ ...x, [f]: value }));
              if (status === "empty" || status === "tooLong") setStatus("idle");
            }}
            aria-describedby={texts[f].length > FEEDBACK_MAX_CHARS * 0.9 ? `${id}-${f}-count` : undefined}
            className="mt-1 block min-h-16 w-full resize-y rounded-xl border border-line bg-paper px-4 py-2.5 text-base text-ink placeholder:text-ink-faint focus:border-brand focus:outline-none"
          />
          {texts[f].length > FEEDBACK_MAX_CHARS * 0.9 && (
            <p id={`${id}-${f}-count`} className="mt-1 text-xs text-ink-soft">
              {t("charCount", { count: texts[f].length, max: FEEDBACK_MAX_CHARS })}
            </p>
          )}
        </div>
      ))}

      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" variant="primary" disabled={busy}>
          {busy ? t("sending") : t("submit")}
        </Button>
        <span className="text-xs text-ink-soft">{t("optional")}</span>
      </div>
      <p role="status" className="min-h-5 text-sm font-medium text-danger">
        {error}
      </p>
      <p className="text-xs text-ink-faint">
        {choice?.status === "joined" ? t("privacyJoined") : t("privacyAnon")}{" "}
        <Link href="/privacy" className="underline underline-offset-4">
          {t("privacyLink")}
        </Link>
      </p>
    </form>
  );
}

/** True when the server can store feedback (the pilot database is configured). */
export function useFeedbackAvailable() {
  return usePilot().enabled === true;
}
