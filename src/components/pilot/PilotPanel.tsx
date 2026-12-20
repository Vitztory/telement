"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { Button } from "@/components/ui";
import { pilotActions, usePilot } from "@/state/pilotStore";
import { PilotContact } from "./PilotContact";
import { RestoreRequest } from "./RestoreRequest";

/**
 * The pilot part of "Your data": whether anything is on our server, a non-blocking prompt for
 * missing contact details, the real server-side "Delete my data", and (on a browser that isn't in the
 * pilot) "In the pilot on another device?", which emails a one-time link to open that data here.
 * Renders nothing while the pilot is off.
 */
export function PilotPanel({ showPrivacyLink = true }: { showPrivacyLink?: boolean }) {
  const t = useTranslations("Pilot");
  const { enabled, choice } = usePilot();
  const [message, setMessage] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [addContact, setAddContact] = useState(false);

  if (!enabled) return null;
  const joined = choice?.status === "joined";

  const del = async () => {
    if (!window.confirm(t("deleteServerConfirm"))) return;
    setBusy(true);
    const ok = await pilotActions.deleteServerData();
    setBusy(false);
    setMessage(ok ? { kind: "ok", text: t("deleteServerDone") } : { kind: "error", text: t("deleteServerError") });
  };

  return (
    <div className="space-y-3 rounded-2xl border border-line p-4">
      <h3 className="text-sm font-bold">{t("panelTitle")}</h3>
      <p className="text-sm text-ink-soft">{joined ? t("panelJoined") : t("panelPrivate")}</p>
      {joined && !choice?.contact && !addContact && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl bg-brand-soft/50 p-3 text-sm">
          <span>{t("contactMissing")}</span>
          <Button variant="secondary" size="sm" onClick={() => setAddContact(true)}>
            {t("contactAdd")}
          </Button>
        </div>
      )}
      {joined && addContact && (
        <PilotContact
          compact
          onDone={(outcome) => {
            setAddContact(false);
            setMessage({ kind: "ok", text: outcome === "saved" ? t("contactSaved") : outcome === "underage" ? t("underage") : t("deleteServerDone") });
          }}
        />
      )}
      {!joined && <RestoreRequest />}
      <div className="flex flex-wrap items-center gap-3">
        {joined && (
          <Button variant="danger" size="sm" disabled={busy} onClick={del}>
            {busy ? t("deleting") : t("deleteServer")}
          </Button>
        )}
        {showPrivacyLink && (
          <Link href="/privacy" className="text-sm font-semibold text-brand underline-offset-4 hover:underline">
            {t("privacyLink")}
          </Link>
        )}
      </div>
      <p role="status" className={message?.kind === "error" ? "text-sm font-medium text-danger" : "text-sm font-medium text-opportunity-deep"}>
        {message?.text ?? ""}
      </p>
    </div>
  );
}
