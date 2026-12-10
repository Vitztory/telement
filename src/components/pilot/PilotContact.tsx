"use client";

import { useId, useState, type FormEvent } from "react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { Button } from "@/components/ui";
import { MIN_PILOT_AGE } from "@/services/pilot/constants";
import { pilotActions } from "@/state/pilotStore";

type Field = "firstName" | "phone" | "email" | "reach" | "age";

/**
 * Contact details for the pilot follow-up: first name, age, and WhatsApp or email (at least one).
 * Under 18: nothing is sent; what was stored is deleted and the person continues privately.
 */
export function PilotContact({ onDone, compact = false }: { onDone: (outcome: "saved" | "left" | "underage") => void; compact?: boolean }) {
  const t = useTranslations("Pilot");
  const id = useId();
  const [firstName, setFirstName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [age, setAge] = useState("");
  const [errors, setErrors] = useState<Field[]>([]);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const n = Number(age);
    const local: Field[] = [];
    if (!firstName.trim()) local.push("firstName");
    if (!phone.trim() && !email.trim()) local.push("reach");
    if (!age.trim() || !Number.isInteger(n) || n < 1 || n > 99) local.push("age");
    setFailed(false);
    if (local.length) {
      setErrors(local);
      return;
    }
    setBusy(true);
    if (n < MIN_PILOT_AGE) {
      // Never send a minor's details: delete what was stored and continue privately.
      await pilotActions.deleteServerData("underage");
      setBusy(false);
      onDone("underage");
      return;
    }
    const r = await pilotActions.saveContact({ firstName, phone, email, age: n });
    setBusy(false);
    if (r.status === "ok") onDone("saved");
    else if (r.status === "underage") onDone("underage");
    else if (r.status === "invalid") setErrors(r.errors.filter((x): x is Field => ["firstName", "phone", "email", "reach", "age"].includes(x)));
    else setFailed(true);
  };

  const leave = async () => {
    if (!window.confirm(t("leaveConfirm"))) return;
    setBusy(true);
    const ok = await pilotActions.deleteServerData();
    setBusy(false);
    if (ok) onDone("left");
    else setFailed(true);
  };

  const has = (f: Field) => errors.includes(f);
  const input =
    "mt-1 block min-h-11 w-full rounded-xl border bg-paper px-4 text-base text-ink placeholder:text-ink-faint focus:border-brand focus:outline-none";
  const border = (bad: boolean) => (bad ? "border-danger" : "border-line");
  const err = (f: Field) =>
    has(f) ? (
      <p id={`${id}-${f}-error`} className="mt-1 text-sm font-medium text-danger">
        {t(`errors.${f}`)}
      </p>
    ) : null;
  const describedBy = (f: Field, extra?: string) => [has(f) ? `${id}-${f}-error` : "", extra ?? ""].filter(Boolean).join(" ") || undefined;

  const Heading = compact ? "h3" : "h1";
  return (
    <section aria-labelledby={`${id}-title`} className={compact ? "" : "mx-auto max-w-2xl overflow-hidden rounded-card border border-line bg-card shadow-lift"}>
      {!compact && <div aria-hidden className="h-2 bg-lens" />}
      <div className={compact ? "" : "p-6 sm:p-8"}>
        {!compact && <p className="text-sm font-semibold text-brand">{t("contactEyebrow")}</p>}
        <Heading id={`${id}-title`} className={compact ? "text-base font-bold" : "mt-2 text-2xl font-extrabold leading-snug sm:text-3xl"}>
          {t("contactTitle")}
        </Heading>
        <p className={compact ? "mt-1 text-sm text-ink-soft" : "mt-3 text-lg leading-relaxed"}>{t("contactBody")}</p>

        <form noValidate onSubmit={submit} className="mt-5 grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor={`${id}-firstName`} className="text-sm font-semibold">
              {t("firstName")}
            </label>
            <input
              id={`${id}-firstName`}
              autoComplete="given-name"
              maxLength={40}
              value={firstName}
              onChange={(e) => setFirstName(e.target.value)}
              aria-invalid={has("firstName") || undefined}
              aria-describedby={describedBy("firstName")}
              className={`${input} ${border(has("firstName"))}`}
            />
            {err("firstName")}
          </div>
          <div>
            <label htmlFor={`${id}-age`} className="text-sm font-semibold">
              {t("age")}
            </label>
            <input
              id={`${id}-age`}
              type="number"
              inputMode="numeric"
              min={1}
              max={99}
              value={age}
              onChange={(e) => setAge(e.target.value)}
              aria-invalid={has("age") || undefined}
              aria-describedby={describedBy("age")}
              className={`${input} ${border(has("age"))}`}
            />
            {err("age")}
          </div>
          <fieldset className="contents">
            <legend className="sr-only">{t("reachHint")}</legend>
            <div>
              <label htmlFor={`${id}-phone`} className="text-sm font-semibold">
                {t("phone")}
              </label>
              <input
                id={`${id}-phone`}
                type="tel"
                dir="ltr"
                autoComplete="tel"
                maxLength={24}
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                aria-invalid={has("phone") || has("reach") || undefined}
                aria-describedby={describedBy("phone", `${id}-reach`)}
                className={`${input} ${border(has("phone") || has("reach"))} rtl:text-right`}
              />
              {err("phone")}
            </div>
            <div>
              <label htmlFor={`${id}-email`} className="text-sm font-semibold">
                {t("email")}
              </label>
              <input
                id={`${id}-email`}
                type="email"
                dir="ltr"
                autoComplete="email"
                maxLength={254}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                aria-invalid={has("email") || has("reach") || undefined}
                aria-describedby={describedBy("email", `${id}-reach`)}
                className={`${input} ${border(has("email") || has("reach"))} rtl:text-right`}
              />
              {err("email")}
            </div>
          </fieldset>
          <p id={`${id}-reach`} className={has("reach") ? "text-sm font-medium text-danger sm:col-span-2" : "text-sm text-ink-soft sm:col-span-2"}>
            {has("reach") ? t("errors.reach") : t("reachHint")}
          </p>

          <div className="flex flex-col gap-3 sm:col-span-2 sm:flex-row sm:items-center">
            <Button type="submit" variant="lens" size={compact ? "md" : "lg"} disabled={busy}>
              {busy ? t("saving") : t("save")}
            </Button>
            <button type="button" onClick={leave} disabled={busy} className="min-h-11 px-2 text-sm font-medium text-ink-soft underline underline-offset-4 hover:text-ink">
              {t("leave")}
            </button>
          </div>
          <p role="status" className="min-h-5 text-sm font-medium text-danger sm:col-span-2">
            {failed ? t("saveError") : ""}
          </p>
        </form>
        <p className="text-xs text-ink-faint">
          <Link href="/privacy" className="underline underline-offset-4">
            {t("privacyLink")}
          </Link>
        </p>
      </div>
    </section>
  );
}
