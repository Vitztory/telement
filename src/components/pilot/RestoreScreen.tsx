"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { Button, buttonClass, CheckIcon } from "@/components/ui";
import { pilotActions, usePilot, type RestoreVerifyResult } from "@/state/pilotStore";
// Imported for its side effect too: it registers how restored data is written into this browser.
import { useUserState } from "@/state/userStore";
import { RestoreRequest } from "./RestoreRequest";

/**
 * Landing page of a sign-in link (/restore#t=…). The token is read from the URL fragment (never sent to
 * the server with the page request) and removed from the address bar right away. Nothing happens until
 * the person presses the button, so email scanners that open the link can't use it up.
 */
export function RestoreScreen() {
  const t = useTranslations("Restore");
  const id = useId();
  const { enabled } = usePilot();
  useUserState();
  const token = useRef<string | null>(null);
  const [ready, setReady] = useState(false);
  const [status, setStatus] = useState<"idle" | "busy" | "missing" | RestoreVerifyResult>("idle");
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    const m = /(?:^|[#&])t=([A-Za-z0-9_-]{20,100})/.exec(window.location.hash);
    token.current = m?.[1] ?? null;
    if (window.location.hash) window.history.replaceState(null, "", window.location.pathname + window.location.search);
    // Reading the URL fragment is only possible after mounting, so the state is set here once.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setReady(true);
    if (!token.current) setStatus("missing");
  }, []);

  useEffect(() => {
    if (status === "ok" || status === "expired" || status === "missing") heading.current?.focus();
  }, [status]);

  const go = async () => {
    if (!token.current || status === "busy") return;
    setStatus("busy");
    setStatus(await pilotActions.verifyRestore(token.current));
  };

  const failed = status === "expired" || status === "missing";
  return (
    <section aria-labelledby={`${id}-title`} className="rounded-card border border-line bg-card p-6 shadow-soft sm:p-8">
      <h1 id={`${id}-title`} ref={heading} tabIndex={-1} className="text-2xl font-extrabold leading-snug sm:text-3xl">
        {t("title")}
      </h1>
      {enabled === false ? (
        <p className="mt-3 text-ink-soft">{t("unavailable")}</p>
      ) : status === "ok" ? (
        <div className="mt-4 space-y-4">
          <p role="status" className="flex items-start gap-2 rounded-2xl bg-opportunity-soft px-4 py-3 font-medium text-ink">
            <CheckIcon className="mt-1 h-4 w-4 shrink-0" /> {t("done")}
          </p>
          <div className="flex flex-wrap gap-3">
            <Link href="/discover" className={buttonClass("primary")}>
              {t("goDiscover")}
            </Link>
            <Link href="/profile" className={buttonClass("secondary")}>
              {t("goProfile")}
            </Link>
          </div>
        </div>
      ) : (
        <div className="mt-3 space-y-4">
          {failed ? (
            <p role="status" className="font-medium text-ink">
              {t(status === "expired" ? "expired" : "missing")}
            </p>
          ) : (
            <p className="text-lg leading-relaxed text-ink-soft">{t("body")}</p>
          )}
          {!failed && (
            <Button variant="lens" size="lg" disabled={!ready || status === "busy"} onClick={go}>
              {status === "busy" ? t("continuing") : t("continue")}
            </Button>
          )}
          <p role="status" className="min-h-5 text-sm font-medium text-danger">
            {status === "error" ? t("error") : status === "rateLimited" ? t("rateLimited") : ""}
          </p>
          {failed && <RestoreRequest />}
        </div>
      )}
    </section>
  );
}
