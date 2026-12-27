"use client";

import { useId, useState, type FormEvent } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Button } from "@/components/ui";
import { pilotActions } from "@/state/pilotStore";

type Outcome = Awaited<ReturnType<typeof pilotActions.requestRestore>>;
const MESSAGE: Record<Outcome, string> = {
  ok: "restoreSent",
  invalidEmail: "restoreInvalidEmail",
  rateLimited: "restoreRateLimited",
  unavailable: "restoreUnavailable",
  error: "restoreError",
};

/**
 * "In the pilot on another device?": asks for a link by email. The answer never says whether the address
 * is on file (the server answers the same either way). The address isn't kept in this browser.
 */
export function RestoreRequest({ heading: Heading = "h4" }: { heading?: "h2" | "h4" }) {
  const t = useTranslations("Pilot");
  const locale = useLocale();
  const id = useId();
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<Outcome | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!email.trim() || busy) return;
    setBusy(true);
    setOutcome(null);
    const r = await pilotActions.requestRestore(email.trim(), locale);
    setBusy(false);
    setOutcome(r);
    if (r === "ok") setEmail("");
  };

  return (
    <form onSubmit={submit} noValidate aria-labelledby={`${id}-title`} className="space-y-3 rounded-xl bg-sunken/60 p-4">
      <Heading id={`${id}-title`} className="text-sm font-bold">
        {t("restoreTitle")}
      </Heading>
      <p className="text-sm leading-relaxed text-ink-soft">{t("restoreBody")}</p>
      <div className="flex flex-wrap items-end gap-2">
        <label className="min-w-0 flex-1 basis-56">
          <span className="mb-1 block text-sm font-semibold">{t("restoreEmail")}</span>
          <input
            type="email"
            dir="ltr"
            autoComplete="email"
            inputMode="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            aria-invalid={outcome === "invalidEmail" || undefined}
            className="block min-h-11 w-full rounded-xl border-2 border-line bg-paper px-3 text-base focus:border-brand focus:outline-none"
          />
        </label>
        <Button type="submit" variant="secondary" disabled={busy || !email.trim()}>
          {busy ? t("restoreSending") : t("restoreSend")}
        </Button>
      </div>
      <p role="status" className={outcome && outcome !== "ok" ? "text-sm font-medium text-danger" : "text-sm font-medium text-opportunity-deep"}>
        {outcome ? t(MESSAGE[outcome]) : ""}
      </p>
    </form>
  );
}
