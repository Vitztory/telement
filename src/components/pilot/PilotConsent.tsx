"use client";

import { useId, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { Button } from "@/components/ui";
import { pilotActions, usePilot } from "@/state/pilotStore";
import { RestoreRequest } from "./RestoreRequest";

/**
 * Shown once before Discover, only while the pilot is running. Two equal choices:
 * joining needs both boxes ticked (18+ and consent); continuing privately sends nothing, ever.
 */
export function PilotConsent() {
  const t = useTranslations("Pilot");
  const locale = useLocale();
  const id = useId();
  const [adult, setAdult] = useState(false);
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const { restore, reconsent } = usePilot();

  const join = async () => {
    setBusy(true);
    setError(false);
    const ok = await pilotActions.join(locale);
    setBusy(false);
    if (!ok) setError(true);
  };

  const check = "mt-0.5 h-5 w-5 shrink-0 accent-brand";
  return (
    <section aria-labelledby={`${id}-title`} className="mx-auto max-w-2xl overflow-hidden rounded-card border border-line bg-card shadow-lift">
      <div aria-hidden className="h-2 bg-lens" />
      <div className="p-6 sm:p-8">
        <p className="text-sm font-semibold text-brand">{t("consentEyebrow")}</p>
        <h1 id={`${id}-title`} className="mt-2 text-2xl font-extrabold leading-snug sm:text-3xl">
          {t("consentTitle")}
        </h1>
        <p className="mt-3 text-lg leading-relaxed">{t("consentBody")}</p>
        {reconsent && <p className="mt-3 rounded-2xl bg-brand-soft/60 px-4 py-3 text-sm font-medium text-ink">{t("reconsentNote")}</p>}

        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <div className="rounded-2xl bg-sunken p-4">
            <h2 className="text-sm font-bold">{t("storeTitle")}</h2>
            <ul className="mt-2 list-disc space-y-1 ps-5 text-sm text-ink-soft">
              <li>{t("storeAnswers")}</li>
              <li>{t("storeJourney")}</li>
              <li>{t("storeContact")}</li>
              <li>{t("storeFeedback")}</li>
              <li>{t("storeAdvisor")}</li>
            </ul>
          </div>
          <div className="rounded-2xl bg-sunken p-4">
            <h2 className="text-sm font-bold">{t("neverTitle")}</h2>
            <ul className="mt-2 list-disc space-y-1 ps-5 text-sm text-ink-soft">
              <li>{t("neverNotes")}</li>
              <li>{t("neverDevice")}</li>
              <li>{t("neverAds")}</li>
            </ul>
          </div>
        </div>
        <p className="mt-4 text-sm text-ink-soft">
          {t("keep")} {t("restoreNote")}{" "}
          <Link href="/privacy" className="font-semibold text-brand underline underline-offset-4">
            {t("privacyLink")}
          </Link>
        </p>

        <div className="mt-6 space-y-3">
          <label className="flex cursor-pointer items-start gap-3 text-base">
            <input type="checkbox" className={check} checked={adult} onChange={(e) => setAdult(e.target.checked)} />
            <span>{t("adult")}</span>
          </label>
          <label className="flex cursor-pointer items-start gap-3 text-base">
            <input type="checkbox" className={check} checked={agree} onChange={(e) => setAgree(e.target.checked)} />
            <span>{t("agree")}</span>
          </label>
        </div>

        <div className="mt-6 flex flex-col gap-3 sm:flex-row">
          <Button variant="lens" size="lg" className="sm:flex-1" disabled={!adult || !agree || busy} onClick={join}>
            {busy ? t("joining") : t("join")}
          </Button>
          <Button variant="secondary" size="lg" className="sm:flex-1" disabled={busy} onClick={() => pilotActions.continuePrivately()}>
            {t("private")}
          </Button>
        </div>
        <p className="mt-3 text-sm text-ink-soft">{t("privateNote")}</p>
        <p role="status" className="mt-2 min-h-5 text-sm font-medium text-danger">
          {error ? t("joinError") : ""}
        </p>
        {restore && !reconsent && <RestoreRequest collapsible className="mt-4 border-t border-line pt-4" />}
      </div>
    </section>
  );
}
