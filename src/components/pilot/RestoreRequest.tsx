"use client";

import { useId, useState, type FormEvent } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Button, ChevronIcon, cx } from "@/components/ui";
import { RESTORE_TOKEN_MINUTES } from "@/services/pilot/constants";
import { pilotActions, type RestoreRequestResult } from "@/state/pilotStore";

/**
 * "Get a sign-in link by email": for pilot participants who left an email and want their mapping,
 * plan and advisor chat on this device. The confirmation is the same whether or not the address is
 * in the pilot. `collapsible` shows it behind a small toggle (on the consent screen).
 */
export function RestoreRequest({ collapsible = false, className }: { collapsible?: boolean; className?: string }) {
  const t = useTranslations("Restore");
  const locale = useLocale();
  const id = useId();
  const [open, setOpen] = useState(!collapsible);
  const [email, setEmail] = useState("");
  const [status, setStatus] = useState<"idle" | "sending" | RestoreRequestResult>("idle");

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (status === "sending") return;
    if (!email.trim()) return setStatus("invalid");
    setStatus("sending");
    setStatus(await pilotActions.requestRestore(email, locale));
  };

  const form = (
    <div id={`${id}-panel`} className="space-y-3">
      <div>
        <h2 className="text-base font-bold">{t("requestTitle")}</h2>
        <p className="mt-1 text-sm text-ink-soft">{t("requestBody")}</p>
      </div>
      {status === "ok" ? (
        <p role="status" className="rounded-xl bg-opportunity-soft px-4 py-3 text-sm font-medium text-ink">
          {t("sent", { minutes: RESTORE_TOKEN_MINUTES })}
        </p>
      ) : (
        <form noValidate onSubmit={submit} className="flex flex-col gap-2 sm:flex-row sm:items-end">
          <div className="min-w-0 flex-1">
            <label htmlFor={`${id}-email`} className="block text-sm font-semibold">
              {t("emailLabel")}
            </label>
            <input
              id={`${id}-email`}
              type="email"
              inputMode="email"
              autoComplete="email"
              dir="ltr"
              maxLength={254}
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                if (status !== "sending") setStatus("idle");
              }}
              aria-invalid={status === "invalid" || undefined}
              aria-describedby={`${id}-status`}
              className="mt-1 block min-h-11 w-full rounded-xl border border-line bg-paper px-4 text-base text-ink focus:border-brand focus:outline-none"
            />
          </div>
          <Button type="submit" variant="secondary" disabled={status === "sending"}>
            {status === "sending" ? t("sending") : t("send")}
          </Button>
        </form>
      )}
      <p id={`${id}-status`} role="status" className="min-h-5 text-sm font-medium text-danger">
        {status === "invalid" || status === "rateLimited" || status === "error" ? t(`errors.${status}`) : ""}
      </p>
      <p className="text-xs text-ink-soft">{t("whatsappNote")}</p>
    </div>
  );

  if (!collapsible) return <div className={className}>{form}</div>;
  return (
    <div className={className}>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={`${id}-panel`}
        onClick={() => setOpen((o) => !o)}
        className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-brand underline-offset-4 hover:underline"
      >
        {t("requestToggle")}
        <ChevronIcon className={cx("h-4 w-4 transition-transform", open && "rotate-180")} />
      </button>
      {open && <div className="mt-2">{form}</div>}
    </div>
  );
}
